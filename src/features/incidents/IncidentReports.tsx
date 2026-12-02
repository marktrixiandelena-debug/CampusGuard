import { incidentOccurrenceLabel, incidentTypeLabel } from './incident-data'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, Navigate, useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { createPortal } from 'react-dom'
import { useDemo } from '../../app/store'
import { hasPermission } from '../auth/auth-data'
import { Badge, Field, Heading, Modal, Panel } from '../../shared/ui/ui'
import { campusDateTime, recordedInstant } from '../visitors/visitor-data'
import { dateLabel } from '../../data/data'
import { DashboardContext } from '../dashboard/DashboardContext'
import { incidentReportPath, reportAction } from './incident-workflow'
import type { IncidentSource, ReportDocument, ReportPacket } from './incident-workflow'
import { ReportNarrative } from './ReportNarrative'
import { cleanNarrative, narrativeFromText } from './report-narrative'
import { DocumentPreview } from '../lost-found/DocumentPreview'
import './incident-workflow.css'

export function IncidentTime({at}:{at:string}){
  const {date,seconds}=campusDateTime(new Date(at))
  return <time dateTime={at}>{dateLabel(date)} · {seconds} (Manila)</time>
}

const fieldLabels={description:'Incident narrative',observations:'Observations',actions:'Actions taken',evidence:'Evidence notes'} as const
const metadata=(source:IncidentSource)=>[
  ['Source',source.kind],['Type',incidentTypeLabel(source.facts.type)],['Occurrence (Manila)',incidentOccurrenceLabel(source.facts)],
  ['Location',source.facts.location],['Reported by',source.reporter],['People involved',source.facts.people],
]

