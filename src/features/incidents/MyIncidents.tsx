import { useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { Paperclip } from 'lucide-react'
import { useDemo } from '../../app/store'
import { dateLabel } from '../../data/data'
import { useDashboardEntry } from '../../shared/hooks/useLogbookFilters'
import { usePhotoAttachment } from '../../shared/hooks/usePhotoAttachment'
import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { Badge, Field, Footer, Heading, Modal, Panel } from '../../shared/ui/ui'
import { hasPermission } from '../auth/auth-data'
import { DashboardContext } from '../dashboard/DashboardContext'
import { campusDateTime } from '../visitors/visitor-data'
import { InitialIncidentForm } from './InitialIncidentForm'
import { incidentOccurrenceLabel, incidentTypeLabel } from './incident-data'
import { IncidentTimeline } from './IncidentCasePanel'

const reportEntry={guardFrom:true,fromMyIncidents:true}

function submissionTime(at:string){
  const {date,seconds}=campusDateTime(new Date(at))
  return <time dateTime={at}>{dateLabel(date)} · {seconds} (Asia/Manila)</time>
}

export default function MyIncidents(){
  const {currentUser}=useDemo()
  const {search,state}=useLocation()
  const navigate=useNavigate()
  const [submitted,setSubmitted]=useState(false)
  if(currentUser?.role==='Security Guard'&&new URLSearchParams(search).get('action')==='new'){
    if(!hasPermission(currentUser,'incidents.initial.create'))return <Navigate to="/my-incidents" replace/>
    return <InitialIncidentForm inline close={()=>{
      if(state?.fromMyIncidents){
        setSubmitted(true)
        navigate(-1)
      }else navigate('/my-incidents',{replace:true,state:{...state,incidentSubmitted:true}})
    }}/>
  }
  return <IncidentSubmissions submitted={submitted}/>
}

function IncidentSubmissions({submitted}:{submitted:boolean}){
  const {currentUser,myIncidentReports}=useDemo()
  const {state}=useLocation()
  const guard=currentUser?.role==='Security Guard'
  const canReport=hasPermission(currentUser,'incidents.initial.create')
  const [recording,setRecording]=useState(false)
  const [selectedId,setSelectedId]=useState('')
  const [saved,setSaved]=useState(false)
  const selected=myIncidentReports.find(report=>report.id===selectedId)

  function openForm(){
    setSaved(false)
    setSelectedId('')
    setRecording(true)
  }
  function viewReport(id:string){
    setRecording(false)
    setSelectedId(id)
  }
  const closeForm=()=>setRecording(false)
  const entry=useDashboardEntry(myIncidentReports,report=>viewReport(report.id),canReport?openForm:undefined,()=>{
    closeForm()
    setSelectedId('')
  })

  return <>
    {guard?(entry.missingRecord&&!selected&&<p className="route-notice" role="status">This incident is unavailable.</p>):<DashboardContext {...entry}/>}
    {(saved||submitted||state?.incidentSubmitted)&&<p className="callout green" role="status">Incident report submitted.</p>}
    {guard?(myIncidentReports.length?<>
      {canReport&&<Link className="primary guard-report-action" to="/my-incidents?action=new" state={reportEntry}>Report Incident</Link>}
      <ul className="guard-records guard-reports" aria-label="Submitted incidents">
        {[...myIncidentReports].sort((a,b)=>b.submittedAt.localeCompare(a.submittedAt)).map(report=><li key={report.id} data-record-id={report.id}>
          <button type="button" onClick={()=>viewReport(report.id)}>
            <strong className="guard-report-description">{report.facts.description}</strong>
            <Badge value={report.status}/>
            <span className="guard-report-location">{report.facts.location}</span>
            <span className="guard-report-meta">{submissionTime(report.submittedAt)}
              {(report.facts.photo||report.supplements.some(entry=>'photo' in entry&&entry.photo))&&
                <span role="img" aria-label="Evidence attached"><Paperclip size={15} aria-hidden="true"/></span>}
            </span>
          </button>
        </li>)}
      </ul>
    </>:<section className="guard-incident-empty">
      <h2>No incidents reported yet.</h2>
      <p>Your submitted incidents will appear here.</p>
      {canReport&&<Link className="primary guard-report-action" to="/my-incidents?action=new" state={reportEntry}>Report Your First Incident</Link>}
    </section>):<>
    <Heading title="My Reports" subtitle="Record an initial incident and review your submissions."
      action={canReport&&<button className="primary" onClick={openForm}>Report Incident</button>}/>
    <Panel title="My Incident Reports">
      {myIncidentReports.length?<ul className="guard-duty-list">{myIncidentReports.map(report=><li key={report.id}>
        <div><h3>{incidentTypeLabel(report.facts.type)}</h3><p>{report.id} · {submissionTime(report.submittedAt)}</p></div>
        <Badge value={report.status}/>
        <button className="outline" aria-label={`View my report ${report.id}`} onClick={()=>viewReport(report.id)}>View report</button>
      </li>)}</ul>:<p className="empty">You have no incident submissions yet.</p>}
    </Panel>
    {canReport&&recording&&<InitialIncidentForm close={closeForm} complete={()=>setSaved(true)}/>}
    </>}
    {selected&&<Modal title="My Incident Report" instant={guard} close={()=>setSelectedId('')}>{dismiss=><>
      <dl className="details-grid">
        <div><dt>Incident reference</dt><dd>{selected.id}</dd></div>
        <div><dt>Submitted</dt><dd>{submissionTime(selected.submittedAt)}</dd></div>
        <div><dt>Current operational status</dt><dd><Badge value={selected.status}/></dd></div>
        <div><dt>Reported by</dt><dd>{selected.reporterName}</dd></div>
        {selected.duty&&<><div><dt>Scheduled duty at submission</dt><dd>{selected.duty.description}</dd></div>
          <div><dt>Schedule reference</dt><dd>{selected.duty.scheduleId}</dd></div>
          {selected.duty.reassignmentId&&<div><dt>Temporary reassignment</dt><dd>{selected.duty.reassignmentId}</dd></div>}</>}
      </dl>
      <h3>Original submission</h3>
      <dl className="details-grid">
        {[['Incident type',selected.facts.type],['Occurrence (Asia/Manila)',incidentOccurrenceLabel(selected.facts)],
          ['Location',selected.facts.location],['People involved',selected.facts.people],['Description',selected.facts.description],
          ['Initial observations',selected.facts.observations],['Initial actions',selected.facts.actions],['Evidence notes',selected.facts.evidence]]
          .filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{value}</dd></div>)}
      </dl>
      {selected.facts.photo&&<section><h3>Evidence photo</h3><img className="upload-preview" src={selected.facts.photo} alt="Submitted incident evidence"/></section>}
      {currentUser?.role==='Security Guard'&&<><h3>Supplementary information</h3>
      <IncidentTimeline entries={selected.supplements}/>
      <SupplementForm key={selected.id} incidentId={selected.id}/></>}
      <Footer close={dismiss}/>
    </>}</Modal>}
  </>
}

