import { createHmac } from 'node:crypto'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import { ObjectId, type Db } from 'mongodb'
import type { Payload } from 'payload'

export const reviewLink = 'https://g.page/r/Ca4wENJl2NwDEBM/review'
const db = (p:Payload) => (p.db as unknown as {connection:{db:Db}}).connection.db
type Log = { _id:string, trip:string, state:'ready'|'sent'|'skip', staff:string, created:Date, sentAt?:Date }
export const log = (p:Payload) => db(p).collection<Log>('btb_manual_reviews')
export const totals = (p:Payload) => db(p).collection<{_id:string,count:number,at:Date,staff:string}>('btb_google_review_counts')
export const dubaiDay = (date:Date) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Dubai'}).format(date)

export function phoneFor(raw:string, code:string) {
  const input = String(raw || '').trim().replace(/[ ().-]/g,'')
  if (!/^\+?\d+$/.test(input)) return ''
  const full = input.startsWith('+') ? input : input.startsWith('00') ? '+'+input.slice(2) : code+input
  const phone = parsePhoneNumberFromString(full)
  return phone?.isValid() ? phone.number.slice(1) : ''
}

export async function candidates(p:Payload,id?:string) {
  if (id && !/^[a-f0-9]{24}$/.test(id)) return []
  const now = new Date()
  const rows = await db(p).collection('reservations').find({
    ...(id ? {_id:new ObjectId(id)} : {}),
    status:'confirmed',endTime:{$gte:new Date(+now-30*86400000),$lt:now},
    startTime:{$type:'date',$lt:now},$expr:{$lt:['$startTime','$endTime']},
    'customerCancellation.cancelledAt':null,
  },{projection:{endTime:1,guestPhone:1,countryCode:1,reviewDispatch:1,reviewRequestApproved:1}})
    .sort({endTime:-1}).limit(501).toArray()
  const trips = rows.map(r=>{
    const phone = phoneFor(r.guestPhone,r.countryCode)
    const trip = String(r._id)
    const key = createHmac('sha256',p.config.secret).update('manual-review:'+(phone||trip)).digest('hex')
    return {key,trip,phone,day:dubaiDay(r.endTime),blocked:!!(r.reviewDispatch || r.reviewRequestApproved || !phone)}
  })
  const logs = await log(p).find({$or:[{_id:{$in:trips.map(t=>t.key)}},{trip:{$in:trips.map(t=>t.trip)}}]}).toArray()
  return trips.map(t=>({...t,entry:logs.find(x=>x._id===t.key || x.trip===t.trip)}))
}

// Only the authenticated staff view receives these aggregates. Never expose raw records.
export async function bookingStudy(p:Payload, now=new Date()) {
  const end = new Date(dubaiDay(now).slice(0,7)+'-01T00:00:00+04:00')
  const start = new Date(end)
  start.setUTCFullYear(start.getUTCFullYear()-1)
  const rows = await db(p).collection('reservations').aggregate<{_id:string,n:number,hours:number,weekend:number}>([
    {$match:{status:'confirmed',startTime:{$gte:start,$lt:end},endTime:{$type:'date',$lt:now},
      'customerCancellation.cancelledAt':null}},
    {$project:{month:{$dateToString:{format:'%Y-%m',date:'$startTime',timezone:'Asia/Dubai'}},
      duration:{$divide:[{$subtract:['$endTime','$startTime']},3600000]},
      weekend:{$in:[{$dayOfWeek:{date:'$startTime',timezone:'Asia/Dubai'}},[1,7]]}}},
    {$match:{duration:{$gt:0,$lte:24}}},
    {$group:{_id:'$month',n:{$sum:1},hours:{$avg:'$duration'},weekend:{$sum:{$cond:['$weekend',1,0]}}}},
    {$match:{n:{$gte:10}}},{$sort:{_id:1}},
  ],{maxTimeMS:8000}).toArray()
  return rows.map(r=>({month:r._id,n:r.n,hours:r.hours.toFixed(1),
    weekend:r.weekend>=10 && r.n-r.weekend>=10 ? Math.round(100*r.weekend/r.n)+'%' : 'Withheld'}))
}
