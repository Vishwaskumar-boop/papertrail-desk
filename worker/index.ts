import { chooseQueue, duplicateKey, enrich, isDate, move, RuleViolation } from '../server/rules.ts'
import type { Sample, Command, TrackingResult } from '../shared/model.ts'
import seedData from '../data/orders.json'
import { assets } from './generated-assets.ts'

type Result<T = Record<string, unknown>> = { results: T[], meta: { changes?: number } }
interface Statement {
  bind(...params: (string | number | null)[]): Statement
  all<T>(): Promise<Result<T>>
  first<T>(): Promise<T | null>
  run(): Promise<Result>
}
interface DB { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<Result[]> }
interface Env { DB: DB; REFERENCE_DATE?: string }
type Stored = Sample & { revision: number }
type Change = { revision: number, stage: Sample['stage'], stageSince: string, heldFrom: Sample['heldFrom'], holdReason: string | null, fromStage: string, actor: string, timestamp: string, action: Command, reason: string | null, reference: string }
const cookieName = '__Host-papertrail-demo'
const mismatch = 'No matching order. Please check your reference and email.'
const base = seedData as Sample[]

function session(req: Request) {
  const existing = req.headers.get('cookie')?.split(';').map(x => x.trim()).find(x => x.startsWith(cookieName+'='))?.split('=')[1]
  if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(existing)) return { id: existing, cookie: null }
  const id = crypto.randomUUID()
  return { id, cookie: cookieName+'='+id+'; Path=/; Max-Age=86400; HttpOnly; Secure; SameSite=Strict' }
}
function respond(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' } })
}
function fail(error: string, status: number) { return respond({error}, status) }
function attachCookie(res: Response, cookie: string | null) {
  if (cookie) res.headers.append('Set-Cookie',cookie)
  return res
}

