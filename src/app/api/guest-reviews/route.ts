import { getPayload } from 'payload'
import config from '@payload-config'
import { origin } from '@/lib/googleSearchOAuth'
import { candidates, dubaiDay, log, totals } from '@/lib/guestDesk'

export async function POST(req:Request) {
  const forbidden=()=>new Response('Forbidden',{status:403})
  if (req.headers.get('origin')!==origin || req.headers.get('host')!==new URL(origin).host ||
      !req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return forbidden()
  const p=await getPayload({config})
  const {user}=await p.auth({headers:req.headers})
  if(user?.role!=='admin') return forbidden()
  const staff=String(user.id)
  const form=await req.formData()
  const action=form.get('action')
  const back=(saved=false)=>Response.redirect(origin+'/admin/guest-reviews?result='+(saved?'saved':'check'),303)
  const now=new Date()
  if(action==='count'){
    const count=String(form.get('count')||'')
    if(!/^\d{1,7}$/.test(count)) return back()
    await totals(p).updateOne({_id:dubaiDay(now)},{$set:{count:Number(count),staff,at:now}},{upsert:true})
    return back(true)
  }
  const trip=String(form.get('trip')||'')
  if(!/^[a-f0-9]{24}$/.test(trip)) return back()
  const [t]=await candidates(p,trip)
  if(!t || t.blocked) return back()
  const records=log(p)
  if(!t.entry && (action==='skip'||(action==='ready' && form.get('eligible')==='yes'))){
    const result=await records.updateOne({_id:t.key},{$setOnInsert:{trip,state:action,staff,created:now}},{upsert:true})
    return back(result.upsertedCount===1)
  }
  if(t.entry?.trip===trip && t.entry._id===t.key && t.entry.staff===staff && t.entry.state==='ready' &&
    (action==='sent'||action==='skip')){
    const result=await records.updateOne({_id:t.key,trip,staff,state:'ready'},
      {$set:action==='sent'?{state:'sent',sentAt:now}:{state:'skip'}})
    return back(result.modifiedCount===1)
  }
  return back()
}
