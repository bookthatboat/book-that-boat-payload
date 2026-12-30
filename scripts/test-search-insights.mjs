import assert from 'node:assert/strict'
import {inspectFleet,monthPrices} from '../src/lib/searchInsights.ts'
import {searchTotals} from '../src/lib/searchProviders.ts'
const demo={slug:'demo',name:'Sample',media:'image',price:900,location:'berth',minHours:2,
  boatSpecifications:{length:'45',capacity:12,description:'A 45ft yacht with shade.'}}
const other={...demo,slug:'other',price:1200,boatSpecifications:{...demo.boatSpecifications,description:'A 38 ft yacht with seating.'}}
assert.deepEqual(inspectFleet([demo])[0].issues,[])
assert(inspectFleet([other])[0].issues.some(s=>s.includes('38 ft')))
const dupe=inspectFleet([demo,{...demo,slug:'DEMO'}])
assert(dupe.every(b=>b.issues.length===2))
const sample=monthPrices([demo,other,{...demo,slug:'old',archived:true},{...demo,slug:'empty',price:0}],new Date('2026-11-30T20:01:00Z'))
assert.deepEqual(sample,{month:'2026-12',day:'2026-12-01',count:2,mean:1050,median:1050})
assert.equal(monthPrices([]),null)
for (const key of ['BTB_GSC_CLIENT_EMAIL','BTB_GSC_PRIVATE_KEY','BTB_BING_WEBMASTER_KEY']) delete process.env[key]
assert.deepEqual(await searchTotals(),[{state:'Not connected'},{state:'Not connected'}])
console.log('Fleet audit, month boundary, aggregation and disconnected-provider checks passed.')