// Idempotent data import; schema itself is installed from the ordered D1 migration.
async function ensureSeed(db: DB) {
  const count = await db.prepare('SELECT COUNT(*) AS count FROM seed_orders').first<{count:number}>()
  if (count?.count === base.length) return
  await db.batch(base.map(o => db.prepare('INSERT OR IGNORE INTO seed_orders(reference,customerName,email,service,receivedOn,stage,stageSince,neededBy,heldFrom,holdReason) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(o.reference,o.customerName,o.email.trim().toLowerCase(),o.service,o.receivedOn,o.stage,o.stageSince,o.neededBy,o.heldFrom,o.holdReason)))
}

async function current(db: DB, scope: string): Promise<Stored[]> {
  const seeds = (await db.prepare('SELECT * FROM seed_orders ORDER BY reference').all<Sample>()).results
  const changes = (await db.prepare('SELECT * FROM demo_changes WHERE session_id=? ORDER BY reference,revision DESC').bind(scope).all<Change>()).results
  const latest = new Map<string,Change>()
  for (const c of changes) if (!latest.has(c.reference)) latest.set(c.reference,c)
  return seeds.map(o => {
    const c=latest.get(o.reference)
    return c ? {...o,stage:c.stage,stageSince:c.stageSince,heldFrom:c.heldFrom,holdReason:c.holdReason,revision:c.revision} : {...o,revision:0}
  })
}
function snapshot(rows: Stored[], today: string) {
  const groups=new Map<string,string[]>()
  for (const row of rows) groups.set(duplicateKey(row),[...(groups.get(duplicateKey(row))??[]),row.reference])
  const orders=rows.map(o=>enrich(o,today,groups.get(duplicateKey(o))!.filter(ref=>ref!==o.reference)))
  return {today,orders,queue:chooseQueue(orders)}
}
async function body(req: Request): Promise<Record<string,unknown> | null> {
  if (!(req.headers.get('content-type')??'').startsWith('application/json')) return null
  if (Number(req.headers.get('content-length')??0)>8192) return null
  // Limit the stream as well as the declared length, including chunked requests.
  const reader=req.body?.getReader()
  if(!reader) return null
  let length=0; const parts:Uint8Array[]=[]
  try {
    while (true) {const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>8192){await reader.cancel();return null}parts.push(value)}
    const bytes=new Uint8Array(length);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length}
    const data=JSON.parse(new TextDecoder().decode(bytes))
    return data&&typeof data==='object'&&!Array.isArray(data)?data:null
  } catch { return null }
}
async function api(req:Request,env:Env,scope:string,url:URL) {
  const today=env.REFERENCE_DATE??'2027-01-11'
  if(!isDate(today)) return fail('Invalid comparison date.',500)
  if(req.method==='POST') {
    const origin=req.headers.get('Origin')
    if(origin&&origin!==url.origin) return fail('Cross-site request rejected.',403)
  }
  await ensureSeed(env.DB)
  if(req.method==='GET'&&url.pathname==='/api/desk') return respond(snapshot(await current(env.DB,scope),today))
  if(req.method==='POST'&&url.pathname==='/api/track') {
    const input=await body(req)
    if(!input||Object.keys(input).length!==2||typeof input.reference!=='string'||input.reference.length>40||typeof input.email!=='string'||input.email.length>254) return fail(mismatch,404)
    const ref=input.reference.trim().toUpperCase(),email=input.email.trim().toLowerCase()
    const order=(await current(env.DB,scope)).find(o=>o.reference===ref&&o.email===email)
    if(!order) return fail(mismatch,404)
    const result:TrackingResult={reference:order.reference,service:order.service,stage:order.stage,stageSince:order.stageSince}
    return respond(result)
  }
  const match=/^\/api\/desk\/([^/]+)\/(history|transition)$/.exec(url.pathname)
  if(!match)return fail('Unknown API endpoint.',404)
  const reference=decodeURIComponent(match[1])
  if(req.method==='GET'&&match[2]==='history'){
    if(!base.some(o=>o.reference===reference))return fail('Order not found.',404)
    const result=await env.DB.prepare('SELECT revision,fromStage,stage AS toStage,actor,timestamp,action,reason FROM demo_changes WHERE session_id=? AND reference=? ORDER BY revision DESC').bind(scope,reference).all()
    return respond(result.results)
  }
  if(req.method==='POST'&&match[2]==='transition'){
    const input=await body(req), allowed=['action','actor','revision','reason']
    if(!input||Object.keys(input).some(k=>!allowed.includes(k))||
      typeof input.action!=='string'||!['advance','hold','resume'].includes(input.action)||
      typeof input.actor!=='string'||!input.actor.trim()||input.actor.trim().length>80||
      typeof input.revision!=='number'||!Number.isSafeInteger(input.revision)||input.revision<0||
      (input.reason!==undefined&&(typeof input.reason!=='string'||input.reason.length>500))) return fail('Check action, staff name, revision and hold reason.',400)
    const rows=await current(env.DB,scope),order=rows.find(o=>o.reference===reference)
    if(!order)return fail('Order not found.',404)
    if(order.revision!==input.revision)return fail('Order changed. Refresh and review the latest status.',409)
    if(order.revision>=100)return fail('Demo limit reached for this order. Open a fresh browser session.',429)
    const action=input.action as Command
    let next
    try{next=move(order,action,input.reason as string|undefined)}catch(e){if(e instanceof RuleViolation)return fail(e.message,422);throw e}
    // The event is both the state update and immutable history entry. Only one
    // concurrent writer can claim the next revision for this browser session.
    const saved=await env.DB.prepare('INSERT OR IGNORE INTO demo_changes(session_id,reference,revision,stage,stageSince,heldFrom,holdReason,fromStage,actor,timestamp,action,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(scope,reference,order.revision+1,next.stage,today,next.heldFrom,next.holdReason,order.stage,input.actor.trim(),new Date().toISOString(),action,action==='hold'?next.holdReason:action==='resume'?order.holdReason:null).run()
    if(saved.meta.changes!==1)return fail('Order changed. Refresh and review the latest status.',409)
    return respond(snapshot(await current(env.DB,scope),today))
  }
  return fail('Unknown API endpoint.',404)
}

export default { async fetch(req:Request,env:Env):Promise<Response>{
  const url=new URL(req.url),s=session(req)
  try {
    if(url.pathname.startsWith('/api/'))return attachCookie(await api(req,env,s.id,url),s.cookie)
    const path=['/','/track','/queue'].includes(url.pathname)?'/index.html':url.pathname
    const asset=assets[path]
    if(asset&&req.method==='GET')return attachCookie(new Response(asset.content,{headers:{'Content-Type':asset.type,'Cache-Control':path==='/index.html'?'no-store':'public, max-age=86400','X-Content-Type-Options':'nosniff'}}),path==='/index.html'?s.cookie:null)
    return new Response('Not found',{status:404})
  }catch(e){console.error('PaperTrail API failure',e instanceof Error?e.message:'unknown');return attachCookie(fail('Unexpected server error.',500),s.cookie)}
}}