export function IncidentSourceDetails({source,expanded=false,label}:{source:IncidentSource;expanded?:boolean;label?:string}){
  const content=<>
    {source.submittedAt&&<p>Submitted <IncidentTime at={source.submittedAt}/></p>}
    <dl className="details-grid">{metadata(source).filter(([,value])=>value).map(([label,value])=>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      {Object.entries(fieldLabels).map(([name,label])=><div key={name}><dt>{label}</dt>
        <dd>{source.facts[name as keyof typeof fieldLabels]||'Not recorded'}</dd></div>)}
      {source.duty&&<div><dt>Scheduled duty at submission</dt><dd>{source.duty.description} · {source.duty.scheduleId}
        {source.duty.reassignmentId&&<> · Temporary reassignment {source.duty.reassignmentId}</>}</dd></div>}
    </dl>
    {source.facts.photo&&<img className="upload-preview" src={source.facts.photo} alt="Original incident evidence"/>}
  </>
  return expanded?content:<details className="incident-disclosure">
    <summary>{label??(source.kind!=='Case record'?'Original submission':'Case record used for preparation')}</summary>{content}
  </details>
}

export function FormalIncidentWorkspace(){
  const {incidentId}=useParams()
  const {reportPackets}=useDemo()
  const packet=reportPackets.find(row=>row.id===incidentId)
  return packet?<ReportEditor key={packet.id} packet={packet}/>:<main id="main-content" className="incident-editor-page">
    <Heading title="Formal report unavailable"/>
    <Link className="outline" to="/incident-reports">Back to Prepare Reports</Link>
  </main>
}

function ReportEditor({packet}:{packet:ReportPacket}){
  const db=useDemo()
  const isHead=hasPermission(db.currentUser,'incidents.approveFormalReport')
  const navigate=useNavigate()
  const {state}=useLocation()
  const backTo=isHead&&state?.fromIncidentDetails?'/incidents?'+new URLSearchParams({record:packet.id}):'/incident-reports'
  const submitted=recordedInstant(packet.source.submittedAt)
  const [baseline,setBaseline]=useState<ReportDocument>(()=>packet.document
    ?{...packet.document,narrativeHtml:cleanNarrative(packet.document.narrativeHtml)}
    :{title:'Formal Incident Report',date:campusDateTime(Number.isFinite(submitted)?new Date(submitted):undefined).date,
      subject:('Incident at '+packet.source.facts.location).slice(0,200),narrativeHtml:narrativeFromText(packet.fields.description)})
  const [draft,setDraft]=useState(baseline)
  const text=useRef(packet.fields.description)
  const revision=useRef(packet.revision)
  const [preview,setPreview]=useState(false)
  const [expanded,setExpanded]=useState(false)
  const [printing,setPrinting]=useState(false)
  const printed=useRef(false)
  const [returning,setReturning]=useState(false)
  const [error,setError]=useState('')
  const [saved,setSaved]=useState('')
  const main=useRef<HTMLElement>(null)
  const keepEditing=useRef<HTMLButtonElement>(null)
  const expandButton=useRef<HTMLButtonElement>(null)
  const editable=!packet.status||packet.status==='Draft'||packet.status==='Returned for Revision'
  const report=db.incidentCases[packet.id]?.report
  const final=report?.history.at(-1)
  const finalized=packet.status==='Finalized'&&final?.kind==='Finalized'?final:undefined
  const dirty=editable&&Object.keys(draft).some(key=>draft[key as keyof ReportDocument]!==baseline[key as keyof ReportDocument])
  const blocker=useBlocker(dirty)
  useLayoutEffect(()=>{if(blocker.state==='blocked')keepEditing.current?.focus()},[blocker.state])
  useEffect(()=>{
    document.title='CampusGuard | Formal Incident Report'
    window.scrollTo(0,0)
    main.current?.focus({preventScroll:true})
  },[])
  useEffect(()=>{
    if(!dirty)return
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''}
    window.addEventListener('beforeunload',warn)
    return()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  useEffect(()=>{
    if(!expanded||blocker.state==='blocked')return
    const onKey=(event:KeyboardEvent)=>{
      if(event.key!=='Escape')return
      event.preventDefault()
      setExpanded(false)
      requestAnimationFrame(()=>expandButton.current?.focus())
    }
    window.addEventListener('keydown',onKey)
    return()=>window.removeEventListener('keydown',onKey)
  },[expanded,blocker.state])
  const mayPrint=db.mayPrintIncident
  useEffect(()=>{
    if(!printing)return
    const afterPrint=()=>{printed.current=false;setPrinting(false)}
    window.addEventListener('afterprint',afterPrint)
    const frame=requestAnimationFrame(()=>{
      if(!mayPrint(packet.id,packet.revision)){afterPrint();return}
      if(!printed.current){printed.current=true;window.print()}
    })
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('afterprint',afterPrint)}
  },[printing,mayPrint,packet.id,packet.revision])

  function edit(values:Partial<ReportDocument>){
    setDraft(current=>({...current,...values}))
    setSaved('')
  }
  function save(kind:'save'|'submit'|'return'|'finalize',reason=''){
    const change={incidentId:packet.id,revision:revision.current}
    const document={...draft,title:draft.title.trim()}
    const failure=db.changeIncidentCase(kind==='save'||kind==='submit'?{...change,kind,document,fields:{...packet.fields,description:text.current}}:
      kind==='return'?{...change,kind,reason}:{...change,kind})
    if(failure){setError(failure);return}
    revision.current++
    setBaseline(document)
    setDraft(document)
    setReturning(false)
    setError('')
    setSaved(kind==='save'?'Draft saved for this session.':'')
    if(kind!=='save'){setPreview(false);setExpanded(false)}
  }

  const letterhead=<header className="incident-letterhead">
    <strong>University of Nueva Caceres</strong>
    <span>Security Office</span>
    <small>Provisional Incident Report Template</small>
  </header>
  const signature=<p className="incident-signature">Handwritten signature</p>
  const paper=(editing:boolean)=><article className={editing?'incident-editor-paper':'incident-editor-paper incident-document-sheet'}>
    {letterhead}
    {editing?<>
      <Field label="Document title"><input name="title" maxLength={120} value={draft.title} onChange={event=>edit({title:event.target.value})}/></Field>
      <div className="incident-editor-fields">
        <Field label="Date"><input name="date" type="date" value={draft.date} onChange={event=>edit({date:event.target.value})}/></Field>
        <Field label="Subject"><input name="subject" maxLength={200} value={draft.subject} onChange={event=>edit({subject:event.target.value})}/></Field>
      </div>
      <ReportNarrative initialHtml={baseline.narrativeHtml} change={(narrativeHtml,plain)=>{
        text.current=plain
        edit({narrativeHtml})
      }}/>
    </>:<>
      <div className="incident-document-header">
        <h2>{draft.title}</h2>
        <div className="incident-document-meta">
          {draft.date&&<p>{dateLabel(draft.date)}</p>}
          {draft.subject&&<p><strong>{draft.subject}</strong></p>}
          <p>Incident reference {packet.id}</p>
          {finalized&&<p>Finalized by {finalized.actor.name} · <IncidentTime at={finalized.at}/></p>}
        </div>
      </div>
      <div className="incident-editor-narrative" dangerouslySetInnerHTML={{__html:cleanNarrative(draft.narrativeHtml)}}/>
      {Object.entries(fieldLabels).filter(([name])=>name!=='description'&&packet.fields[name as keyof typeof fieldLabels]).map(([name,label])=>
        <section key={name} className="incident-document-section"><h3>{label}</h3><p>{packet.fields[name as keyof typeof fieldLabels]}</p></section>)}
    </>}
    <div className="incident-signature-block">{signature}</div>
  </article>
  const showPreview=preview||!editable
  return <main id="main-content" className="incident-editor-page" data-preview-expanded={showPreview&&expanded?true:undefined} ref={main} tabIndex={-1}>
    <Heading title="Formal Incident Report" action={<button className="outline" type="button" onClick={()=>navigate(backTo)}>Back</button>}/>
    <p className="incident-editor-reference">Incident {packet.id} <Badge value={packet.status??'Not prepared'}/></p>
    {packet.reference&&<p className="incident-editor-reference">Report {packet.reference}</p>}
    <p className="muted">Prepared by {packet.preparedBy?.name??db.currentUser?.name}
      {packet.updatedAt&&<> · Last saved <IncidentTime at={packet.updatedAt}/></>}
    </p>
    {saved&&<p className="callout green" role="status">{saved}</p>}
    {error&&<p className="error-text" role="alert">{error}</p>}
    {packet.returnReason&&<p className="callout amber">Returned for revision · {packet.returnReason}</p>}
    <div className="incident-editor-actions" role="group" aria-label="Document actions">
      {editable&&<>
        <button className="outline" type="button" onClick={()=>{if(preview)setExpanded(false);setPreview(!preview)}}>{preview?'Back to Editor':'Preview'}</button>
        <button className="primary" type="button" disabled={!!packet.document&&!dirty} onClick={()=>save('save')}>Save Draft</button>
        <button className="outline" type="button" onClick={()=>save('submit')}>Submit for Review</button>
      </>}
      {isHead&&packet.status==='Submitted'&&!returning&&<>
        <button className="outline" type="button" onClick={()=>setReturning(true)}>Request Revision</button>
        <button className="primary" type="button" onClick={()=>save('finalize')}>Finalize Report</button>
      </>}
      {isHead&&finalized&&<button className="primary" type="button" disabled={printing}
        onClick={()=>{if(mayPrint(packet.id,packet.revision))setPrinting(true)}}>Print / Save as PDF</button>}
    </div>
    {isHead&&packet.status==='Submitted'&&returning&&<form onSubmit={event=>{
      event.preventDefault();save('return',String(new FormData(event.currentTarget).get('reason')??''))
    }}>
      <Field label="Revision reason"><textarea name="reason" required/></Field>
      <button type="button" className="outline" onClick={()=>setReturning(false)}>Cancel</button>
      <button type="submit" className="primary">Return for Revision</button>
    </form>}
    {editable&&packet.sharedNotes.length>0&&<details className="incident-disclosure"><summary>Shared follow-ups</summary><ul>
      {packet.sharedNotes.map(entry=><li key={entry.id}>{entry.text} · {entry.by} · <IncidentTime at={entry.at}/></li>)}
    </ul></details>}
    {editable&&<div hidden={preview}>{paper(true)}</div>}
    {showPreview&&<div className="incident-preview-stage" data-expanded={expanded}>
      <DocumentPreview expanded={expanded} onExpand={()=>setExpanded(current=>!current)} expandControl={expandButton}>
        {paper(false)}
      </DocumentPreview>
    </div>}
    {isHead&&report&&report.history.length>0&&<details className="incident-disclosure"><summary>Revision history</summary>
      <ol>{report.history.map(event=><li key={event.id}>{event.kind} ? {event.actor.name} ? <IncidentTime at={event.at}/>
        {event.kind==='Returned for Revision'?<p>{event.reason}</p>:event.kind==='Submitted'&&
          <details><summary>Submitted revision</summary>
            {event.snapshot.document&&<p>{event.snapshot.document.title} ? {event.snapshot.document.date} ? {event.snapshot.document.subject}</p>}
            {Object.entries(fieldLabels).map(([key,label])=><p key={key}>
              <strong>{label}</strong><br/>{event.snapshot.fields[key as keyof typeof fieldLabels]||'Not recorded'}
            </p>)}
          </details>}</li>)}</ol></details>}
    {blocker.state==='blocked'&&<Modal title="Discard unsaved report changes?" close={blocker.reset} instant>
      <footer><button ref={keepEditing} className="outline" type="button" onClick={blocker.reset}>Keep editing</button>
        <button className="danger" type="button" onClick={blocker.proceed}>Discard changes</button></footer>
    </Modal>}
    {printing&&finalized&&isHead&&createPortal(<div className="incident-print-root">{paper(false)}</div>,document.body)}
  </main>
}

export default function IncidentReports(){
  const {reportPackets}=useDemo()
  const [params,setParams]=useSearchParams()
  const record=params.get('record')
  if(record&&reportPackets.some(packet=>packet.id===record))return <Navigate to={incidentReportPath(record)} replace/>
  return <>
    <DashboardContext missingRecord={!!record} dismissMissingRecord={()=>{
      const next=new URLSearchParams(params);next.delete('record');setParams(next,{replace:true})
    }}/>
    <Heading title="Prepare Reports" subtitle="Prepare formal reports for cases assigned to you."/>
    <Panel title="Report worklist">
      {reportPackets.length?<ul className="incident-worklist">{reportPackets.map(packet=><li key={packet.id}>
        <div><strong>{incidentTypeLabel(packet.source.facts.type)}</strong><p>{packet.id} ? {packet.source.facts.location}</p></div>
        <Badge value={packet.status??'Not prepared'}/>
        <Link className="outline" to={incidentReportPath(packet.id)}>{reportAction(packet.status)}</Link>
      </li>)}</ul>:<p className="empty">No incident reports are available for preparation.</p>}
    </Panel>
  </>
}
