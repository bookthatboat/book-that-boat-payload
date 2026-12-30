import { MongoClient } from 'mongodb'
import { sendEmailViaGraph } from '../src/lib/graphMailer.ts'

const action = process.argv[2] || 'preview'
const env = process.env
if (!['preview','send','report','ratings','sync-ratings'].includes(action)) throw Error('Unknown operation')
if (!env.DATABASE_URI) throw Error('Set DATABASE_URI in this environment')
const client = new MongoClient(env.DATABASE_URI,{serverSelectionTimeoutMS:10000})
try {
  await client.connect()
  const db = client.db()
  const reservations = db.collection('reservations')
  if (action === 'report') {
    const since = new Date(Date.now()-30*86400000)
    const report = await reservations.aggregate([
      {$match:{createdAt:{$gte:since}, aiReferral:{$in:['chatgpt','perplexity','gemini','copilot']}}},
      {$group:{_id:'$aiReferral', enquiries:{$sum:1},
        confirmed:{$sum:{$cond:[{$eq:['$status','confirmed']},1,0]}},
        confirmedValueAED:{$sum:{$cond:[{$eq:['$status','confirmed']},'$totalPrice',0]}}}},
      {$sort:{_id:1}},
    ]).toArray()
    console.log('Trailing 30 days by enquiry creation. Confirmed booking value excludes balance-due bookings. Verify against payments.')
    console.table(report)
  } else if (action === 'ratings' || action === 'sync-ratings') {
    const boats = db.collection('boats')
    const reviews = db.collection('reviews')
    if (!await reviews.countDocuments({approved:true})) throw Error('No approved reviews found. Check the database before resyncing.')
    let changes = 0
    for await (const b of boats.find({}, {projection:{averageRating:1,reviewCount:1,updatedAt:1}})) {
      const [row] = await reviews.aggregate([
        {$match:{boat:{$in:[b._id,String(b._id)]},approved:true,rating:{$gte:1,$lte:5}}},
        {$group:{_id:null,count:{$sum:1},mean:{$avg:'$rating'}}},
      ]).toArray()
      const averageRating = Number((row?.mean || 0).toFixed(1))
      const reviewCount = row?.count || 0
      if (averageRating === b.averageRating && reviewCount === b.reviewCount) continue
      changes++
      if (action === 'sync-ratings' && env.BTB_ALLOW_RATING_SYNC === 'yes') {
        await boats.updateOne({_id:b._id,updatedAt:b.updatedAt},{$set:{averageRating,reviewCount,updatedAt:new Date()}})
      }
    }
    console.log('Rating differences:',changes,'Write enabled:',action === 'sync-ratings' && env.BTB_ALLOW_RATING_SYNC === 'yes')
  } else {
    const eligible = {
      status:'confirmed', reviewRequestApproved:true, reviewDispatch:null,
      endTime:{$lte:new Date(Date.now()-86400000),$gte:new Date(Date.now()-7*86400000)},
      guestEmail:{$type:'string',$regex:/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/},
    }
    console.log('Eligible review requests:',await reservations.countDocuments(eligible))
    if (action === 'send') {
      if (env.BTB_SEND_REVIEWS !== 'yes') throw Error('Review dispatch disabled')
      const url = new URL(env.BTB_REVIEW_URL?.trim() || 'https://g.page/r/Ca4wENJl2NwDEBM/review')
      if (url.protocol !== 'https:' || !['g.page','search.google.com','maps.app.goo.gl','www.google.com'].includes(url.hostname)) throw Error('Use a Google review link')
      const link = url.href.replaceAll('&','&amp;').replaceAll('"','&quot;')
      let sent = 0
      // Atomic claim prevents overlaps. Never auto-retry an ambiguous provider response.
      for (let i=0;i<25;i++) {
        const claim = 'claimed ' + new Date().toISOString()
        const trip = await reservations.findOneAndUpdate(eligible,{$set:{reviewDispatch:claim}},
          {sort:{endTime:1},projection:{guestEmail:1},returnDocument:'after',includeResultMetadata:false})
        if (!trip) break
        try {
          await sendEmailViaGraph({to:trip.guestEmail,subject:'How was your trip with Book That Boat?',
            html:'<p>Thank you for sailing with Book That Boat. How was your trip?</p><p><a href="'+link+'">Share an honest review</a> of the yacht, crew and booking experience.</p><p>To opt out of future review requests, reply to this email.</p>'})
        } catch {
          await reservations.updateOne({_id:trip._id,reviewDispatch:claim},{$set:{reviewDispatch:'Check provider before retrying '+new Date().toISOString()}})
          throw Error('Delivery uncertain. Check Microsoft Graph and the claimed booking before proceeding.')
        }
        await reservations.updateOne({_id:trip._id,reviewDispatch:claim},{$set:{reviewDispatch:'Accepted '+new Date().toISOString()}})
        sent++
      }
      console.log('Accepted by provider:',sent)
    }
  }
} finally { await client.close() }
