import { NextRequest, NextResponse } from 'next/server'
import config from '@payload-config'
import { getPayload } from 'payload'
import { begin, configured, connect, disconnect, origin, verify } from '@/lib/googleSearchOAuth'

export const runtime = 'nodejs'
const cookie = '__Host-btb-gsc'
const options = {secure:true,httpOnly:true,sameSite:'lax' as const,path:'/'}
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}
const denied = () => new Response('Forbidden',{status:403,headers})
function finish(status:string) {
  const result = NextResponse.redirect(origin+'/admin/search-insights?google='+status,{status:303,headers})
  result.cookies.set(cookie,'',{...options,maxAge:0})
  return result
}

async function admin(req:NextRequest) {
  if (req.headers.get('host')!==new URL(origin).host) return null
  const payload = await getPayload({config})
  const {user} = await payload.auth({headers:req.headers})
  return user?.role==='admin' ? {payload,id:String(user.id)} : null
}

export async function POST(req:NextRequest) {
  if (req.headers.get('origin')!==origin) return denied()
  const session = await admin(req)
  if (!session || !configured()) return denied()
  const action = (await req.formData()).get('action')
  if (action==='disconnect') {
    return finish(await disconnect(session.payload) ? 'disconnected' : 'local')
  }
  if (action!=='connect') return denied()
  const flow = begin(session.id)
  const res = NextResponse.redirect(flow.url,{status:303,headers})
  res.cookies.set(cookie,flow.cookie,{...options,maxAge:600})
  return res
}

export async function GET(req:NextRequest) {
  const session = await admin(req)
  if (!session || !configured()) return denied()
  const params = req.nextUrl.searchParams
  try {
    const verifier = verify(req.cookies.get(cookie)?.value || '',params.get('state') || '',session.id)
    const code = params.get('code')
    if (params.has('error') || !code) return finish('cancelled')
    return finish(await connect(session.payload,code,verifier) ? 'linked' : 'property')
  } catch {
    return finish('failed')
  }
}
