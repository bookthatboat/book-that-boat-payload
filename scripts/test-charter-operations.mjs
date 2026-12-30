import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const body=readFileSync(new URL('./charter-operations.mjs',import.meta.url),'utf8').replace(/^import .*$/gm,'')
const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor
const run=new AsyncFunction('process','MongoClient','sendEmailViaGraph',body)
let claims=0, sends=0, updates=0
const mock={
  countDocuments(q){
    assert.equal(q.reviewRequestApproved,true)
    assert.equal(q.status,'confirmed')
    assert.equal(q.reviewDispatch,null)
    assert(q.endTime.$lte < new Date() && q.endTime.$gte < q.endTime.$lte)
    return 1
  },
  findOneAndUpdate(q,write){
    assert.equal(q.reviewDispatch,null)
    assert.match(write.$set.reviewDispatch,/^claimed /)
    return claims++===0 ? {_id:1,guestEmail:'test@example.org'} : null
  },
  updateOne(q,write){assert.match(write.$set.reviewDispatch,/^Accepted /); updates++},
}
class DB { connect(){} close(){} db(){return {collection:()=>mock}} }
const env={DATABASE_URI:'mock'}
const execute=action=>run({env,argv:['','',action]},DB,async message=>{
  assert.equal(message.to,'test@example.org')
  assert(message.html.includes('href="https://g.page/r/Ca4wENJl2NwDEBM/review"'))
  sends++
})
await execute('preview')
await assert.rejects(execute('send'),/disabled/)
assert.equal(claims,0)
env.BTB_SEND_REVIEWS='yes'
env.BTB_REVIEW_URL='https://example.org/unapproved'
await assert.rejects(execute('send'),/Google review link/)
assert.equal(claims,0)
delete env.BTB_REVIEW_URL
await execute('send')
await execute('send')
assert.equal(sends,1)
assert.equal(updates,1)
console.log('Mock review dispatch passed. No network calls.')
