import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { CheckCircle2, FileText, Plus, RotateCcw } from 'lucide-react'
import { useDemo } from '../../app/store'
import { dateLabel } from '../../data/data'
import type { Incident } from '../../data/data'
import { Badge, Field, Modal } from '../../shared/ui/ui'
import { hasPermission } from '../auth/auth-data'
import { campusDateTime } from '../visitors/visitor-data'
import { incidentReportingClock, incidentSubmissionClock } from './incident-data'
import { currentReportStatus, incidentReportPath, incidentSource, mayPrepareIncident } from './incident-workflow'
import type { CaseEntry, ReportStatus } from './incident-workflow'
import './incident-workflow.css'

function formatManilaTime(time:string){
  const [rawHour,minute]=time.split(':')
  const hour=Number(rawHour)
  if(!Number.isFinite(hour)||!minute)return ''
  const suffix=hour>=12?'PM':'AM'
  const hour12=hour%12||12
  return `${hour12}:${minute} ${suffix}`
}

function compactManilaStamp(at:string){
  const {date,time}=campusDateTime(new Date(at))
  return {date:dateLabel(date),time:formatManilaTime(time)}
}

function formalActionLabel(status?:ReportStatus){
  if(!status)return 'Write Formal Report'
  if(status==='Draft'||status==='Returned for Revision')return 'Continue Editing'
  return 'View Report'
}

function formalStatusLabel(incident:Incident,record?:{report?:{status:ReportStatus}}){
  const status=currentReportStatus(incident,record as never)
  return status==='Not prepared'?'Not Prepared':status
}

export function IncidentTimeline({entries}:{entries:readonly CaseEntry[]}){
  return entries.length?<ol className="incident-timeline">{entries.map(entry=>{
    const stamp=compactManilaStamp(entry.at)
    return <li key={entry.id}>
      <div className="incident-timeline-meta">
        <strong>{entry.kind}</strong>
        <span>{entry.actor.name}</span>
        <time dateTime={entry.at}>{stamp.date}, {stamp.time}</time>
      </div>
      {entry.kind==='Referral'?<>
        <p>{entry.office}</p>
        <p>{entry.reason}</p>
      </>:'from' in entry?<p>{entry.from} → {entry.to}</p>:<p>{entry.text}</p>}
      {entry.kind==='Follow-up'&&entry.shared&&<small>Shared with assigned preparer</small>}
      {entry.kind==='Guard supplement'&&entry.photo&&<img className="upload-preview" src={entry.photo} alt="Supplementary incident evidence"/>}
    </li>
  })}</ol>:<p className="incident-updates-empty">No updates recorded yet.</p>
}

