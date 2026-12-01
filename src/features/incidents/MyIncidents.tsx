import { useRef, useState } from 'react'
import { useDemo } from '../../app/store'
import { dateLabel } from '../../data/data'
import { useDashboardEntry } from '../../shared/hooks/useLogbookFilters'
import { usePhotoAttachment } from '../../shared/hooks/usePhotoAttachment'
import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { Badge, Footer, Heading, Modal, Panel } from '../../shared/ui/ui'
import { hasPermission } from '../auth/auth-data'
import { DashboardContext } from '../dashboard/DashboardContext'
import { campusDateTime } from '../visitors/visitor-data'
import { IncidentFields } from './IncidentFields'
import { readIncidentFacts } from './incident-data'

function submissionTime(at:string){
  const {date,seconds}=campusDateTime(new Date(at))
  return <time dateTime={at}>{dateLabel(date)} · {seconds} (Asia/Manila)</time>
}

export default function MyIncidents(){
  const {currentUser,myIncidentReports,submitInitialIncident,isCurrentSession}=useDemo()
  const canReport=hasPermission(currentUser,'incidents.initial.create')
  const [occurrence,setOccurrence]=useState('')
  const [selectedId,setSelectedId]=useState('')
  const [saved,setSaved]=useState(false)
  const [error,setError]=useState('')
  const submitted=useRef(false)
  const attachment=usePhotoAttachment(isCurrentSession)
  const selected=myIncidentReports.find(report=>report.id===selectedId)

  function openForm(){
    const {date,time}=campusDateTime()
    submitted.current=false
    setSaved(false)
    setError('')
    attachment.resetPhoto()
    setSelectedId('')
    setOccurrence(date+'T'+time)
  }
  function viewReport(id:string){
    setOccurrence('')
    setSelectedId(id)
  }
  function closeForm(){
    attachment.resetPhoto()
    setOccurrence('')
  }
  const entry=useDashboardEntry(myIncidentReports,report=>viewReport(report.id),canReport?openForm:undefined,()=>{
    closeForm()
    setSelectedId('')
  })

  return <>
    <DashboardContext {...entry}/>
    <Heading title="My Reports" subtitle="Record an initial incident and review your submissions."
      action={canReport&&<button className="primary" onClick={openForm}>Report Incident</button>}/>
    {saved&&<p className="callout green" role="status">Incident recorded.</p>}
    <Panel title="My Incident Reports">
      {myIncidentReports.length?<ul className="guard-duty-list">{myIncidentReports.map(report=><li key={report.id}>
        <div><h3>{report.facts.type}</h3><p>{report.id} · {submissionTime(report.submittedAt)}</p></div>
        <Badge value={report.status}/>
        <button className="outline" aria-label={`View my report ${report.id}`} onClick={()=>viewReport(report.id)}>View report</button>
      </li>)}</ul>:<p className="empty">You have no incident submissions yet.</p>}
    </Panel>
    {canReport&&occurrence&&<Modal title="Report Incident" close={closeForm}>{dismiss=>
      <form onSubmit={event=>{
        event.preventDefault()
        if(submitted.current||attachment.loading)return
        const facts=readIncidentFacts(new FormData(event.currentTarget))
        if(!submitInitialIncident({...facts,photo:attachment.photo})){
          setError('The incident could not be saved. Check the incident details and try again.')
          return
        }
        submitted.current=true
        setSaved(true)
        dismiss()
      }}>
        <p className="muted">Reported by {currentUser?.name}</p>
        <IncidentFields occurrence={occurrence} optionalEvidence={
          <PhotoAttachment label="Evidence photo" photo={attachment.photo} loading={attachment.loading} error={attachment.error} isCurrentSession={isCurrentSession}
            onSelect={attachment.selectPhoto} onRemove={()=>attachment.resetPhoto()}/>
        }/>
        {error&&<p className="error-text" role="alert">{error}</p>}
        <Footer close={dismiss}><button className="primary" type="submit" disabled={attachment.loading}>Save Incident</button></Footer>
      </form>
    }</Modal>}
    {selected&&<Modal title="My Incident Report" close={()=>setSelectedId('')}>{dismiss=><>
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
        {[['Incident type',selected.facts.type],['Occurrence (Asia/Manila)',dateLabel(selected.facts.date)+' · '+selected.facts.time],
          ['Location',selected.facts.location],['People involved',selected.facts.people],['Description',selected.facts.description],
          ['Initial observations',selected.facts.observations],['Initial actions',selected.facts.actions],['Evidence notes',selected.facts.evidence]]
          .filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{value}</dd></div>)}
      </dl>
      {selected.facts.photo&&<section><h3>Evidence photo</h3><img className="upload-preview" src={selected.facts.photo} alt="Submitted incident evidence"/></section>}
      <Footer close={dismiss}/>
    </>}</Modal>}
  </>
}
