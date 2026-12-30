import { createCipheriv, createDecipheriv, createHash, randomBytes, hkdfSync } from 'node:crypto'
import type { Payload } from 'payload'
import type { Db } from 'mongodb'

export const scope = 'https://www.googleapis.com/auth/webmasters.readonly'
export const origin = 'https://bookings.bookthatboat.com'
export const callback = origin + '/api/search-console/google'
const tokenEndpoint = 'https://oauth2.googleapis.com/token'
const property = () => process.env.BTB_GSC_PROPERTY || 'sc-domain:bookthatboat.com'
const id = () => process.env.BTB_GSC_OAUTH_CLIENT_ID || ''
const secret = () => process.env.BTB_GSC_OAUTH_CLIENT_SECRET || ''
export const configured = () => Boolean(id() && secret() && process.env.PAYLOAD_SECRET)

function key(purpose:string) {
  if (!configured()) throw new Error('Missing Google OAuth configuration')
  return Buffer.from(hkdfSync('sha256', process.env.PAYLOAD_SECRET!, id(), 'btb:gsc:v1:'+purpose, 32))
}

function seal(value:string, purpose:string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(purpose), iv)
  const body = Buffer.concat([cipher.update(value,'utf8'), cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64url')
}

function open(value:string, purpose:string) {
  const data = Buffer.from(value,'base64url')
  const cipher = createDecipheriv('aes-256-gcm',key(purpose),data.subarray(0,12))
  cipher.setAuthTag(data.subarray(12,28))
  return Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString('utf8')
}

export function begin(admin:string) {
  const state = randomBytes(32).toString('base64url')
  const verifier = randomBytes(48).toString('base64url')
  const params = new URLSearchParams({
    client_id:id(), redirect_uri:callback, response_type:'code', scope, state,
    access_type:'offline', prompt:'consent select_account',
    code_challenge:createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method:'S256',
  })
  return {
    url:'https://accounts.google.com/o/oauth2/v2/auth?'+params,
    cookie:seal(JSON.stringify({state,verifier,expires:Date.now()+600000}),'state:'+admin),
  }
}

export function verify(cookie:string, state:string, admin:string):string {
  const saved = JSON.parse(open(cookie,'state:'+admin))
  if (!state || state!==saved.state || saved.expires<=Date.now()) throw new Error('Invalid Google state')
  return saved.verifier
}

type Grant = { _id:string, encrypted:string }
function grants(payload:Payload) {
  const db = (payload.db as unknown as {connection:{db:Db}}).connection.db
  return db.collection<Grant>('btb_google_search_grants')
}

async function tokens(params:Record<string,string>) {
  const response = await fetch(tokenEndpoint,{
    method:'POST', cache:'no-store', signal:AbortSignal.timeout(8000),
    body:new URLSearchParams({...params,client_id:id(),client_secret:secret()}),
  })
  if (!response.ok) throw new Error('Google authorization failed')
  const data = await response.json()
  if (!data.access_token || (data.scope && data.scope!==scope)) throw new Error('Unexpected Google scope')
  return data
}

export async function connect(payload:Payload, code:string, verifier:string) {
  const data = await tokens({grant_type:'authorization_code',code,code_verifier:verifier,redirect_uri:callback})
  if (!data.refresh_token || data.scope!==scope) throw new Error('Missing offline access')
  const site = property()
  const check = await fetch('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site),{
    headers:{Authorization:'Bearer '+data.access_token},cache:'no-store',signal:AbortSignal.timeout(8000),
  })
  if (!check.ok) return false
  const info = await check.json()
  if (info.siteUrl!==site || !['siteOwner','siteFullUser','siteRestrictedUser'].includes(info.permissionLevel)) return false
  await grants(payload).updateOne({_id:site},{$set:{encrypted:seal(data.refresh_token,'grant:'+site)}},{upsert:true})
  return true
}

export async function googleAccess(payload:Payload) {
  if (!configured()) return null
  const site = property()
  const grant = await grants(payload).findOne({_id:site})
  if (!grant) return null
  const refresh_token = open(grant.encrypted,'grant:'+site)
  const data = await tokens({grant_type:'refresh_token',refresh_token})
  if (data.refresh_token) {
    await grants(payload).updateOne({_id:site,encrypted:grant.encrypted},
      {$set:{encrypted:seal(data.refresh_token,'grant:'+site)}})
  }
  return {token:String(data.access_token),site}
}

export async function disconnect(payload:Payload) {
  const site = property()
  const grant = await grants(payload).findOne({_id:site})
  if (!grant) return true
  await grants(payload).deleteOne({_id:site,encrypted:grant.encrypted})
  try {
    const token = open(grant.encrypted,'grant:'+site)
    const res = await fetch('https://oauth2.googleapis.com/revoke',{
      method:'POST',body:new URLSearchParams({token}),cache:'no-store',signal:AbortSignal.timeout(6000),
    })
    return res.ok
  } catch { return false }
}
