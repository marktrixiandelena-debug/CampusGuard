import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { SortHeading, RecordPagination, RecordEmpty } from '../../shared/ui/RecordTableTools'
import { useRecordPage, compareLogbookRecords } from '../../shared/hooks/useRecordPage'
import { useSearchParams } from 'react-router'
import { Paperclip } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useDemo } from '../../app/store'
import { hasPermission } from '../auth/auth-data'
import type { Incident } from '../../data/data'
import { FilterControl, FilterResults, FilterChips, QuickFilters } from '../../shared/ui/RecordFilters'
import type { ActiveFilter } from '../../shared/ui/RecordFilters'
import { Badge, Field, Footer, Heading, Modal, Panel, SearchBox } from '../../shared/ui/ui'
import { DashboardContext } from '../dashboard/DashboardContext'
import { useDashboardEntry, useLogbookFilters } from '../../shared/hooks/useLogbookFilters'
import { incidentFilterDefaults, incidentPresets, matchesIncidentStatus } from '../dashboard/dashboard-data'
import { incidentTypes as types, readIncidentFacts, situationStatuses, incidentTypeLabel, incidentSubmissionClock } from './incident-data'
import { InitialIncidentForm } from './InitialIncidentForm'
import { IncidentFields } from './IncidentFields'
import IncidentCasePanel from './IncidentCasePanel'
import { dateLabel } from '../../data/data'
import { isReportDate } from '../reporting/reporting'
import { currentReportStatus } from './incident-workflow'
import './incident-records.css'

const tableDefaults={...incidentFilterDefaults,date:'',page:'1',pageSize:'10'}
const sortColumns:Record<string,[string,string]>={
  Location:['Location A-Z','Location Z-A'],
  'Reported At':['Newest First','Oldest First'],
  'Recorded By':['Recorded By A-Z','Recorded By Z-A'],
}
const statusTabs=['All',...situationStatuses]
const reportStatuses=['All Report Statuses','Not prepared','Draft','Submitted','Returned for Revision','Finalized','Under Review','Forwarded']
function formSnapshot(form:HTMLFormElement){return JSON.stringify(Array.from(new FormData(form)))}