function SupplementForm({incidentId}:{incidentId:string}){
  const {changeIncidentCase,isCurrentSession}=useDemo()
  const attachment=usePhotoAttachment(isCurrentSession)
  const [editing,setEditing]=useState(false)
  const [error,setError]=useState('')
  const locked=useRef(false)
  const stop=()=>{
    attachment.resetPhoto()
    setError('')
    setEditing(false)
  }
  if(!editing)return <button className="outline" type="button" onClick={()=>{locked.current=false;setEditing(true)}}>Add Supplement</button>
  return <form onSubmit={event=>{
    event.preventDefault()
    if(locked.current||attachment.loading)return
    const text=String(new FormData(event.currentTarget).get('supplement')??'')
    const failure=changeIncidentCase({kind:'supplement',incidentId,text,photo:attachment.photo})
    if(failure)setError(failure)
    else{locked.current=true;stop()}
  }}>
    <Field label="Additional information"><textarea name="supplement" required/></Field>
    <PhotoAttachment label="Supplementary evidence photo" photo={attachment.photo} loading={attachment.loading} error={attachment.error}
      isCurrentSession={isCurrentSession} onSelect={attachment.selectPhoto} onRemove={()=>attachment.resetPhoto()}/>
    {error&&<p className="error-text" role="alert">{error}</p>}
    <div className="page-heading-actions">
      <button className="outline" type="button" onClick={stop}>Cancel Supplement</button>
      <button className="primary" type="submit" disabled={attachment.loading}>Save Supplement</button>
    </div>
  </form>
}
