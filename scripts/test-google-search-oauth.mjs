import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { begin, verify, connect, googleAccess, disconnect, scope, callback } from '../src/lib/googleSearchOAuth.ts'
import { searchTotals } from '../src/lib/searchProviders.ts'
delete process.env.BTB_BING_WEBMASTER_KEY
const site='sc-domain:bookthatboat.com'
Object.assign(process.env,{BTB_GSC_PROPERTY:site,BTB_GSC_OAUTH_CLIENT_ID:'test',BTB_GSC_OAUTH_CLIENT_SECRET:'mock',PAYLOAD_SECRET:'test-only'})
const flow=begin('admin1')
const params=new URL(flow.url).searchParams
const state=params.get('state')
assert.equal(params.get('redirect_uri'),callback)
assert.equal(params.get('scope'),scope)
assert.equal(params.get('access_type'),'offline')
const verifier=verify(flow.cookie,state,'admin1')
assert.equal(createHash('sha256').update(verifier).digest('base64url'),params.get('code_challenge'))
assert.throws(()=>verify(flow.cookie,state,'admin2'))
assert.throws(()=>verify(flow.cookie,'wrong','admin1'))
const now=Date.now
Date.now=()=>now()+601000
assert.throws(()=>verify(flow.cookie,state,'admin1'))
Date.now=now
let record, allowed=false, granted=scope
const db={collection:()=>({
  findOne:async()=>record,
  updateOne:async(filter,update)=>{record={...filter,...update.$set}},
  deleteOne:async()=>{record=null},
})}
const payload={db:{connection:{db}}}
global.fetch=async(url,opts)=>{
  assert.equal(opts.cache,'no-store')
  if(url.endsWith('/token')){
    if(opts.body.has('code')) {
      assert.equal(opts.body.get('code_verifier'),verifier)
      return Response.json({scope:granted,access_token:'access',refresh_token:'offline-token-test'})
    }
    assert.equal(opts.body.get('refresh_token'),'offline-token-test')
    return Response.json({access_token:'access'})
  }
  if(url.endsWith('/revoke')) return Response.json({})
  assert.equal(opts.headers.Authorization,'Bearer access')
  assert(url.includes(encodeURIComponent(site)))
  if(url.endsWith('/query')) return Response.json({rows:[{clicks:17,impressions:83}]})
  return allowed ? Response.json({siteUrl:site,permissionLevel:'siteOwner'}) : new Response(null,{status:403})
}
assert.equal(await connect(payload,'code',verifier),false)
assert.equal(record,undefined)
allowed=true
granted='unexpected'
await assert.rejects(connect(payload,'code',verifier))
granted=scope
assert(await connect(payload,'code',verifier))
assert(!JSON.stringify(record).includes('offline-token-test'))
const [report]=await searchTotals(()=>googleAccess(payload))
assert.equal(report.clicks,17)
assert.equal(report.impressions,83)
assert(await disconnect(payload))
assert.equal(await googleAccess(payload),null)
console.log('Google OAuth, state, PKCE, property, scope, encryption, refresh, report and disconnect passed')
