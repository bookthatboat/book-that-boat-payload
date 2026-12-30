export type Metric = {clicks:number, impressions:number, position:number}
export type Opportunity = Metric & {label:string, previous?:Metric}
type Details = {queries:Opportunity[] | null, pages:Opportunity[] | null, priorFrom:string, priorTo:string}

type Totals = {details?:Details, state:string, clicks?:number, impressions?:number, from?:string, to?:string}
const day=(date:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(date)
const url='https://www.bookthatboat.com/'

type Access = () => Promise<{token:string,site:string} | null>
type Row = Metric & {keys?:string[]}
function valid(row:Row) {
  return row.keys?.[0] && Number.isFinite(row.clicks) && Number.isFinite(row.impressions) && Number.isFinite(row.position)
}

export function opportunities(rows:Row[], prior:Row[]) {
  const before = new Map(prior.filter(valid).map(row=>[row.keys![0],row]))
  return rows.filter(row=>valid(row) && row.impressions>=50 && row.clicks/row.impressions<0.01)
    .sort((a,b)=>Number(a.position>20)-Number(b.position>20) || b.impressions-a.impressions)
    .slice(0,12).map(({keys,clicks,impressions,position})=>({
      label:keys![0],clicks,impressions,position,previous:before.get(keys![0]),
    }))
}

async function google(from:string,to:string,access?:Access):Promise<Totals> {
  const auth=await access?.()
  if (!auth) return {state:'Not connected'}
  const endpoint='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(auth.site)+'/searchAnalytics/query'
  const shift=(date:string,n:number)=>new Date(Date.parse(date)-n*86400000).toISOString().slice(0,10)
  const priorFrom=shift(from,28), priorTo=shift(to,28)
  async function request(startDate:string,endDate:string,dimension?:'query'|'page'):Promise<Row[]> {
    const response=await fetch(endpoint,{
      method:'POST',cache:'no-store',signal:AbortSignal.timeout(6000),
      headers:{Authorization:'Bearer '+auth!.token,'Content-Type':'application/json'},
      body:JSON.stringify({startDate,endDate,type:'web',...(dimension?{dimensions:[dimension],rowLimit:1000}:{})}),
    })
    if (!response.ok) throw new Error('Search report unavailable')
    const data=await response.json()
    return data.rows || []
  }
  async function compare(dimension:'query'|'page') {
    const [current,prior]=await Promise.all([request(from,to,dimension),request(priorFrom,priorTo,dimension).catch(()=>[])])
    return opportunities(current,prior)
  }
  const [total,queries,pages]=await Promise.all([request(from,to).catch(()=>null),
    compare('query').catch(()=>null),compare('page').catch(()=>null)])
  if (!total) return {state:'Check property access'}
  const row=total[0]
  return row ? {state:'Google web search',from,to,clicks:row.clicks,impressions:row.impressions,
    details:{queries,pages,priorFrom,priorTo}} : {state:'No data returned'}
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

export async function searchTotals(access?:Access) {
  const now=Date.now()
  const start=day(new Date(now-30*86400000)), end=day(new Date(now-3*86400000))
  return Promise.all([google,bing].map(provider=>provider(start,end,access).catch(():Totals=>({state:'Connection unavailable'}))))
}
