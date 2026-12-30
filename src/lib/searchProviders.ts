import { createSign } from 'node:crypto'

type Totals = {state:string, clicks?:number, impressions?:number, from?:string, to?:string}
const day=(date:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(date)
const encode=(v:object)=>Buffer.from(JSON.stringify(v)).toString('base64url')
const url='https://www.bookthatboat.com/'

async function google(from:string,to:string):Promise<Totals> {
  const email=process.env.BTB_GSC_CLIENT_EMAIL
  const key=process.env.BTB_GSC_PRIVATE_KEY
  if (!email || !key) return {state:'Not connected'}
  const now=Math.floor(Date.now()/1000)
  const aud='https://oauth2.googleapis.com/token'
  const claim=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:email,scope:'https://www.googleapis.com/auth/webmasters.readonly',aud,iat:now,exp:now+900})
  const sig=createSign('RSA-SHA256').update(claim).sign(key.replace(/\\n/g,'\n'),'base64url')
  const token=await fetch(aud,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(6000),
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:claim+'.'+sig})})
  if (!token.ok) return {state:'Check service account'}
  const auth=await token.json()
  const property=encodeURIComponent(process.env.BTB_GSC_PROPERTY || 'sc-domain:bookthatboat.com')
  const response=await fetch('https://www.googleapis.com/webmasters/v3/sites/'+property+'/searchAnalytics/query',{
    method:'POST',cache:'no-store',signal:AbortSignal.timeout(6000),
    headers:{Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({startDate:from,endDate:to,type:'web'}),
  })
  if (!response.ok) return {state:'Check property access'}
  const row=(await response.json()).rows?.[0]
  return row ? {state:'Google web search',from,to,clicks:row.clicks,impressions:row.impressions} : {state:'No data returned'}
}

async function bing(from:string,to:string):Promise<Totals> {
  const key=process.env.BTB_BING_WEBMASTER_KEY
  if (!key) return {state:'Not connected'}
  const query=new URLSearchParams({siteUrl:process.env.BTB_BING_PROPERTY || url,apikey:key})
  // Use the native server request so the key cannot enter Next's request URL logs.
  const {get}=await import('node:https')
  const rows=await new Promise<Array<{Date:string,Clicks:number,Impressions:number}>>((resolve,reject)=>{
    const req=get('https://ssl.bing.com/webmaster/api.svc/json/GetRankAndTrafficStats?'+query,
      {signal:AbortSignal.timeout(7000)},res=>{
        if (res.statusCode!==200) {res.resume();reject(new Error('Bing response'));return}
        let data=''
        res.setEncoding('utf8')
        res.on('data',chunk=>{data+=chunk})
        res.on('error',reject)
        res.on('end',()=>{try {resolve(JSON.parse(data).d)} catch {reject(new Error('Invalid response'))}})
      })
    req.on('error',reject)
  })
  let clicks=0,impressions=0
  const dates:string[]=[]
  for (const row of rows) {
    const stamp=row.Date.match(/Date\((\d+)/)?.[1]
    const d=stamp ? day(new Date(Number(stamp))) : row.Date.slice(0,10)
    if (d<from || d>to) continue
    dates.push(d)
    clicks+=Number(row.Clicks)
    impressions+=Number(row.Impressions)
  }
  dates.sort()
  return dates.length ? {state:'Bing traffic · '+dates.length+' reporting days',clicks,impressions,from:dates[0],to:dates[dates.length-1]} : {state:'No data returned'}
}

export async function searchTotals() {
  const now=Date.now()
  const start=day(new Date(now-30*86400000)), end=day(new Date(now-3*86400000))
  return Promise.all([google,bing].map(provider=>provider(start,end).catch(():Totals=>({state:'Connection unavailable'}))))
}
