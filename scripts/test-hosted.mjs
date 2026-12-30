import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import worker from '../dist/server/index.js'

const sqlite = new DatabaseSync(':memory:')
sqlite.exec(readFileSync('drizzle/0000_papertrail.sql','utf8').replaceAll('--> statement-breakpoint',''))
class Statement {
  constructor(sql,params=[]){this.sql=sql;this.params=params}
  bind(...params){return new Statement(this.sql,params)}
  async first(){return sqlite.prepare(this.sql).get(...this.params)??null}
  async all(){return {results:sqlite.prepare(this.sql).all(...this.params),meta:{}}}
  async run(){return {results:[],meta:sqlite.prepare(this.sql).run(...this.params)}}
}
const DB={prepare:sql=>new Statement(sql),async batch(stmts){
 sqlite.exec('BEGIN')
 try {const out=[];for (const s of stmts)out.push(await s.run());sqlite.exec('COMMIT');return out}
 catch(e){sqlite.exec('ROLLBACK');throw e}
}}
const env={DB}
const domain='https://test.invalid'
const fetchAPI=(path,cookie,body)=>worker.fetch(new Request(domain+path,{method:body===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json',Origin:domain})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env)
const a=await fetchAPI('/api/desk')
assert.equal(a.status,200)
const cookieA=a.headers.get('set-cookie').split(';')[0]
assert.ok(a.headers.get('set-cookie').includes('HttpOnly; Secure; SameSite=Strict'))
let data=await a.json()
assert.equal(data.orders.length,12)
assert.equal(data.queue.length,10)
const b=await fetchAPI('/api/desk')
const cookieB=b.headers.get('set-cookie').split(';')[0]
assert.notEqual(cookieA,cookieB)
const command={action:'hold',revision:0,actor:'Demo tester',reason:'Awaiting clear scan'}
const hold=await fetchAPI('/api/desk/PT-1002/transition',cookieA,command)
assert.equal(hold.status,200)
assert.equal((await hold.json()).orders.find(x=>x.reference==='PT-1002').stage,'ON_HOLD')
assert.equal((await fetchAPI('/api/desk/PT-1002/transition',cookieA,command)).status,409)
const status=await fetchAPI('/api/track',cookieA,{reference:' PT-1002 ',email:'Daniel.Okoro@example.com'})
assert.deepEqual(Object.keys(await status.json()).sort(),['reference','service','stage','stageSince'])
const history=await (await fetchAPI('/api/desk/PT-1002/history',cookieA)).json()
assert.equal(history.length,1)
const other=await (await fetchAPI('/api/desk',cookieB)).json()
assert.equal(other.orders.find(x=>x.reference==='PT-1002').stage,'DOCS_CHECKED')
assert.deepEqual(await (await fetchAPI('/api/desk/PT-1002/history',cookieB)).json(),[])
assert.equal((await fetchAPI('/api/desk/PT-1002/transition',cookieA,{action:'advance',revision:1,actor:'x'})).status,422)
assert.equal((await fetchAPI('/api/desk/PT-1002/transition',cookieA,{action:'resume',revision:1,actor:'x'})).status,200)
assert.equal((await fetchAPI('/api/desk/PT-1002/transition',cookieA,{action:'advance',revision:2,actor:'x',stage:'DELIVERED'})).status,400)
const no=await fetchAPI('/api/track',cookieB,{reference:'PT-1002',email:'wrong@example.com'})
assert.equal(no.status,404)
const home=await fetchAPI('/')
assert.equal(home.status,200);assert.match(await home.text(),/PaperTrail Desk/)
sqlite.close()
console.log('Hosted worker validation passed: both sessions isolated, state/history durable, forged transitions rejected, tracker minimal, seed and frontend served.')
