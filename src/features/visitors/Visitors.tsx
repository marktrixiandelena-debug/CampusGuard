import { canUseGate, hasPermission, mayViewVisit } from '../auth/auth-data'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { SortHeading, RecordPagination, RecordEmpty } from '../../shared/ui/RecordTableTools'
import { useRecordPage, compareLogbookRecords } from '../../shared/hooks/useRecordPage'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { useSummaryHref } from '../../shared/hooks/useSummaryHref'
import { useEffect, useRef, useState } from 'react'
import VisitorRegistration from './VisitorRegistration'
import { useCampusDate } from '../../shared/hooks/useCampusDate'
import { canCheckOut, campusDateTime, recordedInstant, visitorGates, visitorPeriodMatches, visitorSummary, visitorEntryTimestamp, visitorCustodyLabel } from './visitor-data'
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
  const mayCheckOut=(visit:MonitoredVisit)=>canCheckOut(visit)&&canUseGate(db.currentUser,visit.gate,'visitors.checkOut')
  const gateOptions=['All',...gates.map(gate=>gate.startsWith('Gate 1')?'Gate 1':'Gate 2')]
  const visibleSortOptions=monitoring?sortOptions.filter(option=>!option.startsWith('Visitor')):sortOptions
  const campusToday=useCampusDate()
  const counts=visitorSummary(visits,campusToday)
  const [stage,setStage]=useState<'register'|'details'|'checkout'|'custodyException'|'personnel'|null>(null)
  const [message,setMessage]=useState('')
  const [rosterKind,setRosterKind]=useState<'entry'|'exit'>('entry')
  const previousStage=useRef(stage)
  useEffect(()=>{
    const dialog=document.querySelector<HTMLDialogElement>('dialog.visitor-transaction')
    const viewport=window.visualViewport
    const refresh=()=>{if(dialog&&viewport){dialog.style.setProperty('--visitor-vh',viewport.height+'px');dialog.style.setProperty('--visitor-top',viewport.offsetTop+'px')}}
    refresh();viewport?.addEventListener('resize',refresh);viewport?.addEventListener('scroll',refresh)
    if(previousStage.current==='personnel'&&stage==='details'){
      const trigger=document.querySelector<HTMLElement>('[data-personnel-trigger='+rosterKind+']')
      const details=trigger?.closest('details')
      if(details)details.open=true
      trigger?.focus()
    }
    else if(previousStage.current&&stage&&stage!=='register'){const heading=document.querySelector<HTMLElement>('dialog .dialog-heading h2');heading?.setAttribute('tabindex','-1');heading?.focus()}
    previousStage.current=stage
    return ()=>{viewport?.removeEventListener('resize',refresh);viewport?.removeEventListener('scroll',refresh)}
  },[stage,rosterKind])
  const {filters,setFilter}=useLogbookFilters<typeof tableDefaults>(tableDefaults,monitoring?{}:visitorPresets,{gate:gateOptions,period:['Today','Week','Month','All'],status:['All','Inside','Exited'],outcome:['All','Entered','Denied'],vehicle:monitoring?['Any vehicle']:['Any vehicle','With vehicle','Without vehicle'],sort:visibleSortOptions,pageSize:['10','25','50']},{resetPageOnChange:['search','gate','period','status','outcome','vehicle','sort','pageSize']})
  const {search,gate,period,status,outcome,vehicle}=filters
  const sort=monitoring?filters.sort:'Newest First'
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
  const emptyVisitorState=!monitoring?<div className="empty">No visitor records found.{activeFilters.length>0&&<button className="text-button" onClick={clearFilters}>Clear filters</button>}</div>:!activeFilters.length&&period==='Today'&&visits.length?<div className="empty record-empty"><strong>No visitor records for today.</strong><p>New check-ins appear here. Choose all dates to review earlier records.</p><button className="outline" onClick={()=>setPeriod('All')}>Show all dates</button></div>:<RecordEmpty total={visits.length} active={activeFilters.length>0} noun="visitor records" clear={clearFilters}/>
  const checkout=(visit:MonitoredVisit)=>{setMessage('');setSelectedId(visit.id);setStage('checkout')}
  const guardName=db.visitorPersonnelName
  const actorName=(accountId?:string,personId?:string)=>accountId?db.visitorActorName(accountId):guardName(personId)
  const scheduledDuty=(attribution?:OperationalAttribution)=>attribution?.duty&&<>
    <p>Finalized duty: {attribution.duty.description} &middot; {attribution.duty.start}–{attribution.duty.end}
      {attribution.duty.date!==attribution.duty.endDate?' (ends next day)':''}</p>
    <p>Schedule reference: {attribution.duty.scheduleId}</p>
    {attribution.duty.reassignmentId&&<p>Temporary reassignment: {attribution.duty.reassignmentId}</p>}
  </>
  const entryTime=(visit:MonitoredVisit)=><span className="visitor-date-line"><span>{dateLabel(visit.date)}</span><span className="visitor-clock">{visit.entryAt?campusDateTime(new Date(visit.entryAt)).seconds:visit.time}</span></span>
  const exitTime=(visit:MonitoredVisit,details=false)=>{
    const timestamp=recordedInstant(visit.exitAt)
    if(!Number.isFinite(timestamp))return '—'
    const when=campusDateTime(new Date(timestamp))
    return <time className="visitor-date-line" dateTime={visit.exitAt} data-checkout-time={details||undefined}>
      <span>{dateLabel(when.date)}</span><span className="visitor-clock">{when.seconds}</span>
    </time>
  }
  const entryInfo=(visit:MonitoredVisit)=><><span className="visitor-date-line"><span>{dateLabel(visit.date)}</span><span className="visitor-clock">{visit.entryAt?campusDateTime(new Date(visit.entryAt)).seconds:visit.time}</span></span><small className="muted block">{visit.gate}</small></>
  const exitInfo=(visit:MonitoredVisit)=>{
    if(visit.outcome==='Denied')return <span className="muted">Not applicable</span>
    if(visit.status==='Inside')return <span className="muted">Not checked out</span>
    if(!visit.exitAt&&!visit.exitGate)return <span className="muted">Not Recorded</span>
    const when=visit.exitAt?campusDateTime(new Date(visit.exitAt)):undefined
    return <>{when?<time className="visitor-date-line" dateTime={visit.exitAt}><span>{dateLabel(when.date)}</span><span className="visitor-clock">{when.seconds}</span></time>:<span className="muted">Not Recorded</span>}<small className="muted block">{visit.exitGate||'Not Recorded'}</small></>
  }
  const visitStatus=(visit:MonitoredVisit)=><><Badge value={visit.outcome==='Denied'?'Denied':visit.status}/>{monitoring&&<small className="visitor-outcome">{visit.outcome==='Denied'?'Visit: Not applicable':`Entry: ${visit.outcome}`}</small>}</>
  const snapshot=selected&&(rosterKind==='entry'?selected.entryAssignment:selected.exitAssignment)
  const attribution=selected&&(rosterKind==='entry'?selected.entryAttribution:selected.exitAttribution)
  const recordedDuty=attribution?.duty
  const assignmentDate=(recordedDuty??snapshot)?.date
  const responsibleId=selected&&(rosterKind==='entry'?selected.entryGuardId:selected.exitGuardId)
  const actions=(visit:MonitoredVisit|Visit,mobile=false)=><><button className={mobile?'outline':'text-button'} onClick={()=>setSelected(visit)} aria-label={`View details for ${visitLabel(visit)}`}>{mobile?'View details':'View'}</button>{mayCheckOut(visit)&&<button className={mobile?'outline':'text-button'} onClick={()=>checkout(visit)} aria-label={`Check out ${visitLabel(visit)}`}>Check Out</button>}</>
  const headers=monitoring?['Visit reference','Entry','Exit','Status','Actions']:['Visitor','Purpose','Gate','Entry','Exit','Status','ID Custody','Actions']
  return <><DashboardContext {...entry}/><Heading title="Gate & Visitor Management" subtitle={monitoring?'Monitor entry and exit records across both gates.':'Manage campus entry and exit records.'} action={<div className="page-heading-actions visitor-heading-actions">{canRegister&&<button className="primary" onClick={()=>{setMessage('');setStage('register')}}>+ Register Visitor</button>}{monitoring&&<span className="page-heading-caption">Read-only &middot; Both gates</span>}</div>}/>{message&&<p className="callout amber visitor-custody-notice" role="status">{message}</p>}{monitoring&&<Stats title="Visitor overview" metadata={<>{dateLabel(campusToday)} &middot; Asia/Manila</>} context="Inside includes recorded visits from all dates." rows={[
{label:'Currently Inside',value:counts.inside,note:'Recorded entry/exit status; exits may be missing',href:summaryHref('/visitors',{period:'All',status:'Inside',outcome:'Entered'})},
{label:'Entries Today',value:counts.entries,note:'Admitted visits on the campus date',href:summaryHref('/visitors',{period:'Today',outcome:'Entered'})},
{label:'Denied Today',value:counts.denied,note:'Entry denied on the campus date',emphasis:'attention',href:summaryHref('/visitors',{period:'Today',outcome:'Denied'})}]}/>}<Panel title="Access History" className={`record-filters record-results-panel${monitoring?'':' visitor-head-history'}`} action={monitoring?<FilterResults count={rows.length} total={visits.length} unit="records" active={activeFilters.length>0} clear={clearFilters}/>:<small className="muted" role="status">{rows.length} {rows.length===1?'record':'records'}</small>}>
    <div className="record-toolbar">
      <QuickFilters label="Visitor status" options={['All','Inside','Exited']} value={status} change={setStatus}/>
      <div className="record-toolbar-search"><SearchBox value={search} change={setSearch} placeholder={monitoring?'Search visit reference or gate...':'Search visitors...'}/></div>
      <FilterControl label="Time period"><Select label="Time period" options={['Today','Week','Month','All']} value={period} change={setPeriod}/></FilterControl>
      {monitoring?<><FilterControl label="Sort"><Select label="Sort visitors" value={sort} change={value=>setFilter('sort',value)} options={visibleSortOptions}/></FilterControl>
      <MoreFiltersButton expanded={moreFilters} toggle={()=>setMoreFilters(v=>!v)} active={Number(gate!=='All')+Number(outcome!=='All')+Number(vehicle!=='Any vehicle')} controls="visitor-extra-filters"/></>:
        <select className="visitor-gate-filter" aria-label="Gate" value={gate} onChange={event=>setGate(event.target.value)}>{gateOptions.map(option=><option key={option} value={option}>{option==='All'?'All Gates':option}</option>)}</select>}
    </div>
    {monitoring&&<div className="filter-row record-filter-row record-extra-filters" id="visitor-extra-filters" hidden={!moreFilters}>
      <FilterControl label="Gate"><Select label="Gate" options={gateOptions} value={gate} change={setGate}/></FilterControl>
      <FilterControl label="Outcome"><Select label="Access outcome" options={['All','Entered','Denied']} value={outcome} change={setOutcome}/></FilterControl>
    </div>}
    {monitoring?<FilterChips filters={activeFilters}/>:((outcome!=='All'||vehicle!=='Any vehicle')&&
      <button type="button" className="record-filter-clear visitor-clear-summary" onClick={clearFilters}>Clear filters</button>)}
    <ResponsiveRecords label="Visitor records" records={pagination.rows.map(v=>({id:v.id,title:visitLabel(v),badges:visitStatus(v),metadata:[...('name' in v?[{label:'Purpose',value:v.purpose},{label:'Gate',value:v.gate}]:[]),{label:'Entry',value:monitoring?entryInfo(v):entryTime(v)},...(v.status==='Exited'?[{label:'Exit',value:monitoring?exitInfo(v):exitTime(v)}]:[]),...('name' in v?[{label:'ID Custody',value:visitorCustodyLabel(v)==='Held'?'Held':'\u2014'}]:[])],actions:actions(v,true)}))} empty={emptyVisitorState}>
      <div className="table-scroll"><table className="record-table-compact record-table-headers visitor-logbook-table"><colgroup>{(monitoring?[24,22,22,19,13]:[16,14,10,14,14,8,8,16]).map((width,index)=><col key={index} style={{width:width+'%'}}/>)}</colgroup><thead><tr>{headers.map(h=><SortHeading key={h} label={h} pair={monitoring?sortColumns[h]:undefined} value={sort} change={value=>setFilter('sort',value)}/>)}</tr></thead><tbody>{rows.length?pagination.rows.map(v=><tr key={v.id} data-record-id={v.id}>
        <td>{monitoring?<button className="text-button name-button" onClick={()=>setSelected(v)}>{visitLabel(v)}</button>:visitLabel(v)}</td>
        {'name' in v&&<><td><span className="visitor-table-purpose">{v.purpose}</span></td><td>{v.gate}</td></>}<td>{monitoring?entryInfo(v):entryTime(v)}</td><td>{monitoring?exitInfo(v):exitTime(v)}</td>
        <td><div className="visitor-status">{visitStatus(v)}</div></td>{'name' in v&&<td>{visitorCustodyLabel(v)==='Held'?'Held':'\u2014'}</td>}
        <td><div className="visitor-record-actions">{actions(v)}</div></td>
      </tr>):<tr><td colSpan={headers.length}>{emptyVisitorState}</td></tr>}</tbody></table></div>
    </ResponsiveRecords>{(monitoring||pagination.pages>1)&&<RecordPagination {...pagination} total={rows.length} change={setFilter}/>}</Panel>{canRegister&&stage==='register'&&<VisitorRegistration initialGate={gates.length===1?gates[0]:''} close={()=>setStage(null)} complete={()=>setStage(null)}/>}{selected&&stage&&stage!=='register'&&<Modal title={stage==='checkout'?'Check Out Visitor':stage==='custodyException'?'Check Out With ID Pending':stage==='personnel'?'Assigned Personnel':'Access Details'} className={stage==='details'?'visitor-details':stage==='personnel'?'visitor-transaction':'visitor-transaction visitor-head-checkout'} close={()=>setSelected(null)}>{dismiss=><>
  {stage==='details'&&<>
    <div className="detail-heading"><h3>{selected.name}</h3>{visitStatus(selected)}</div>
    <dl className="details-grid">
      <div><dt>Purpose</dt><dd>{selected.purpose}</dd></div>
      <div><dt>ID custody</dt><dd>{visitorCustodyLabel(selected)}</dd></div>
      <div><dt>Entry gate</dt><dd>{selected.gate}</dd></div>
      <div><dt>Entry time</dt><dd>{entryTime(selected)}</dd></div>
      {selected.status==='Exited'&&selected.outcome!=='Denied'&&<>
        <div><dt>Exit gate</dt><dd>{selected.exitGate||'Not recorded'}</dd></div>
        <div><dt>Exit time</dt><dd>{exitTime(selected,true)}</dd></div>
      </>}
      <div><dt>Responsible personnel</dt><dd>{selected.entryAttribution?.name??actorName(selected.entryActorId,selected.entryGuardId)}</dd></div>
      {selected.status==='Exited'&&selected.outcome!=='Denied'&&<div><dt>Responsible checkout personnel</dt><dd>{selected.exitAttribution?.name??actorName(selected.exitActorId,selected.exitGuardId)}</dd></div>}
    </dl>
    <details className="visitor-secondary">
      <summary>Additional visit information</summary>
      <dl className="details-grid">{[['Visit reference',selected.id],['Profile reference',selected.profileId||'Not recorded'],['Identification',selected.identification],['Vehicle',selected.vehicle],['Sticker / Pass',selected.pass]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className="page-heading-actions">
        <button type="button" className="outline" data-personnel-trigger="entry" onClick={()=>{setRosterKind('entry');setStage('personnel')}}>View Entry Personnel</button>
        {selected.status==='Exited'&&selected.outcome!=='Denied'&&<button type="button" className="outline" data-personnel-trigger="exit" onClick={()=>{setRosterKind('exit');setStage('personnel')}}>View Exit Personnel</button>}
      </div>
    </details>
    {mayCheckOut(selected)&&visitorCustodyLabel(selected)==='Held'&&
      <button type="button" className="text-button" onClick={()=>setStage('custodyException')}>Check out without returning ID</button>}
    <Footer close={dismiss}>{mayCheckOut(selected)&&<button className="primary" onClick={()=>checkout(selected)}>Check Out</button>}</Footer>
  </>}
  {(stage==='checkout'||stage==='custodyException')&&<VisitorCheckout visit={selected} close={dismiss} custodyException={stage==='custodyException'} complete={text=>{if(stage==='custodyException')setMessage(text);setSelected(null)}}/>}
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

function VisitorCheckout({visit,close,complete,custodyException=false}:{visit:Visit;close:()=>void;complete:(message:string)=>void;custodyException?:boolean}){
  const db=useDemo()
  const guard=db.currentUser?.role==='Security Guard'
  const gate=visit.gate
  const [departed,setDeparted]=useState(false),[idReturned,setIdReturned]=useState(false),[pending,setPending]=useState('')
  const form=useRef<HTMLFormElement>(null),submitting=useRef(false),handled=useRef('')
  const result=db.visitorResult,errors=pending&&result?.requestId===pending?result.errors:{}
  const busy=!!pending&&result?.requestId!==pending
  useEffect(()=>{
    if(!pending||result?.requestId!==pending||handled.current===pending)return
    handled.current=pending;submitting.current=false
    if(result.ok){complete(result.message!);return}
    requestAnimationFrame(()=>form.current?.querySelector<HTMLElement>('[aria-invalid=true],.visitor-form-error')?.focus())
  },[pending,result,complete])
  const eligible=canCheckOut(visit)&&canUseGate(db.currentUser,gate,'visitors.checkOut')
  const held=visitorCustodyLabel(visit)==='Held'
  const error=errors.form||errors.gate
  return <form ref={form} noValidate onSubmit={event=>{event.preventDefault();if(submitting.current||!eligible)return;submitting.current=true;setPending(db.checkOutVisitor({visitId:visit.id,gate,departed:!guard||departed,idReturned:guard?idReturned:held&&!custodyException}))}}><div className="visitor-form-body">
    <h3>{visit.name}</h3>
    {guard?<p className="muted">{gate}</p>:<dl className="details-grid">
      <div><dt>Purpose</dt><dd>{visit.purpose}</dd></div>
      <div><dt>Entry time</dt><dd>{dateLabel(visit.date)} {visit.time}</dd></div>
      <div><dt>Entry gate</dt><dd>{gate}</dd></div>
      <div><dt>Exit gate</dt><dd>{gate}</dd></div>
      <div><dt>ID custody</dt><dd>{visitorCustodyLabel(visit)}</dd></div>
    </dl>}
    {!eligible&&<p className="error-text" role="alert">This visit is no longer eligible for checkout.</p>}
    {guard?<><div className="checks"><label><input type="checkbox" name="departed" required checked={departed} onChange={e=>{setDeparted(e.target.checked);setPending('')}} aria-invalid={!!errors.departed} aria-describedby={errors.departed?'checkout-departed-error':undefined}/>I confirm that the visitor has departed. *</label>{errors.departed&&<small id="checkout-departed-error" className="error-text">{errors.departed}</small>}
    {visit.idDeposited===true&&<label><input type="checkbox" name="idReturned" checked={idReturned} onChange={e=>setIdReturned(e.target.checked)}/>ID Returned &mdash; the deposited ID has been handed back.</label>}</div>
    {visit.idDeposited===true&&!idReturned&&<p className="callout amber">Checkout can proceed. ID custody will remain unresolved until an ID return is recorded.</p>}
    {visit.idDeposited===undefined&&<p className="callout">ID deposit information was not recorded for this legacy visit. Checkout will preserve the unknown custody status.</p>}
    </>:<p className={custodyException?'callout amber':'muted'}>
      {custodyException?'Verify departure. The deposited ID will remain marked Return Pending.':held?'Return the deposited ID and verify departure before confirming.':'Verify departure before confirming.'}
    </p>}
    {error&&<p className="error-text visitor-form-error" role="alert" tabIndex={-1}>{error}</p>}
    </div><Footer close={close}><button type="submit" className="primary" disabled={busy||!eligible}>{busy?'Recording...':custodyException?'Confirm With ID Pending':'Confirm Check-Out'}</button></Footer></form>
}
