import { canUseGate, hasPermission, mayViewVisit } from '../auth/auth-data'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { SortHeading, RecordPagination, RecordEmpty } from '../../shared/ui/RecordTableTools'
import { useRecordPage, compareLogbookRecords } from '../../shared/hooks/useRecordPage'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useSummaryHref } from '../../shared/hooks/useSummaryHref'
import { useEffect, useRef, useState } from 'react'
import VisitorRegistration from './VisitorRegistration'
import { useCampusDate } from '../../shared/hooks/useCampusDate'
import { canCheckOut, campusDateTime, checkoutReferral, recordedInstant, visitorGatePosts, visitorGates, visitorPeriodMatches, visitorSummary, visitorEntryTimestamp, visitorCustodyLabel } from './visitor-data'
import type { MonitoredVisit } from './visitor-data'
import { useDemo } from '../../app/store'
import type { OperationalAttribution, Visit } from '../../data/data'
import { dateLabel } from '../../data/data'
import { Badge, Field, Footer, Heading, Modal, Panel, SearchBox, Select, Stats } from '../../shared/ui/ui'
import { FilterControl, FilterResults, FilterChips, MoreFiltersButton, QuickFilters } from '../../shared/ui/RecordFilters'
import type { ActiveFilter } from '../../shared/ui/RecordFilters'
import { DashboardContext } from '../dashboard/DashboardContext'
import { useDashboardEntry, useLogbookFilters } from '../../shared/hooks/useLogbookFilters'
import { visitorFilterDefaults, visitorPresets } from '../dashboard/dashboard-data'
const tableDefaults={...visitorFilterDefaults,sort:'Newest First',page:'1',pageSize:'10'}
const sortOptions=["Newest First","Oldest First","Visitor A-Z","Visitor Z-A","Gate A-Z","Gate Z-A"]
const sortColumns:Record<string,[string,string]>={"Visitor":["Visitor A-Z","Visitor Z-A"],"Entry":["Newest First","Oldest First"]}
const visitLabel=(visit:MonitoredVisit|Visit)=>'name' in visit?visit.name:visit.id
export default function Visitors(){
  const [params,setParams]=useSearchParams()
  const clearFilters=()=>{const next=new URLSearchParams(params);for(const key of ["search","gate","period","status","outcome","vehicle","view","page"])next.delete(key);setParams(next,{replace:true})}
  const summaryHref=useSummaryHref()
  const db=useDemo()
  const monitoring=hasPermission(db.currentUser,'visitors.monitor')
  const visits: (MonitoredVisit|Visit)[]=monitoring?db.monitoredVisits:db.visits.filter(visit=>mayViewVisit(db.currentUser,visit))
  const gates=monitoring?visitorGates:db.currentUser?.gates||[]
  const canRegister=!monitoring&&gates.some(gate=>canUseGate(db.currentUser,gate))
  const canTransactCheckout=!monitoring&&gates.some(gate=>canUseGate(db.currentUser,gate,'visitors.checkOut'))
  const mayCheckOut=(visit:MonitoredVisit)=>canCheckOut(visit)&&canTransactCheckout
  const gateOptions=['All',...gates.map(gate=>gate.startsWith('Gate 1')?'Gate 1':'Gate 2')]
  const visibleSortOptions=monitoring?sortOptions.filter(option=>!option.startsWith('Visitor')):sortOptions
  const campusToday=useCampusDate()
  const counts=visitorSummary(visits,campusToday)
  const [stage,setStage]=useState<'register'|'details'|'checkout'|'personnel'|null>(null)
  const [message,setMessage]=useState('')
  const [rosterKind,setRosterKind]=useState<'entry'|'exit'>('entry')
  const previousStage=useRef(stage)
  useEffect(()=>{
    const dialog=document.querySelector<HTMLDialogElement>('dialog.visitor-transaction')
    const viewport=window.visualViewport
    const refresh=()=>{if(dialog&&viewport){dialog.style.setProperty('--visitor-vh',viewport.height+'px');dialog.style.setProperty('--visitor-top',viewport.offsetTop+'px')}}
    refresh();viewport?.addEventListener('resize',refresh);viewport?.addEventListener('scroll',refresh)
    if(previousStage.current==='personnel'&&stage==='details'){document.querySelector<HTMLElement>('[data-personnel-trigger='+rosterKind+']')?.focus()}
    else if(previousStage.current&&stage&&stage!=='register'){const heading=document.querySelector<HTMLElement>('dialog .dialog-heading h2');heading?.setAttribute('tabindex','-1');heading?.focus()}
    previousStage.current=stage
    return ()=>{viewport?.removeEventListener('resize',refresh);viewport?.removeEventListener('scroll',refresh)}
  },[stage,rosterKind])
  const {filters,setFilter}=useLogbookFilters<typeof tableDefaults>(tableDefaults,monitoring?{}:visitorPresets,{gate:gateOptions,period:['Today','Week','Month','All'],status:['All','Inside','Exited'],outcome:['All','Entered','Denied'],vehicle:monitoring?['Any vehicle']:['Any vehicle','With vehicle','Without vehicle'],sort:visibleSortOptions,pageSize:['10','25','50']},{resetPageOnChange:['search','gate','period','status','outcome','vehicle','sort','pageSize']})
  const {search,gate,period,status,outcome,vehicle,sort}=filters
  const setSearch=(value:string)=>setFilter('search',value),setGate=(value:string)=>setFilter('gate',value),setPeriod=(value:string)=>setFilter('period',value),setStatus=(value:string)=>setFilter('status',value),setOutcome=(value:string)=>setFilter('outcome',value),setVehicle=(value:string)=>setFilter('vehicle',value)
  const [selectedId,setSelectedId]=useState('')
  const selectedRecord=visits.find(v=>v.id===selectedId)
  const selected=selectedRecord&&'name' in selectedRecord?selectedRecord:undefined
  const setSelected=(visit:MonitoredVisit|null)=>{setSelectedId(visit?.id||'');setStage(visit?'details':null)}
  const entry=useDashboardEntry(visits,record=>setSelected(record),canRegister?()=>setStage('register'):undefined,()=>setSelected(null))
  const rows=visits.filter(v=>{
    if((gate!=='All'&&!v.gate.startsWith(gate))||!visitorPeriodMatches(v.date,period,campusToday)||(status!=='All'&&v.status!==status)||(outcome!=='All'&&v.outcome!==outcome))return false
    const location=`${v.id} ${v.gate} ${v.exitGate||''}`
    if('name' in v){
      if(vehicle!=='Any vehicle'&&(vehicle==='With vehicle'?(!v.vehicle||v.vehicle==='No'):v.vehicle!=='No'))return false
      return `${v.name} ${v.id} ${v.identification} ${v.purpose} ${v.vehicle} ${v.pass} ${v.gate} ${v.exitGate||''}`.toLowerCase().includes(search.trim().toLowerCase())
    }
    return `${location} ${v.date} ${v.time} ${v.status} ${v.outcome}`.toLowerCase().includes(search.trim().toLowerCase())
  }).sort((a,b)=>compareLogbookRecords(a,b,sort,r=>sort.startsWith('Visitor')?visitLabel(r):sort.startsWith('Gate')?r.gate:visitorEntryTimestamp(r)))
  const [moreFilters,setMoreFilters]=useState(false)
  const pagination=useRecordPage(rows,filters.page,filters.pageSize,setFilter)
  const activeFilters:ActiveFilter[]=[
    ...(search.trim()?[{key:'search',label:`Search: ${search.trim()}`,remove:()=>setSearch('')}]:[]),
    ...(gate!=='All'?[{key:'gate',label:`Gate: ${gate}`,remove:()=>setGate('All')}]:[]),
    ...(period!=='Today'?[{key:'period',label:`Time period: ${period}`,remove:()=>setPeriod('Today')}]:[]),
    ...(status!=='All'?[{key:'status',label:`Status: ${status}`,remove:()=>setStatus('All')}]:[]),
    ...(outcome!=='All'?[{key:'outcome',label:`Outcome: ${outcome}`,remove:()=>setOutcome('All')}]:[]),
    ...(vehicle!=='Any vehicle'?[{key:'vehicle',label:vehicle,remove:()=>setVehicle('Any vehicle')}]:[]),
  ]
  const emptyVisitorState=!activeFilters.length&&period==='Today'&&visits.length?<div className="empty record-empty"><strong>No visitor records for today.</strong><p>New check-ins appear here. Choose all dates to review earlier records.</p><button className="outline" onClick={()=>setPeriod('All')}>Show all dates</button></div>:<RecordEmpty total={visits.length} active={activeFilters.length>0} noun="visitor records" clear={clearFilters}/>
  const checkout=(visit:MonitoredVisit)=>{setSelectedId(visit.id);setStage('checkout')}
  const guardName=db.visitorPersonnelName
  const actorName=(accountId?:string,personId?:string)=>accountId?db.visitorActorName(accountId):guardName(personId)
  const scheduledDuty=(attribution?:OperationalAttribution)=>attribution?.duty&&<>
    <p>Finalized duty: {attribution.duty.description} &middot; {attribution.duty.start}–{attribution.duty.end}
      {attribution.duty.date!==attribution.duty.endDate?' (ends next day)':''}</p>
    <p>Schedule reference: {attribution.duty.scheduleId}</p>
    {attribution.duty.reassignmentId&&<p>Temporary reassignment: {attribution.duty.reassignmentId}</p>}
  </>
  const transactionTime=(at?:string)=>{const timestamp=recordedInstant(at);if(!Number.isFinite(timestamp))return 'Not Recorded';const value=campusDateTime(new Date(timestamp));return dateLabel(value.date)+' '+value.seconds+' (Asia/Manila)'}
  const entryInfo=(visit:MonitoredVisit)=><><span className="visitor-date-line"><span>{dateLabel(visit.date)}</span><span className="visitor-clock">{visit.entryAt?campusDateTime(new Date(visit.entryAt)).seconds:visit.time}</span></span><small className="muted block">{visit.gate}</small></>
  const exitInfo=(visit:MonitoredVisit)=>{
    if(visit.outcome==='Denied')return <span className="muted">Not applicable</span>
    if(visit.status==='Inside')return <span className="muted">Not checked out</span>
    if(!visit.exitAt&&!visit.exitGate)return <span className="muted">Not Recorded</span>
    const when=visit.exitAt?campusDateTime(new Date(visit.exitAt)):undefined
    return <>{when?<time className="visitor-date-line" dateTime={visit.exitAt}><span>{dateLabel(when.date)}</span><span className="visitor-clock">{when.seconds}</span></time>:<span className="muted">Not Recorded</span>}<small className="muted block">{visit.exitGate||'Not Recorded'}</small></>
  }
  const visitStatus=(visit:MonitoredVisit)=><><Badge value={visit.outcome==='Denied'?'Denied':visit.status}/><small className="visitor-outcome">{visit.outcome==='Denied'?'Visit: Not applicable':`Entry: ${visit.outcome}`}</small></>
  const snapshot=selected&&(rosterKind==='entry'?selected.entryAssignment:selected.exitAssignment)
  const attribution=selected&&(rosterKind==='entry'?selected.entryAttribution:selected.exitAttribution)
  const recordedDuty=attribution?.duty
  const assignmentDate=(recordedDuty??snapshot)?.date
  const responsibleId=selected&&(rosterKind==='entry'?selected.entryGuardId:selected.exitGuardId)
  const actions=(visit:MonitoredVisit|Visit,mobile=false)=><><button className={mobile?'outline':'text-button'} onClick={()=>setSelected(visit)} aria-label={`View details for ${visitLabel(visit)}`}>{mobile?'View details':'View'}</button>{mayCheckOut(visit)&&<button className={mobile?'outline':'text-button'} onClick={()=>checkout(visit)} aria-label={`Check out ${visitLabel(visit)}`}>Check Out</button>}</>
  const headers=monitoring?['Visit reference','Entry','Exit','Status','Actions']:['Visitor','ID Type','Purpose','Entry','Exit','Status','ID Custody','Actions']
  return <><DashboardContext {...entry}/><Heading title="Gate & Visitor Management" subtitle={monitoring?'Monitor entry and exit records across both gates.':'Register visitors and manage campus entry and exit records.'} action={<div className="page-heading-actions visitor-heading-actions">{canRegister&&<button className="primary" onClick={()=>{setMessage('');setStage('register')}}>+ Register Visitor</button>}<span className="page-heading-caption">{monitoring?'Read-only · Both gates':db.currentUser?.role==='Security Head'?'Access: All gates':'Authorized gates: '+(gates.join(', ')||'None')}</span></div>}/>{message&&<p className="visitor-success" role="status">{message}</p>}<Stats title="Visitor overview" metadata={<>{dateLabel(campusToday)} &middot; Asia/Manila</>} context="Inside includes recorded visits from all dates." rows={[
{label:'Currently Inside',value:counts.inside,note:'Recorded entry/exit status; exits may be missing',href:summaryHref('/visitors',{period:'All',status:'Inside',outcome:'Entered'})},
{label:'Entries Today',value:counts.entries,note:'Admitted visits on the campus date',href:summaryHref('/visitors',{period:'Today',outcome:'Entered'})},
...(!monitoring?[{label:'Vehicle Entries Today',value:counts.vehicles,note:'Admitted visits with vehicles',href:summaryHref('/visitors',{period:'Today',outcome:'Entered',vehicle:'With vehicle'})}]:[]),
{label:'Denied Today',value:counts.denied,note:'Entry denied on the campus date',emphasis:'attention',href:summaryHref('/visitors',{period:'Today',outcome:'Denied'})}]}/><Panel title="Access History" className="record-filters record-results-panel" action={<FilterResults count={rows.length} total={visits.length} unit="records" active={activeFilters.length>0} clear={clearFilters}/>}>
    <div className="record-toolbar">
      <QuickFilters label="Visitor status" options={['All','Inside','Exited']} value={status} change={setStatus}/>
      <div className="record-toolbar-search"><SearchBox value={search} change={setSearch} placeholder={monitoring?'Search visit reference or gate...':'Search visitors...'}/></div>
      <FilterControl label="Time period"><Select label="Time period" options={['Today','Week','Month','All']} value={period} change={setPeriod}/></FilterControl>
      <FilterControl label="Sort"><Select label="Sort visitors" value={sort} change={value=>setFilter('sort',value)} options={visibleSortOptions}/></FilterControl>
      <MoreFiltersButton expanded={moreFilters} toggle={()=>setMoreFilters(v=>!v)} active={Number(gate!=='All')+Number(outcome!=='All')+Number(vehicle!=='Any vehicle')} controls="visitor-extra-filters"/>
    </div>
    <div className="filter-row record-filter-row record-extra-filters" id="visitor-extra-filters" hidden={!moreFilters}>
      <FilterControl label="Gate"><Select label="Gate" options={gateOptions} value={gate} change={setGate}/></FilterControl>
      <FilterControl label="Outcome"><Select label="Access outcome" options={['All','Entered','Denied']} value={outcome} change={setOutcome}/></FilterControl>
      {!monitoring&&<FilterControl label="Vehicle"><Select label="Vehicle" options={['Any vehicle','With vehicle','Without vehicle']} value={vehicle} change={setVehicle}/></FilterControl>}
    </div>
    <FilterChips filters={activeFilters}/>
    {db.currentUser?.role==='Security Guard'&&<p className="muted">{checkoutReferral}</p>}
    <ResponsiveRecords label="Visitor records" listOnly={db.currentUser?.role==='Security Guard'} records={pagination.rows.map(v=>({id:v.id,title:visitLabel(v),badges:visitStatus(v),metadata:[...('name' in v?[{label:'Visit ID',value:v.id},{label:'Purpose',value:v.purpose}]:[]),{label:'Entry',value:entryInfo(v)},...(v.status==='Exited'?[{label:'Exit',value:exitInfo(v)}]:[]),...('name' in v?[{label:'ID Custody',value:visitorCustodyLabel(v)}]:[])],actions:actions(v,true)}))} empty={emptyVisitorState}>
      <div className="table-scroll"><table className="record-table-compact record-table-headers visitor-logbook-table"><colgroup>{(monitoring?[24,22,22,19,13]:[17,8,13,16,16,11,10,9]).map((width,index)=><col key={index} style={{width:width+'%'}}/>)}</colgroup><thead><tr>{headers.map(h=><SortHeading key={h} label={h} pair={sortColumns[h]} value={sort} change={value=>setFilter('sort',value)}/>)}</tr></thead><tbody>{rows.length?pagination.rows.map(v=><tr key={v.id} data-record-id={v.id}>
        <td><button className="text-button name-button" onClick={()=>setSelected(v)}>{visitLabel(v)}</button>{'name' in v&&<small className="muted block visitor-reference">{v.id}</small>}</td>
        {'name' in v&&<><td>{v.identification}</td><td>{v.purpose}</td></>}<td>{entryInfo(v)}</td><td>{exitInfo(v)}</td>
        <td><div className="visitor-status">{visitStatus(v)}</div></td>{'name' in v&&<td><span className={'visitor-custody'+(visitorCustodyLabel(v)==='Return Pending'?' visitor-custody-pending':visitorCustodyLabel(v)==='Not Recorded'?' muted':'')}>{visitorCustodyLabel(v)}</span></td>}
        <td><div className="visitor-record-actions">{actions(v)}</div></td>
      </tr>):<tr><td colSpan={headers.length}>{emptyVisitorState}</td></tr>}</tbody></table></div>
    </ResponsiveRecords><RecordPagination {...pagination} total={rows.length} change={setFilter}/></Panel>{canRegister&&stage==='register'&&<VisitorRegistration initialGate={gates.length===1?gates[0]:gate==='Gate 1'?visitorGates[0]:gate==='Gate 2'?visitorGates[1]:''} close={()=>setStage(null)} complete={()=>setStage(null)}/>}{selected&&stage&&stage!=='register'&&<Modal title={stage==='checkout'?'Visitor Check-Out':stage==='personnel'?'Assigned Personnel':'Access Details'} subtitle="Visitor Information and Access History" className={stage==='details'?'visitor-details':'visitor-transaction'} close={()=>setSelected(null)}>{dismiss=><>
  {stage==='details'&&<>
    <div className="detail-heading"><div><h3>{selected.name}</h3><p className="muted">Identification Presented: {selected.identification}</p></div><Badge value={selected.status}/></div>
    <h3>Visit Information</h3><dl className="details-grid">{[['Record ID',selected.id],['Profile ID',selected.profileId||'Not Recorded'],['Date',dateLabel(selected.date)],['Time',selected.time],['Gate',selected.gate],['Vehicle',selected.vehicle],['Purpose',selected.purpose],['Sticker / Pass',selected.pass]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <h3>ID Custody</h3><dl className="details-grid"><div><dt>ID Deposited</dt><dd>{selected.idDeposited===undefined?'Not Recorded':selected.idDeposited?'Yes':'No'}</dd></div><div><dt>ID Return</dt><dd>{visitorCustodyLabel(selected)}</dd></div></dl>
    <h3>Security Post &amp; Personnel</h3>
    <div className="callout"><strong>Entry</strong><p>Gate: {selected.gate}</p><p>Entry confirmation: {selected.entryAt?<time dateTime={selected.entryAt}>{transactionTime(selected.entryAt)}</time>:transactionTime()}</p><p>Responsible personnel: {selected.entryAttribution?.name??actorName(selected.entryActorId,selected.entryGuardId)}</p><p>Security post: {selected.entryAttribution?.duty?.post||selected.entryAssignment?.post||visitorGatePosts[selected.gate]||'Security post mapping unavailable'}</p>{scheduledDuty(selected.entryAttribution)??<p>Scheduled shift: {selected.entryAssignment?selected.entryAssignment.start+' to '+selected.entryAssignment.end:'Historical assignment unavailable'}</p>}<button type="button" className="outline" data-personnel-trigger="entry" onClick={()=>{setRosterKind('entry');setStage('personnel')}}>View Assigned Personnel</button></div>
    {selected.status==='Exited'&&<div className="callout"><strong>Exit</strong><p>Exit confirmation: {selected.exitAt?<time data-checkout-time dateTime={selected.exitAt}>{transactionTime(selected.exitAt)}</time>:transactionTime()}</p><p>Exit gate: {selected.exitGate||'Not Recorded'}</p><p>Responsible checkout personnel: {selected.exitAttribution?.name??actorName(selected.exitActorId,selected.exitGuardId)}</p>{selected.exitAttribution?.duty?.post&&<p>Security post: {selected.exitAttribution.duty.post}</p>}{scheduledDuty(selected.exitAttribution)}<button type="button" className="outline" data-personnel-trigger="exit" onClick={()=>{setRosterKind('exit');setStage('personnel')}}>View Assigned Personnel</button></div>}
    <h3>Activity History</h3><div className="callout"><strong>{selected.outcome==='Denied'?'Entry Denied':'Entry Recorded'}</strong><p>{dateLabel(selected.date)} &middot; {selected.time} &middot; {selected.gate}</p><p>Purpose: {selected.purpose} &middot; Outcome: {selected.outcome}</p>{selected.exitAt&&<p>Exit recorded: {transactionTime(selected.exitAt)}</p>}</div>
    <Footer close={dismiss}>{mayCheckOut(selected)&&<button className="primary" onClick={()=>checkout(selected)}>Check Out</button>}</Footer>
  </>}
  {stage==='checkout'&&canTransactCheckout&&<VisitorCheckout visit={selected} close={dismiss} complete={text=>{setMessage(text);setSelected(null)}}/>}
  {stage==='personnel'&&<div className="visitor-dialog-content"><div className="visitor-form-body">
    <h3>{rosterKind==='entry'?'Entry':'Exit'} &mdash; {rosterKind==='entry'?selected.gate:selected.exitGate||'Gate Not Recorded'}</h3>
    <dl className="details-grid">
      <div><dt>Security post</dt><dd>{recordedDuty?.post||snapshot?.post||'Security post mapping unavailable'}</dd></div>
      <div><dt>Assignment date</dt><dd>{assignmentDate?dateLabel(assignmentDate):'Historical assignment unavailable'}</dd></div>
      <div><dt>Responsible transaction personnel</dt><dd>{attribution?.name??actorName(rosterKind==='entry'?selected.entryActorId:selected.exitActorId,responsibleId)}</dd></div>
      {!recordedDuty&&<div><dt>Scheduled shift</dt><dd>{snapshot?snapshot.start+' to '+snapshot.end:'Not Recorded'}</dd></div>}
    </dl>
    {recordedDuty?scheduledDuty(attribution):snapshot?<><p>Total scheduled guards: {snapshot.personIds.length}</p><ul className="visitor-personnel-list">{snapshot.personIds.map(id=><li key={id}><strong>{guardName(id)}</strong><span>{id===responsibleId?(rosterKind==='entry'?'Recorded visitor entry':'Recorded visitor checkout'):'Scheduled'}</span></li>)}</ul>{responsibleId&&!snapshot.personIds.includes(responsibleId)&&<p>The responsible guard is not listed in the captured assignment.</p>}</>:<p className="callout" role="status">Historical assignment information is unavailable. No roster has been inferred from current schedules.</p>}
    <p className="muted">Scheduled assignments do not establish physical presence or verified attendance.</p>
  </div><footer><button type="button" className="outline" onClick={()=>setStage('details')}>Back to Access Details</button></footer></div>}
  </>}</Modal>}
  {monitoring&&selectedRecord&&stage==='details'&&<Modal title="Access Details" subtitle="Read-only visit record" className="visitor-details" close={()=>setSelected(null)}>{dismiss=><>
    <div className="detail-heading"><h3>{selectedRecord.id}</h3>{visitStatus(selectedRecord)}</div>
    <dl className="details-grid"><div><dt>Entry</dt><dd>{entryInfo(selectedRecord)}</dd></div><div><dt>Exit</dt><dd>{exitInfo(selectedRecord)}</dd></div></dl>
    <Footer close={dismiss}/>
  </>}</Modal>}</>
}

export function GuardVisitors(){
  const db=useDemo()
  const navigate=useNavigate()
  const {state}=useLocation()
  const [params]=useSearchParams()
  const [search,setSearch]=useState('')
  const [selectedId,setSelectedId]=useState('')
  const gate=db.currentUser?.gates[0]??''
  const inside=db.visits.filter(canCheckOut)
  const selected=inside.find(visit=>visit.id===selectedId)
  const rows=inside.filter(visit=>visit.name.toLowerCase().includes(search.trim().toLowerCase()))
  if(params.get('action')==='new'){
    if(!canUseGate(db.currentUser,gate))return <Navigate to="/dashboard" replace/>
    const home=()=>state?.guardFrom?navigate(-1):navigate('/dashboard',{replace:true})
    return <VisitorRegistration inline initialGate={gate} close={home} complete={home}/>
  }
  if(!canUseGate(db.currentUser,gate,'visitors.checkOut'))return <Navigate to="/dashboard" replace/>
  return <>
    <p className="muted">{gate} · {inside.length} {inside.length===1?'visitor':'visitors'}</p>
    <search aria-label="Visitors inside"><Field label="Search by visitor name"><input type="search" name="visitorName" placeholder="Search name…" value={search} onChange={event=>setSearch(event.target.value)}/></Field></search>
    {rows.length?<ul className="guard-records">{rows.map(visit=><li key={visit.id} data-record-id={visit.id}>
      <h2>{visit.name}</h2><p>Entered {visit.time}{visitorCustodyLabel(visit)==='Held'?' · ID Held':''}</p>
      <button className="outline guard-full" aria-label={`Check out ${visit.name}`} onClick={()=>setSelectedId(visit.id)}>Check Out</button>
    </li>)}</ul>:<p>{inside.length?'No matching visitors.':'No visitors inside.'}</p>}
    {selected&&<Modal title="Visitor Check-Out" close={()=>setSelectedId('')}>{dismiss=>
      <VisitorCheckout visit={selected} close={dismiss} complete={()=>setSelectedId('')}/>
    }</Modal>}
  </>
}

function VisitorCheckout({visit,close,complete}:{visit:Visit;close:()=>void;complete:(message:string)=>void}){
  const db=useDemo()
  const guard=db.currentUser?.role==='Security Guard'
  const gates=db.currentUser?.gates||[]
  const [gate,setGate]=useState(()=>gates.length===1?gates[0]:''),[departed,setDeparted]=useState(false),[idReturned,setIdReturned]=useState(false),[pending,setPending]=useState('')
  const form=useRef<HTMLFormElement>(null),submitting=useRef(false),handled=useRef('')
  const result=db.visitorResult,errors=pending&&result?.requestId===pending?result.errors:{}
  const busy=!!pending&&result?.requestId!==pending
  useEffect(()=>{
    if(!pending||result?.requestId!==pending||handled.current===pending)return
    handled.current=pending;submitting.current=false
    if(result.ok){complete(result.message!);return}
    requestAnimationFrame(()=>form.current?.querySelector<HTMLElement>('[aria-invalid=true],.visitor-form-error')?.focus())
  },[pending,result,complete])
  return <form ref={form} noValidate onSubmit={event=>{event.preventDefault();if(submitting.current)return;submitting.current=true;setPending(db.checkOutVisitor({visitId:visit.id,gate,departed,idReturned}))}}><div className="visitor-form-body">
    <h3>{visit.name}</h3>{guard?<p className="muted">{gates[0]}</p>:<dl className="details-grid">{[['Visit ID',visit.id],['Entry date and time',dateLabel(visit.date)+' '+visit.time],['Entry gate',visit.gate],['ID Deposited',visit.idDeposited===undefined?'Not Recorded':visit.idDeposited?'Yes':'No']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    {!canCheckOut(visit)&&<p className="error-text" role="alert">This visitor is no longer Inside. Close this dialog and review the record.</p>}
    {!guard&&<><div className="form-grid"><Field label="Exit Gate *"><select name="exitGate" required value={gate} onChange={e=>{setGate(e.target.value);setPending('')}} aria-invalid={!!errors.gate} aria-describedby={errors.gate?'checkout-gate-error':undefined}><option value="">Select exit gate</option>{gates.map(g=><option key={g}>{g}</option>)}</select>{errors.gate&&<small className="error-text" id="checkout-gate-error">{errors.gate}</small>}</Field></div>
    <div className="visitor-account-identity"><strong>Responsible Personnel: {db.currentUser?.name}</strong><Badge value={db.currentUser?.role||'Not signed in'}/><span className="muted">The checkout records the exit time and the signed-in account.</span></div></>}
    <div className="checks"><label><input type="checkbox" name="departed" required checked={departed} onChange={e=>{setDeparted(e.target.checked);setPending('')}} aria-invalid={!!errors.departed} aria-describedby={errors.departed?'checkout-departed-error':undefined}/>I confirm that the visitor has departed. *</label>{errors.departed&&<small id="checkout-departed-error" className="error-text">{errors.departed}</small>}
    {visit.idDeposited===true&&<label><input type="checkbox" name="idReturned" checked={idReturned} onChange={e=>setIdReturned(e.target.checked)}/>ID Returned &mdash; the deposited ID has been handed back.</label>}</div>
    {visit.idDeposited===true&&!idReturned&&<p className="callout amber">Checkout can proceed. ID custody will remain unresolved until an ID return is recorded.</p>}
    {visit.idDeposited===undefined&&<p className="callout">ID deposit information was not recorded for this legacy visit. Checkout will preserve the unknown custody status.</p>}
    {errors.form&&<p className="error-text visitor-form-error" role="alert" tabIndex={-1}>{errors.form}</p>}
    </div><Footer close={close}><button type="submit" className="primary" disabled={busy||!canCheckOut(visit)}>{busy?'Recording...':'Confirm Check-Out'}</button></Footer></form>
}
