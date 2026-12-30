import { getPayload } from 'payload'
import config from '@payload-config'
import { origin } from '@/lib/googleSearchOAuth'
import { checks, readCheck } from '@/lib/aiSearchChecks'

export async function POST(req:Request) {
  if (req.headers.get('origin')!==origin || req.headers.get('host')!==new URL(origin).host)
    return new Response('Forbidden',{status:403})
  const payload=await getPayload({config})
  const {user}=await payload.auth({headers:req.headers})
  if (user?.role!=='admin') return new Response('Forbidden',{status:403})
  const back=(status:string)=>Response.redirect(origin+'/admin/search-insights?check='+status+'#ai-checks',303)
  if (!req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) return back('invalid')
  const result=readCheck(await req.formData())
  if (!result) return back('invalid')
  await checks(payload).insertOne({...result,createdAt:new Date(),admin:String(user.id)})
  return back('saved')
}
