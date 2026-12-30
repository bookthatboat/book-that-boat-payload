import assert from 'node:assert/strict'
import { opportunities, searchTotals } from '../src/lib/searchProviders.ts'
import { readCheck, summarize, prompts } from '../src/lib/aiSearchChecks.ts'

function sample(label,impressions,clicks,position) {
  return {keys:[label],impressions,clicks,position}
}
const rows=[sample('low volume',49,0,2),sample('first',199,0,7.23),sample('boundary',100,1,2),
  sample('later',10000,5,30),sample('second',50,0,20)]
const previous=[sample('first',70,2,12)]
const result=opportunities(rows,previous)
assert.deepEqual(result.map(x=>x.label),['first','second','later'])
assert.equal(result[0].previous.clicks,2)
assert.equal(result[1].previous,undefined)
delete process.env.BTB_BING_WEBMASTER_KEY
const calls=[]
global.fetch=async(url,options)=>{
  const body=JSON.parse(options.body)
  calls.push(body)
  assert.equal(options.cache,'no-store')
  assert.equal(body.type,'web')
  assert.equal(options.headers.Authorization,'Bearer fake')
  if (!body.dimensions) return Response.json({rows:[{clicks:12,impressions:1200}]})
  if (body.dimensions[0]==='page') return new Response(null,{status:503})
  return Response.json({rows:body.startDate===calls[0].startDate?rows:previous})
}
const [report]=await searchTotals(async()=>({token:'fake',site:'sc-domain:bookthatboat.com'}))
assert.equal(calls.length,5)
assert.equal(report.clicks,12)
assert.equal(report.details.pages,null)
assert.equal(report.details.queries[0].previous.clicks,2)
assert.equal(Date.parse(report.from)-Date.parse(report.details.priorFrom),28*86400000)
assert.equal(Date.parse(report.from)-Date.parse(report.details.priorTo),86400000)
const form=new FormData()
assert.equal(readCheck(form),null)
for(const [k,v] of Object.entries({platform:'ChatGPT',model:'test',market:'Dubai',web:'Yes',verdict:'absent',prompt:prompts[0]})) form.set(k,v)
const absent=readCheck(form)
form.set('verdict','mentioned')
const mentioned=readCheck(form)
form.set('verdict','recommended')
form.set('source','https://www.bookthatboat.com/blog/test?private=true#anchor')
const cited=readCheck(form)
assert.equal(cited.citation,'https://www.bookthatboat.com/blog/test')
assert.deepEqual(summarize([absent,mentioned,cited])[0],{platform:'ChatGPT',total:3,mentions:2,recommendations:1,citations:1})
for(const bad of ['javascript:alert(1)','https://bookthatboat.com.example.org','https://abc@bookthatboat.com']) {
  form.set('source',bad)
  assert.equal(readCheck(form),null)
}
assert.equal(new Set(prompts).size,30)
console.log('Google opportunity filters, comparison dates, partial outages and AI evidence checks passed')