export default function Incidents(){
  const [params,setParams]=useSearchParams()
  const {incidents,incidentCases,saveIncident,people,currentUser}=useDemo()
  const reportStatus=(incident:Incident)=>currentReportStatus(incident,incidentCases[incident.id])
  const canRecord=hasPermission(currentUser,'incidents.initial.create')
  const canReview=hasPermission(currentUser,'incidents.review')
  const {filters,setFilter}=useLogbookFilters<typeof tableDefaults>(tableDefaults,incidentPresets,{status:statusTabs,type:['All Types','Uncategorized',...types],report:reportStatuses,sort:Object.values(sortColumns).flat(),pageSize:['10','25','50']},{resetPageOnChange:['search','status','type','report','date','sort','pageSize']})
  const {search,status,type,report,sort}=filters
  const date=isReportDate(filters.date)?filters.date:''
  const setSearch=(value:string)=>setFilter('search',value),setStatus=(value:string)=>setFilter('status',value),setType=(value:string)=>setFilter('type',value),setReport=(value:string)=>setFilter('report',value)
  const [mode,setMode]=useState<'record'|'view'|'update'|null>(null),[selectedId,setSelectedId]=useState<string>(),[error,setError]=useState('')
  const selected=incidents.find(incident=>incident.id===selectedId)
  const [recorded,setRecorded]=useState(false)
  const formRef=useRef<HTMLFormElement|null>(null)
  const initialDraft=useRef('')
  const submitted=useRef(false)
  const lastFormFocus=useRef<HTMLElement|null>(null)
  const keepEditingButton=useRef<HTMLButtonElement>(null)
  const discardConfirmed=useRef(false)
  const [pendingDismiss,setPendingDismiss]=useState<{dismiss:()=>void;dialog:HTMLDialogElement;focus:HTMLElement|null;scrollTop:number}|null>(null)
  const attachForm=useCallback((form:HTMLFormElement|null)=>{
    formRef.current=form
    if(form){
      initialDraft.current=formSnapshot(form)
      submitted.current=false
      lastFormFocus.current=null
      form.querySelector('select')?.focus()
    }
  },[])
  const openRecord=()=>{
    setRecorded(false)
    setSelectedId(undefined)
    setError('')
    setMode('record')
  }
  const close=()=>{setMode(null);setError('')}
  const viewIncident=(record:Incident)=>{setSelectedId(record.id);setMode('view');setError('')}
  const entry=useDashboardEntry(incidents,viewIncident,canRecord?openRecord:undefined,close)
  function requestDismiss(dismiss:()=>void){
    const form=formRef.current,dialog=form?.closest('dialog')
    if(pendingDismiss||submitted.current)return
    if(!form||!dialog||formSnapshot(form)===initialDraft.current){dismiss();return}
    const active=document.activeElement
    const focus=active instanceof HTMLElement&&dialog.contains(active)?active:lastFormFocus.current
    discardConfirmed.current=false
    setPendingDismiss({dismiss,dialog,focus,scrollTop:dialog.scrollTop})
  }
  useLayoutEffect(()=>{if(pendingDismiss)keepEditingButton.current?.focus()},[pendingDismiss])
  function closeConfirmation(){
    if(!pendingDismiss)return
    const {dismiss,dialog,focus,scrollTop}=pendingDismiss
    setPendingDismiss(null)
    if(discardConfirmed.current){dismiss();return}
    requestAnimationFrame(()=>{
      if(!dialog.open||!dialog.isConnected)return
      focus?.focus({preventScroll:true})
      dialog.scrollTop=scrollTop
    })
  }
  const query=search.trim().toLowerCase()
  const matching=incidents.map(incident=>({
    ...incident,
    submission:incidentSubmissionClock(incident),
    recordedBy:incident.initialSubmission?.reporterName||incident.reporter,
  })).filter(i=>(!date||i.submission?.date===date)
    &&(type==='All Types'||incidentTypeLabel(i.type)===type)
    &&(report==='All Report Statuses'||reportStatus(i)===report)
    &&`${i.id} ${incidentTypeLabel(i.type)} ${i.location} ${i.people} ${i.description} ${i.recordedBy} ${i.reporter}`.toLowerCase().includes(query))
  const counts=statusTabs.map(tab=>matching.filter(i=>matchesIncidentStatus(i,tab)).length)
  const rows=matching.filter(i=>matchesIncidentStatus(i,status)).sort((a,b)=>{
    if(sort.startsWith('Location'))return compareLogbookRecords(a,b,sort,i=>i.location)
    if(sort.startsWith('Recorded By'))return compareLogbookRecords(a,b,sort,i=>i.recordedBy)
    if(a.submission&&b.submission)return (a.submission.at-b.submission.at)*(sort==='Newest First'?-1:1)||a.id.localeCompare(b.id)
    return Number(!!b.submission)-Number(!!a.submission)||b.id.localeCompare(a.id,undefined,{numeric:true})
  })
  const readonly=mode==='view'
  const pagination=useRecordPage(rows,filters.page,filters.pageSize,setFilter)
  const activeFilters:ActiveFilter[]=[
    ...(type!=='All Types'?[{key:'type',label:`Type: ${type}`,remove:()=>setType('All Types')}]:[]),
    ...(report!=='All Report Statuses'?[{key:'report',label:`Report status: ${report}`,remove:()=>setReport('All Report Statuses')}]:[]),
  ]
  function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(submitted.current||pendingDismiss||mode!=='update'||!canReview)return
    const fields=new FormData(e.currentTarget)
    const value=(name:string)=>String(fields.get(name)||'').trim()
    const facts=readIncidentFacts(fields)
    if(!facts.location||!facts.description){setError('Complete the location and description.');return}
    const record={
      ...facts,personnel:value('personnel'),reporter:value('reporter'),
    }
    if(!selected||!saveIncident(record,selected.id)){
      setError('The incident could not be saved. Check the incident details and try again.');return
    }
    submitted.current=true
    close()
  }
  const filtered=!!(query||date||status!=='All'||activeFilters.length)
  function clearFilters(){
    const next=new URLSearchParams(params)
    for(const key of ['search','status','type','report','date','view','page'])next.delete(key)
    setParams(next,{replace:true})
  }
  const empty=incidents.length===0&&canRecord
    ? <div className="empty record-empty"><strong>No incidents recorded yet.</strong><p><button className="primary" onClick={openRecord}>Report Your First Incident</button></p></div>
    : <RecordEmpty total={incidents.length} active={filtered} noun="incidents" clear={clearFilters}/>
  const viewButton=(incident:Incident)=><button className="outline" type="button" onClick={()=>viewIncident(incident)} aria-label={`View incident ${incident.id}`}>View</button>
  const hasEvidence=(incident:Incident)=>!!(incident.photo||incident.initialSubmission?.facts.photo||incident.evidence?.trim()
    ||incidentCases[incident.id]?.entries.some(entry=>entry.kind==='Guard supplement'&&entry.photo))
  const attachment=<span className="incident-attachment" role="img" aria-label="Evidence available" title="Evidence available"><Paperclip size={14} aria-hidden="true"/></span>
  const reportedAt=(submission:ReturnType<typeof incidentSubmissionClock>)=>submission
    ? <time dateTime={new Date(submission.at).toISOString()}>{dateLabel(submission.date)} · {submission.seconds} (Manila)</time>
    : 'Unknown'
  return <><DashboardContext {...entry}/>
  <Heading title="Incidents" subtitle="Review reported campus incidents and formal report records." action={canRecord&&<button className="primary" onClick={openRecord}>Report Incident</button>}/>
  <Panel title="Incident Records" className="record-filters record-results-panel incident-records"
    action={filtered&&<FilterResults count={rows.length} total={incidents.length} unit="records" active clear={clearFilters}/>}>
    <div className="record-toolbar">
      <QuickFilters label="Incident status" options={statusTabs} counts={counts} value={status} change={setStatus}/>
      <div className="record-toolbar-search"><SearchBox value={search} change={setSearch} placeholder="Search incidents..."/></div>
      <FilterControl label="Reported date"><input type="date" aria-label="Reported date (Manila)" value={date} onChange={event=>setFilter('date',event.target.value)}/></FilterControl>
    </div>
    <FilterChips filters={activeFilters}/>
    <ResponsiveRecords label="Incident records" records={pagination.rows.map(i=>({
      id:i.id,title:i.description,badges:<><Badge value={i.status}/>{hasEvidence(i)&&attachment}</>,
      metadata:[{label:'Location',value:i.location},{label:'Reported At',value:reportedAt(i.submission)},{label:'Recorded By',value:i.recordedBy}],
      actions:viewButton(i),
    }))} empty={empty}>
      <div className="table-scroll"><table className="record-table-compact record-table-headers" aria-label="Incident records">
        <thead><tr>{['Description','Location','Reported At','Recorded By','Status','Actions'].map(h=><SortHeading key={h} label={h} pair={sortColumns[h]} value={sort} change={value=>setFilter('sort',value)}/>)}</tr></thead>
        <tbody>{pagination.rows.length?pagination.rows.map(i=><tr key={i.id} data-record-id={i.id}>
          <td><div className="incident-description"><span>{i.description}</span>{hasEvidence(i)&&attachment}</div></td>
          <td>{i.location}</td><td>{reportedAt(i.submission)}</td><td>{i.recordedBy}</td>
          <td><Badge value={i.status}/></td><td>{viewButton(i)}</td>
        </tr>):<tr><td colSpan={6}>{empty}</td></tr>}</tbody>
      </table></div>
    </ResponsiveRecords>
    {pagination.pages>1&&<RecordPagination {...pagination} total={rows.length} change={setFilter}/>}
  </Panel>
  {recorded&&<p className="callout green" role="status">Incident report submitted.</p>}
  {mode==='record'&&canRecord&&<InitialIncidentForm close={close} complete={()=>setRecorded(true)}/>}
  {(readonly||mode==='update')&&selected&&<Modal
    key={selected.id}
    title={readonly?selected.id:'Update Incident'}
    badge={readonly?<span role="status"><Badge value={selected.status}/></span>:undefined}
    className={readonly?'incident-details-modal':''}
    close={close}
    onDismissRequest={readonly?undefined:requestDismiss}
  >{dismiss=>readonly?
    <IncidentCasePanel incident={selected} close={dismiss}/>
  :<form ref={attachForm} onFocus={event=>{lastFormFocus.current=event.target}} onSubmit={save}>
      <IncidentFields facts={selected}
        attribution={<div className="form-grid">
          <Field label="Responding Security Personnel"><select name="personnel" defaultValue={selected.personnel}>
            <option value="">Unassigned</option>
            {people.filter(person=>person.status==='Active'||person.id===selected.personnel).map(person=><option key={person.id} value={person.id}>{person.name} ({person.uncId})</option>)}
          </select></Field>
          <Field label="Reported By"><input name="reporter" defaultValue={selected.reporter}/></Field>
        </div>}/>
      {selected.photo&&<section><h3>Evidence photo</h3><img className="upload-preview" src={selected.photo} alt="Incident evidence"/></section>}
      {error&&<p className="error-text" role="alert">{error}</p>}
      <Footer close={dismiss}><button className="danger" type="submit">Save</button></Footer>
    </form>}</Modal>}
  {pendingDismiss&&<Modal title="Discard incident changes?" subtitle="Your unsaved changes will be lost." close={closeConfirmation}>{dismiss=>
    <footer>
      <button ref={keepEditingButton} className="outline" type="button" onClick={dismiss}>Keep editing</button>
      <button className="danger" type="button" onClick={()=>{discardConfirmed.current=true;dismiss()}}>Discard changes</button>
    </footer>
  }</Modal>}
  </>
}
