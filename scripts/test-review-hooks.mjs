import assert from 'node:assert/strict'
import { Reviews } from '../src/collections/Reviews.ts'

const approved=Reviews.fields.find(f=>f.name==='approved')
for (const op of ['create','update']) {
  assert.equal(approved.access[op]({req:{}}),false)
  assert.equal(approved.access[op]({req:{user:{role:'customer'}}}),false)
  assert.equal(approved.access[op]({req:{user:{role:'admin'}}}),true)
}
let reviews=[]
const totals={}
const req={payload:{
  find:async args=>{
    assert.equal(args.req,req)
    assert.equal(args.where.approved.equals,true)
    assert.equal(args.pagination,false)
    return {docs:reviews.filter(r=>r.approved && r.boat===args.where.boat.equals)}
  },
  update:async args=>{
    assert.equal(args.req,req)
    assert.equal(args.collection,'boats')
    totals[args.id]=args.data
  },
}}
const change=Reviews.hooks.afterChange[0]
const pending={boat:'a',rating:5,approved:false}
reviews=[pending]
await change({doc:pending,req,operation:'create'})
assert.deepEqual(totals.a,{averageRating:0,reviewCount:0})
reviews=[{...pending,approved:true},{boat:'a',rating:2,approved:true}]
await change({doc:reviews[0],previousDoc:pending,req,operation:'update'})
assert.deepEqual(totals.a,{averageRating:3.5,reviewCount:2})
const old=reviews[0]
reviews[0]={...old,boat:'b'}
await change({doc:reviews[0],previousDoc:{...old,boat:{id:'a'}},req,operation:'update'})
assert.deepEqual(totals.a,{averageRating:2,reviewCount:1})
assert.deepEqual(totals.b,{averageRating:5,reviewCount:1})
const removed=reviews.shift()
await Reviews.hooks.afterDelete[0]({doc:removed,req})
assert.deepEqual(totals.b,{averageRating:0,reviewCount:0})
console.log('Review access, approval, transfer and deletion checks passed with an in-memory adapter')