export default function IncidentCasePanel({incident,close}:{incident:Incident;close:()=>void}){
  const db=useDemo()
  const record=db.incidentCases[incident.id]
  const [addingNote,setAddingNote]=useState(false)
  const [error,setError]=useState('')
  const [transition,setTransition]=useState<'resolve'|'reopen'>()
  const [transitionError,setTransitionError]=useState('')
  const [previewPhoto,setPreviewPhoto]=useState<{src:string;label:string}>()
  const cancelTransition=useRef<HTMLButtonElement>(null)
  const noteInput=useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(()=>{if(transition)cancelTransition.current?.focus()},[transition])
  useLayoutEffect(()=>{if(addingNote)noteInput.current?.focus()},[addingNote])

  const canReview=hasPermission(db.currentUser,'incidents.review')
  const canPrepare=mayPrepareIncident(db.currentUser,record)
  const original=incidentSource(incident)
  const submittedAt=incidentSubmissionClock(incident)
  const fallbackClock=submittedAt?undefined:incidentReportingClock(incident)
  const reportedDate=submittedAt?dateLabel(submittedAt.date):fallbackClock?.date?dateLabel(fallbackClock.date):''
  const reportedTime=submittedAt?formatManilaTime(submittedAt.time):fallbackClock?.time?formatManilaTime(fallbackClock.time):''
  const reportedIso=submittedAt?new Date(submittedAt.at).toISOString():undefined

  const evidence:{id:string;src:string;label:string}[]=[]
  if(original.facts.photo)evidence.push({id:'original',src:original.facts.photo,label:'Original incident evidence'})
  if(incident.photo&&incident.photo!==original.facts.photo)evidence.push({id:'case',src:incident.photo,label:'Incident evidence'})
  for(const entry of record?.entries??[]){
    if(entry.kind==='Guard supplement'&&entry.photo){
      evidence.push({id:entry.id,src:entry.photo,label:`Supplementary evidence from ${entry.actor.name}`})
    }
  }

  const locationText=original.facts.location.trim()||incident.location.trim()
  const recorderText=original.reporter.trim()
  const statusLabel=formalStatusLabel(incident,record)
  const actionLabel=formalActionLabel(record?.report?.status)

  return <>
    <div className="incident-details-body">
      <dl className="incident-meta-strip">
        {locationText&&<div><dt>Location</dt><dd><strong>{locationText}</strong></dd></div>}
        {recorderText&&<div><dt>Recorded By</dt><dd><strong>{recorderText}</strong></dd></div>}
        {reportedDate&&<div><dt>Reported At</dt><dd>
          <time dateTime={reportedIso}>
            <strong>{reportedDate}</strong>
            {reportedTime&&<span>{reportedTime}</span>}
          </time>
        </dd></div>}
      </dl>

      <section className="incident-detail-section">
        <h3>What Happened</h3>
        <p className="incident-narrative-text">{original.facts.description}</p>
      </section>

      {evidence.length>0&&<section className="incident-detail-section">
        <h3>Evidence</h3>
        <div className="incident-evidence-grid">
          {evidence.map(item=><button key={item.id} type="button" className="incident-evidence-thumb"
            aria-label={`View ${item.label.toLowerCase()}`} onClick={()=>setPreviewPhoto(item)}>
            <img src={item.src} alt={item.label}/>
          </button>)}
        </div>
      </section>}

      <section className="incident-detail-section incident-updates-section">
        <div className="incident-section-header">
          <h3>Updates</h3>
          {canReview&&!addingNote&&<button className="outline incident-add-update" type="button" onClick={()=>{setError('');setAddingNote(true)}}>
            <Plus size={15} aria-hidden="true"/> Add Update
          </button>}
        </div>
        {canReview&&addingNote&&<form className="incident-update-form" onSubmit={event=>{
          event.preventDefault()
          const data=new FormData(event.currentTarget)
          const failure=db.changeIncidentCase({incidentId:incident.id,kind:'note',text:String(data.get('note')??''),shared:data.has('shared')})
          if(failure)setError(failure)
          else{setError('');setAddingNote(false)}
        }}>
          <Field label="Update"><textarea ref={noteInput} name="note" required rows={3}/></Field>
          <label className="incident-check"><input name="shared" type="checkbox"/> Share with assigned report preparer</label>
          {error&&<p className="error-text" role="alert">{error}</p>}
          <div className="incident-update-actions">
            <button className="outline" type="button" onClick={()=>{setError('');setAddingNote(false)}}>Cancel</button>
            <button className="primary" type="submit">Save Update</button>
          </div>
        </form>}
        <IncidentTimeline entries={record?.entries??[]}/>
      </section>

      <section className="incident-formal-card" aria-label="Formal Report">
        <div className="incident-formal-info">
          <span className="incident-formal-icon" aria-hidden="true"><FileText size={18}/></span>
          <div>
            <h3>Formal Report</h3>
            <p>{statusLabel}{(canReview||canPrepare)&&record?.preparer&&<> · {record.preparer.name}</>}</p>
          </div>
        </div>
        {canPrepare&&<Link className={!record?.report?.status?'primary incident-formal-action':'outline incident-formal-action'}
          to={incidentReportPath(incident.id)} state={{fromIncidentDetails:true}}>{actionLabel}</Link>}
      </section>
    </div>

    <footer className="incident-details-footer">
      <div>
        {canReview&&<button className="primary" type="button" onClick={()=>{
          setTransitionError('')
          setTransition(incident.status==='Open'?'resolve':'reopen')
        }}>{incident.status==='Open'?'Mark as Resolved':'Reopen Incident'}</button>}
      </div>
      <button className="outline" type="button" onClick={close}>Close</button>
    </footer>

    {previewPhoto&&<div onKeyDown={event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setPreviewPhoto(undefined)}
    }}><Modal title={previewPhoto.label} className="incident-evidence-modal" close={()=>setPreviewPhoto(undefined)} instant>
      <img className="incident-evidence-full" src={previewPhoto.src} alt={previewPhoto.label}/>
      <footer><button className="outline" type="button" onClick={()=>setPreviewPhoto(undefined)}>Close</button></footer>
    </Modal></div>}

    {transition&&canReview&&<div onKeyDown={event=>{
      if(event.key==='Escape'){
        event.preventDefault()
        event.stopPropagation()
        setTransition(undefined)
      }
    }}><Modal
      title={transition==='resolve'?'Resolve incident?':'Reopen incident?'}
      className="incident-confirm-modal"
      close={()=>setTransition(undefined)}
      instant
    >
      <div className="incident-confirm-body">
        <span className={`incident-confirm-icon ${transition}`} aria-hidden="true">
          {transition==='resolve'?<CheckCircle2 size={20}/>:<RotateCcw size={20}/>}
        </span>
        <div className="incident-confirm-copy">
          <p className="incident-confirm-lead">
            <strong>{incident.id}</strong> will be marked <Badge value={transition==='resolve'?'Resolved':'Open'}/>.
          </p>
          <p className="incident-confirm-note">
            {transition==='resolve'
              ?'This change will be recorded in the timeline. You can reopen the incident later if needed.'
              :'This change will be recorded in the timeline and return the incident to active status.'}
          </p>
          {transitionError&&<p className="error-text" role="alert">{transitionError}</p>}
        </div>
      </div>
      <footer className="incident-confirm-footer">
        <button ref={cancelTransition} className="outline" type="button" onClick={()=>setTransition(undefined)}>Cancel</button>
        <button className="primary" type="button" onClick={()=>{
          const failure=db.changeIncidentCase({incidentId:incident.id,kind:transition})
          if(failure)setTransitionError(failure)
          else setTransition(undefined)
        }}>{transition==='resolve'?'Confirm Resolution':'Confirm Reopening'}</button>
      </footer>
    </Modal></div>}
  </>
}
