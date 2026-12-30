import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStore } from '../server/db.ts'
import { createApp } from '../server/app.ts'
import type { DeskData, AuditEntry, TrackingResult } from '../shared/model.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'

const today='2027-01-11'
async function fixture(run: (get: (path:string)=>Promise<Response>, post:(path:string,body:unknown)=>Promise<Response>)=>Promise<void>) {
  const store=createStore(':memory:')
  const server=await new Promise<Server>(resolve=>{const s=createApp(store,today).listen(0,'127.0.0.1',()=>resolve(s))})
  try {
    const address=server.address()
    if (!address || typeof address==='string') throw Error('No listening port')
    const base='http://127.0.0.1:'+address.port
    await run(path=>fetch(base+path), (path,body)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}))
  } finally { await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));store.close() }
}
test('database imports twelve records; dates, risk totals and duplicate warning', async()=>fixture(async get=>{
  const result=await (await get('/api/desk')).json() as DeskData
  assert.equal(result.today,today)
  assert.equal(result.orders.length,12)
  assert.equal(result.queue.length,10)
  assert.deepEqual(result.orders.reduce<Record<string,number>>((a,o)=>(a[o.health]=(a[o.health]??0)+1,a),{}),{'Late':4,'At risk':4,'On track':3,'Delivered':1})
  assert.deepEqual(result.orders.find(o=>o.reference==='PT-1007')?.duplicateRefs,['PT-1008'])
  assert.equal(result.orders.find(o=>o.reference==='PT-1006')?.dueDate,'2027-01-15')
  assert.equal(result.orders.find(o=>o.reference==='PT-1009')?.holdReason,null)
}))
test('valid hold, resume and advance write audit trail; stale write rejected', async()=>fixture(async(get,post)=>{
  const endpoint='/api/desk/PT-1002/transition'
  const hold={action:'hold',revision:0,actor:'Test Operator',reason:'Waiting for scan'}
  assert.equal((await post(endpoint,hold)).status,200)
  assert.equal((await post(endpoint,hold)).status,409)
  assert.equal((await post(endpoint,{action:'advance',revision:1,actor:'Tester'})).status,422)
  assert.equal((await post(endpoint,{action:'resume',revision:1,actor:'Tester'})).status,200)
  const final=await post(endpoint,{action:'advance',revision:2,actor:'Tester'})
  assert.equal(final.status,200)
  const data=await final.json() as DeskData
  assert.equal(data.orders.find(o=>o.reference==='PT-1002')?.stage,'SUBMITTED')
  const events=await (await get('/api/desk/PT-1002/history')).json() as AuditEntry[]
  assert.equal(events.length,3)
  assert.equal(events[2].actor,'Test Operator')
  assert.equal(events[2].reason,'Waiting for scan')
  assert.equal(events[1].toStage,'DOCS_CHECKED')
  assert.ok(Number.isFinite(Date.parse(events[0].timestamp)))
}))
test('API rejects forged destination, missing actor, blank reason, delivered transition and missing order', async()=>fixture(async(get,post)=>{
  const endpoint='/api/desk/PT-1001/transition'
  assert.equal((await post(endpoint,{action:'advance',revision:0,actor:'Tester',stage:'DELIVERED'})).status,400)
  assert.equal((await post(endpoint,{action:'advance',revision:0,actor:' '})).status,400)
  assert.equal((await post(endpoint,{action:'hold',revision:0,actor:'Tester',reason:'   '})).status,422)
  assert.equal((await post('/api/desk/PT-1005/transition',{action:'hold',revision:0,actor:'Tester',reason:'x'})).status,422)
  assert.equal((await post('/api/desk/MISSING/transition',{action:'advance',revision:0,actor:'Tester'})).status,404)
  assert.deepEqual(await (await get('/api/desk/PT-1001/history')).json(),[])
}))
test('customer matching normalizes email/reference and returns a minimal, fresh projection', async()=>fixture(async(_get,post)=>{
  const match=await post('/api/track',{reference:' pt-1003 ',email:' MEI.TANAKA@example.com '})
  assert.equal(match.status,200)
  assert.equal(match.headers.get('cache-control'),'no-store')
  const result=await match.json() as TrackingResult
  assert.deepEqual(Object.keys(result).sort(),['reference','service','stage','stageSince'])
  assert.equal(result.stage,'RECEIVED')
  const mismatch=await post('/api/track',{reference:'PT-1003',email:'wrong@example.com'})
  const unknown=await post('/api/track',{reference:'PT-9999',email:'wrong@example.com'})
  assert.equal(mismatch.status,404)
  assert.equal(unknown.status,404)
  assert.deepEqual(await mismatch.json(),await unknown.json())
  await post('/api/desk/PT-1003/transition',{action:'hold',revision:0,actor:'Internal Staff',reason:'Internal note'})
  const fresh=await (await post('/api/track',{reference:'PT-1003',email:'mei.tanaka@example.com'})).json() as TrackingResult
  assert.equal(fresh.stage,'ON_HOLD')
  assert.ok(!JSON.stringify(fresh).includes('Internal'))
}))
test('imported missing hold reason can be resumed without inventing baseline history',async()=>fixture(async(get,post)=>{
  const before=await (await get('/api/desk/PT-1009/history')).json()
  assert.deepEqual(before,[])
  const result=await post('/api/desk/PT-1009/transition',{action:'resume',revision:0,actor:'Test'})
  assert.equal(result.status,200)
  const data=await result.json() as DeskData
  assert.equal(data.orders.find(o=>o.reference==='PT-1009')?.stage,'DOCS_CHECKED')
}))
test('restart preserves order revision and audit history',()=>{
  const directory=mkdtempSync(join(tmpdir(),'papertrail-'))
  const filename=join(directory,'test.sqlite')
  try {
    const first=createStore(filename)
    first.change('PT-1001',0,'hold','Tester','Waiting',today)
    first.close()
    const second=createStore(filename)
    try {assert.equal(second.snapshot(today).orders.find(o=>o.reference==='PT-1001')?.stage,'ON_HOLD');assert.equal(second.history('PT-1001').length,1);assert.equal(second.snapshot(today).orders.length,12)} finally {second.close()}
  } finally {rmSync(directory,{recursive:true,force:true})}
})
