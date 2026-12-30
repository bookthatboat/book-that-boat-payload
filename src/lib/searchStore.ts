import type { Payload } from 'payload'
import type { Db } from 'mongodb'
import { monthPrices, type PublicBoat } from './searchInsights'

type Snapshot = NonNullable<ReturnType<typeof monthPrices>> & { _id:string }
const db = (payload:Payload):Db => (payload.db as unknown as {connection:{db:Db}}).connection.db
const history=(payload:Payload)=>db(payload).collection<Snapshot>('btb_monthly_prices')

export async function getPublicFleet(payload:Payload) {
  const rows=await db(payload).collection('boats').find({archived:{$ne:true}},{
    projection:{name:1,slug:1,price:1,salePrice:1,minHours:1,location:1,media:1,
      'boatSpecifications.length':1,'boatSpecifications.capacity':1,'boatSpecifications.description':1},
  }).toArray()
  return rows.map(b=>({...b,id:String(b._id)} as PublicBoat))
}

export async function recordPrices(payload:Payload) {
  const now=new Date()
  const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Dubai'}).format(now).slice(0,7)
  const collection=history(payload)
  if (await collection.findOne({_id:month})) return
  const snapshot=monthPrices(await getPublicFleet(payload),now)
  if (snapshot) await collection.updateOne({_id:month},{$setOnInsert:snapshot},{upsert:true})
}

export async function publicHistory(payload:Payload) {
  const rows=await history(payload).find({}).sort({_id:-1}).limit(12).toArray()
  return rows.map(({day,month,count,mean,median})=>({day,month,count,mean,median}))
}

export function startMonthlyPrices(payload:Payload) {
  const enabled = process.env.BTB_MONTHLY_PRICES ?? (process.env.NODE_ENV === 'production' ? 'true' : 'false')
  if (enabled !== 'true' || process.env.NEXT_PHASE === 'phase-production-build') return
  const run=()=>recordPrices(payload).catch(()=>payload.logger.error('Monthly price archive failed. Check MongoDB access.'))
  void run()
  setInterval(run,12*3600000).unref()
}

export async function getReferralTotals(payload:Payload) {
  const channels=['chatgpt','perplexity','gemini','copilot']
  const rows=await db(payload).collection('reservations').aggregate<{
    _id:string, leads:number, confirmed:number, value:number
  }>([
    {$match:{createdAt:{$gte:new Date(Date.now()-30*86400000)}, aiReferral:{$in:channels}}},
    {$group:{_id:'$aiReferral',leads:{$sum:1},
      confirmed:{$sum:{$cond:[{$eq:['$status','confirmed']},1,0]}},
      value:{$sum:{$cond:[{$eq:['$status','confirmed']},'$totalPrice',0]}}}},
  ]).toArray()
  return channels.map(name=>rows.find(r=>r._id===name) || {_id:name,leads:0,confirmed:0,value:0})
}
