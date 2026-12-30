import React, { useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { stages, stageLabel, serviceLabel, serviceDays, type DeskData, type Order, type Stage, type Health, type Command, type AuditEntry, type TrackingResult } from '../shared/model.ts'
import { request, dateLabel } from './api.ts'
import './styles.css'

const healthClass = (health: Health) => health.toLowerCase().replace(' ', '-')
function Brand() { return <div className="brand"><span className="mark" aria-hidden="true"><i/><i/><i/></span><span>PaperTrail<span className="brand-sub">Operations desk</span></span></div> }
function Pill({ health }: { health: Health }) { return <span className={'pill '+healthClass(health)}><span/>{health}</span> }
function StageBadge({ stage }: { stage: Stage }) { return <span className={'stage-badge '+(stage === 'ON_HOLD' ? 'hold' : '')}>{stageLabel[stage]}</span> }

function Desk() {
  const queueView = location.pathname === '/queue'
  const [data, setData] = useState<DeskData>()
  const [error, setError] = useState('')
  const [stage, setStage] = useState('all')
  const [health, setHealth] = useState('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string>()
  const [notice, setNotice] = useState('')
  const [staff, setStaff] = useState('')
  async function refresh() {
    try { setData(await request<DeskData>('/api/desk')); setError('') }
    catch (e) { setError((e as Error).message) }
  }
  useEffect(() => { void refresh() }, [])
  const current = data?.orders.find(o => o.reference === selected)
  const total = data?.orders.length ?? 0
  const counts = (['Late','At risk','On track','Delivered'] as Health[]).map(label => ({ label, count: data?.orders.filter(o => o.health === label).length ?? 0 }))
  const sorted = data ? queueView ? data.queue.map(ref => data.orders.find(o => o.reference === ref)!).filter(Boolean)
    : [...data.orders].sort((a,b) => Number(a.stage === 'DELIVERED') - Number(b.stage === 'DELIVERED') || a.dueDate.localeCompare(b.dueDate) || a.reference.localeCompare(b.reference)) : []
  const shown = sorted.filter(o => (stage === 'all' || stage === o.stage) && (health === 'all' || health === o.health) &&
    (o.reference+' '+o.customerName).toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="shell">
    <aside className="sidebar">
      <Brand/>
      <nav aria-label="Operations navigation">
        <a href="/" className={!queueView ? 'active' : ''}><span aria-hidden="true">▤</span> All orders</a>
        <a href="/queue" className={queueView ? 'active' : ''}><span aria-hidden="true">◈</span> Priority queue</a>
      </nav>
      <div className="side-bottom">
        <div className="reference-date"><span className="muted-light">REFERENCE DATE</span><strong>{data ? dateLabel(data.today) : 'Loading…'}</strong><span>Business-day targets</span></div>
        <a href="/track" className="tracker-link">Customer tracking <span aria-hidden="true">↗</span></a>
      </div>
    </aside>
    <main className="workspace">
      <header className="topbar"><span>Operations <span className="breadcrumb">/</span> {queueView ? 'Priority queue' : 'All orders'}</span><button className="button quiet" onClick={() => void refresh()}>↻ Refresh</button></header>
      <section className="content">
        <div className="heading"><div><h1>{queueView ? 'Morning priorities' : 'Order overview'}</h1><p>{queueView ? 'Ten recommendations for the next operations shift.' : 'Monitor service deadlines and document progress.'}</p></div><span className="date-chip">{data ? dateLabel(data.today) : 'Loading'}</span></div>
        {error && <div role="alert" className="alert">{error} <button className="button quiet" onClick={() => void refresh()}>Retry</button></div>}
        {notice && <div role="status" className="notice">{notice}<button aria-label="Dismiss notification" onClick={() => setNotice('')}>×</button></div>}
        {data && <>
          <div className="metrics" aria-label="Order timing summary">
            <button onClick={() => setHealth('all')} className={'metric '+(health === 'all' ? 'selected' : '')}><span>Total orders</span><strong>{total}</strong><small>{total-counts[3].count} open</small></button>
            {counts.map(({label,count}) => <button key={label} onClick={() => setHealth(label)} className={'metric '+healthClass(label)+(health === label ? ' selected' : '')}><span>{label}</span><strong>{count}</strong><small>{label === 'Late' ? 'Past service target' : label === 'At risk' ? 'Due within 2 workdays' : label === 'On track' ? 'Not due soon' : 'Completed'}</small></button>)}
          </div>
          {queueView && <div className="queue-guide"><div><strong>How the queue is ranked</strong><p>Deadline urgency + customer need + time waiting + follow-up or delivery opportunities.</p></div><a href="/"><span>View all {total} orders</span> →</a></div>}
          <section className="table-card" aria-label={queueView ? 'Priority orders' : 'Orders'}>
            <div className="table-head"><div><h2>{queueView ? 'Recommended worklist' : 'Orders'}</h2><p>{shown.length} of {sorted.length} {queueView ? 'recommendations' : 'orders'}</p></div>
              <div className="filters">
                <label className="search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search orders" placeholder="Search orders" value={query} onChange={e => setQuery(e.target.value)}/></label>
                <label><span>Stage</span><select aria-label="Stage" value={stage} onChange={e => setStage(e.target.value)}><option value="all">All stages</option>{[...stages,'ON_HOLD' as const].map(s => <option key={s} value={s}>{stageLabel[s]}</option>)}</select></label>
                <label><span>Timing</span><select aria-label="Timing" value={health} onChange={e => setHealth(e.target.value)}><option value="all">All timing</option>{counts.map(({label}) => <option key={label}>{label}</option>)}</select></label>
                <button className="button quiet" onClick={() => {setStage('all');setHealth('all');setQuery('')}}>Clear</button>
              </div>
            </div>
            <div className="table-scroll"><table><thead><tr>{queueView && <th>Rank</th>}<th>Order / customer</th><th>Service</th><th>Stage</th><th>Due date</th><th>Timing</th>{queueView && <th>Priority reasons</th>}<th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{shown.map(o => <tr key={o.reference}>
                {queueView && <td data-label="Rank"><span className="rank">{data.queue.indexOf(o.reference)+1}</span></td>}
                <td data-label="Order / customer"><button className="order-link" onClick={() => setSelected(o.reference)}>{o.reference}</button><span className="customer">{o.customerName}</span>{o.duplicateRefs.length > 0 && <span className="duplicate">Possible duplicate</span>}</td>
                <td data-label="Service">{serviceLabel[o.service]}</td><td data-label="Stage"><StageBadge stage={o.stage}/>{o.stage === 'ON_HOLD' && <small className="subline">From {o.heldFrom ? stageLabel[o.heldFrom] : 'unknown'}</small>}</td>
                <td data-label="Due date"><strong className={o.health === 'Late' ? 'date-late' : 'date'}>{dateLabel(o.dueDate)}</strong>{o.neededBy && <small className="subline">Need: {dateLabel(o.neededBy)}</small>}</td>
                <td data-label="Timing"><Pill health={o.health}/></td>
                {queueView && <td data-label="Priority reasons"><strong>{o.priority.score} points</strong><small className="subline">{o.priority.reasons.join(' · ') || 'Routine follow-up'}</small></td>}
                <td><button className="button small" onClick={() => setSelected(o.reference)} aria-label={'Open '+o.reference}>Open →</button></td>
              </tr>)}</tbody></table>
            {!shown.length && <div className="empty">No orders match these filters. <button className="order-link" onClick={() => {setStage('all');setHealth('all');setQuery('')}}>Clear filters</button></div>}
            </div>
            <div className="table-foot">Targets count Monday–Friday, starting after receipt. Holds do not stop the service clock.</div>
          </section>
        </>}
        {!data && !error && <div className="empty">Loading the operations desk…</div>}
      </section>
    </main>
    {current && <OrderDialog key={current.reference} order={current} staff={staff} setStaff={setStaff} onClose={() => setSelected(undefined)} onRefresh={refresh} onSaved={next => {setData(next);setNotice(current.reference+' updated successfully.')}}/>}
  </div>
}
function OrderDialog({order, staff, setStaff, onClose, onSaved, onRefresh}: {order:Order,staff:string,setStaff:(s:string)=>void,onClose:()=>void,onSaved:(d:DeskData)=>void,onRefresh:()=>Promise<void>}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [history, setHistory] = useState<AuditEntry[]>()
  const [historyError, setHistoryError] = useState('')
  const [reason, setReason] = useState('')
  const [action, setAction] = useState<Command>(order.stage === 'ON_HOLD' ? 'resume' : 'advance')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  useEffect(() => {dialog.current?.showModal()}, [])
  useEffect(() => {
    let alive = true
    setHistory(undefined);setHistoryError('')
    request<AuditEntry[]>('/api/desk/'+encodeURIComponent(order.reference)+'/history').then(x => {if(alive)setHistory(x)}).catch(e => {if(alive)setHistoryError(e.message)})
    setAction(order.stage === 'ON_HOLD' ? 'resume' : 'advance')
    return () => {alive=false}
  }, [order.reference, order.revision, order.stage])
  async function submit(e: FormEvent) {
    e.preventDefault();setBusy(true);setMessage('')
    try {
      const next = await request<DeskData>('/api/desk/'+encodeURIComponent(order.reference)+'/transition', { action, actor:staff, revision:order.revision, ...(action === 'hold' ? {reason} : {}) })
      onSaved(next); setReason(''); setMessage('Change saved.')
    } catch (e) { setMessage((e as Error).message); await onRefresh() }
    finally {setBusy(false)}
  }
  const advance = stages[stages.indexOf(order.stage as typeof stages[number])+1]
  const stageIndex = stages.indexOf((order.stage === 'ON_HOLD' ? order.heldFrom : order.stage) as typeof stages[number])
  return <dialog className="drawer" ref={dialog} onCancel={onClose} onClose={onClose} aria-labelledby="order-detail-title">
    <div className="drawer-top"><div><span className="eyebrow">ORDER DETAILS</span><h2 id="order-detail-title">{order.reference}</h2><p>{order.customerName} · {serviceLabel[order.service]}</p></div><button className="close" onClick={onClose} aria-label="Close details">×</button></div>
    <div className="drawer-body">
      <div className="details-summary"><StageBadge stage={order.stage}/><Pill health={order.health}/></div>
      <dl className="details-grid"><div><dt>Received</dt><dd>{dateLabel(order.receivedOn)}</dd></div><div><dt>Service due ({serviceDays[order.service]} workdays)</dt><dd>{dateLabel(order.dueDate)}</dd></div><div><dt>Customer needs by</dt><dd>{dateLabel(order.neededBy)}</dd></div><div><dt>Current stage since</dt><dd>{dateLabel(order.stageSince)}</dd></div></dl>
      {order.duplicateRefs.length > 0 && <div className="alert">Possible duplicate of {order.duplicateRefs.join(', ')}. Verify before processing; both references are retained.</div>}
      {order.stage === 'ON_HOLD' && <div className="alert"><strong>Hold · {order.heldFrom && stageLabel[order.heldFrom]}</strong><p>{order.holdReason || 'Reason missing in imported record. Confirm with the team.'}</p></div>}
      <h3>Stage progression</h3>
      <ol className="progress">{stages.map((s,i) => <li key={s} className={i < stageIndex ? 'done' : i === stageIndex ? 'current' : ''}><span>{i<stageIndex?'✓':i+1}</span>{stageLabel[s]}{i===stageIndex&&order.stage==='ON_HOLD'&&<small>Paused</small>}</li>)}</ol>
      <h3>Update order</h3>
      {order.stage === 'DELIVERED' ? <p className="muted-text">This order is closed. No further changes are allowed.</p> :
      <form className="update-form" onSubmit={submit}>
        <label>Staff name<input value={staff} onChange={e => setStaff(e.target.value)} maxLength={80} required placeholder="Enter your name"/></label>
        <label>Action<select aria-label="Action" value={action} onChange={e=>setAction(e.target.value as Command)}>{order.stage === 'ON_HOLD' ? <option value="resume">Resume to {order.heldFrom && stageLabel[order.heldFrom]}</option> : <><option value="advance">Advance to {advance && stageLabel[advance]}</option><option value="hold">Put on hold</option></>}</select></label>
        {action === 'hold' && <label>Hold reason<textarea value={reason} onChange={e=>setReason(e.target.value)} required maxLength={500} rows={3} placeholder="Why is this order blocked?"/></label>}
        <button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save change'}</button>
      </form>}
      {message && <p role="status" className="message">{message}</p>}
      <h3>Change history</h3>
      {historyError ? <p role="alert">{historyError}</p> : history === undefined ? <p className="muted-text">Loading history…</p> : history.length === 0 ? <p className="muted-text">No recorded changes yet. Imported stage is the baseline.</p> : <ul className="history">{history.map(h=><li key={h.revision}><div><strong>{stageLabel[h.fromStage]} → {stageLabel[h.toStage]}</strong><small>{h.actor} · {new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(h.timestamp))} UTC</small></div>{h.reason && <p>{h.reason}</p>}</li>)}</ul>}
    </div>
  </dialog>
}

const plainStatus: Record<Stage,string> = {
  RECEIVED: 'We have received your order and will check your documents.',
  DOCS_CHECKED: 'Your documents have been checked. We are preparing the next step.',
  SUBMITTED: 'Your application has been submitted for processing.',
  ISSUED: 'Your document has been issued. We are arranging delivery.',
  DELIVERED: 'Your document has been delivered.',
  ON_HOLD: 'Your order is temporarily paused. Our team will contact you if anything is needed.'
}
function Tracker() {
  const [reference,setReference] = useState('')
  const [email,setEmail] = useState('')
  const [result,setResult] = useState<TrackingResult>()
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  async function lookup(e:FormEvent) {
    e.preventDefault();setBusy(true);setError('');setResult(undefined)
    try {setResult(await request<TrackingResult>('/api/track',{reference,email}))} catch(e){setError((e as Error).message)}
    finally{setBusy(false)}
  }
  return <div className="tracking-page"><header className="tracking-header"><Brand/><span>Customer tracking</span></header><main className="tracking-main">
    <div className="tracking-intro"><span className="eyebrow">YOUR DOCUMENTS</span><h1>Track your order.</h1><p>Enter your order reference and the email address used when placing your order.</p></div>
    <form className="tracking-form" onSubmit={lookup}><label>Order reference<input required maxLength={40} value={reference} onChange={e=>setReference(e.target.value)} placeholder="PT-1001" autoComplete="off"/></label><label>Email address<input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email"/></label><button className="button primary" disabled={busy}>{busy?'Looking up…':'Find my order →'}</button>{error&&<p className="alert" role="alert">{error}</p>}</form>
    {result && <section className="tracking-result" aria-live="polite"><div className="result-title"><div><span className="eyebrow">{result.reference}</span><h2>{serviceLabel[result.service]}</h2></div><StageBadge stage={result.stage}/></div><p>{plainStatus[result.stage]}</p><small>Current status since {dateLabel(result.stageSince)}.</small>
    {result.stage !== 'ON_HOLD' && <ol className="progress">{stages.map((s,i)=><li key={s} className={i<stages.indexOf(result.stage as typeof stages[number])?'done':s===result.stage?'current':''}><span>{i<stages.indexOf(result.stage as typeof stages[number])?'✓':i+1}</span>{stageLabel[s]}</li>)}</ol>}</section>}
    <p className="privacy-note">Only your order status is shown. Staff notes and internal history remain private.</p>
  </main></div>
}
createRoot(document.getElementById('root')!).render(<React.StrictMode>{location.pathname === '/track' ? <Tracker/> : <Desk/>}</React.StrictMode>)
