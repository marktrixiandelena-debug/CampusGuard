import { incidentOccurrenceLabel, incidentTypeLabel } from './incident-data'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDemo } from '../../app/store'
import { hasPermission } from '../auth/auth-data'
import { Badge, Field, Heading, Modal, Panel } from '../../shared/ui/ui'
import { campusDateTime } from '../visitors/visitor-data'
import { dateLabel } from '../../data/data'
import { useDashboardEntry } from '../../shared/hooks/useLogbookFilters'
import { DashboardContext } from '../dashboard/DashboardContext'
import type { IncidentSource, ReportPacket } from './incident-workflow'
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

export function IncidentSourceDetails({source}:{source:IncidentSource}){
  return <details className="incident-disclosure">
    <summary>{source.kind!=='Case record'?'Original submission':'Case record used for preparation'}</summary>
    {source.submittedAt&&<p>Submitted <IncidentTime at={source.submittedAt}/></p>}
    <dl className="details-grid">{metadata(source).filter(([,value])=>value).map(([label,value])=>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      {Object.entries(fieldLabels).map(([name,label])=><div key={name}><dt>{label}</dt>
        <dd>{source.facts[name as keyof typeof fieldLabels]||'Not recorded'}</dd></div>)}
      {source.duty&&<div><dt>Scheduled duty at submission</dt><dd>{source.duty.description} · {source.duty.scheduleId}
        {source.duty.reassignmentId&&<> · Temporary reassignment {source.duty.reassignmentId}</>}</dd></div>}
    </dl>
    {source.facts.photo&&<img className="upload-preview" src={source.facts.photo} alt="Original incident evidence"/>}
  </details>
}

export function IncidentReportDialog({incidentId,close}:{incidentId:string;close:()=>void}){
  const {reportPackets}=useDemo()
  const packet=reportPackets.find(row=>row.id===incidentId)
  return packet?<ReportEditor key={packet.id+':'+packet.revision} packet={packet} close={close}/>:null
}

function ReportEditor({packet,close}:{packet:ReportPacket;close:()=>void}){
  const db=useDemo()
  const isHead=hasPermission(db.currentUser,'incidents.approveFormalReport')
  const [fields,setFields]=useState(packet.fields)
  const [preview,setPreview]=useState(false)
  const [printing,setPrinting]=useState(false)
  const printed=useRef(false)
  const [returning,setReturning]=useState(false)
  const [error,setError]=useState('')
  const [confirmDiscard,setConfirmDiscard]=useState(false)
  const editable=!packet.status||packet.status==='Draft'||packet.status==='Returned for Revision'
  const report=db.incidentCases[packet.id]?.report
  const final=report?.history.at(-1)
  const finalized=packet.status==='Finalized'&&final?.kind==='Finalized'?final:undefined
  const dirty=Object.keys(fields).some(key=>fields[key as keyof typeof fields]!==packet.fields[key as keyof typeof fields])
  const heading='Provisional Incident Report Template'
  const sheet=<article className="incident-report-sheet">
    <h2>{heading}</h2><p>Confidential · {packet.status??'Draft'}</p>
    <p>Incident reference {packet.id}</p>
    {finalized&&<p>Finalized by {finalized.actor.name} · <IncidentTime at={finalized.at}/></p>}
    <dl className="details-grid">{metadata(packet.source).filter(([,value])=>value).map(([label,value])=>
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {Object.entries(fieldLabels).map(([name,label])=><section key={name}><h3>{label}</h3><p>{fields[name as keyof typeof fields]||'Not recorded'}</p></section>)}
  </article>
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
  const save=(kind:'save'|'submit'|'return'|'finalize',reason='')=>{
    const change={incidentId:packet.id,revision:packet.revision}
    const failure=db.changeIncidentCase(kind==='save'||kind==='submit'?{...change,kind,fields}:
      kind==='return'?{...change,kind,reason}:{...change,kind})
    if(failure)setError(failure)
    else close()
  }
  return <>
    <Modal title="Formal Incident Report" subtitle={packet.id+' · '+(packet.status??'Not prepared')} wide close={close}
      onDismissRequest={dismiss=>dirty?setConfirmDiscard(true):dismiss()}>{dismiss=><>
      {packet.returnReason&&<p className="callout amber">Returned for revision · {packet.returnReason}</p>}
      {preview||!editable?sheet:<>
        <IncidentSourceDetails source={packet.source}/>
        {packet.sharedNotes.length>0&&<section className="incident-disclosure"><h3>Shared follow-ups</h3><ul>
          {packet.sharedNotes.map(entry=><li key={entry.id}>{entry.text} · {entry.by} · <IncidentTime at={entry.at}/></li>)}
        </ul></section>}
        <div className="incident-report-fields">{Object.entries(fieldLabels).map(([name,label])=>
          <Field key={name} label={label}><textarea name={name} rows={name==='description'?5:3}
            value={fields[name as keyof typeof fields]} onChange={event=>setFields({...fields,[name]:event.target.value})}/></Field>)}</div>
      </>}
      {isHead&&report&&report.history.length>0&&<details className="incident-disclosure"><summary>Revision history</summary>
        <ol>{report.history.map(event=><li key={event.id}>{event.kind} · {event.actor.name} · <IncidentTime at={event.at}/>
          {event.kind==='Returned for Revision'?<p>{event.reason}</p>:event.kind==='Submitted'&&
            <details><summary>Submitted revision</summary>{Object.entries(fieldLabels).map(([key,label])=><p key={key}>
              <strong>{label}</strong><br/>{event.snapshot.fields[key as keyof typeof fieldLabels]||'Not recorded'}
            </p>)}</details>}</li>)}</ol></details>}
      {isHead&&packet.status==='Submitted'&&returning&&<form onSubmit={event=>{
        event.preventDefault();save('return',String(new FormData(event.currentTarget).get('reason')??''))
      }}>
        <Field label="Revision reason"><textarea name="reason" required/></Field>
        <button type="submit" className="primary">Return for Revision</button>
      </form>}
      {error&&<p className="error-text" role="alert">{error}</p>}
      <footer>
        <button className="outline" type="button" onClick={dismiss}>{editable||returning?'Cancel':'Close'}</button>
        {editable&&<><button className="outline" type="button" onClick={()=>setPreview(!preview)}>{preview?'Back to Editor':'Preview'}</button>
          <button className="outline" type="button" onClick={()=>save('save')}>Save Draft</button>
          <button className="primary" type="button" onClick={()=>save('submit')}>Submit for Review</button></>}
        {isHead&&packet.status==='Submitted'&&!returning&&<>
          <button className="outline" type="button" onClick={()=>setReturning(true)}>Request Revision</button>
          <button className="primary" type="button" onClick={()=>save('finalize')}>Finalize Report</button></>}
        {isHead&&finalized&&<button className="primary" type="button" disabled={printing}
          onClick={()=>{if(mayPrint(packet.id,packet.revision))setPrinting(true)}}>Print / Save as PDF</button>}
      </footer>
    </>}</Modal>
    {confirmDiscard&&<Modal title="Discard unsaved report changes?" close={()=>setConfirmDiscard(false)}>
      <footer><button className="outline" type="button" onClick={()=>setConfirmDiscard(false)}>Keep editing</button>
        <button className="danger" type="button" onClick={close}>Discard changes</button></footer>
    </Modal>}
    {printing&&finalized&&isHead&&createPortal(<div className="incident-print-root">{sheet}</div>,document.body)}
  </>
}

export default function IncidentReports(){
  const {reportPackets}=useDemo()
  const [selectedId,setSelectedId]=useState('')
  const entry=useDashboardEntry(reportPackets,packet=>setSelectedId(packet.id),undefined,()=>setSelectedId(''))
  return <>
    <DashboardContext {...entry}/>
    <Heading title="Prepare Reports" subtitle="Prepare formal reports for cases assigned to you."/>
    <Panel title="Report worklist">
      {reportPackets.length?<ul className="incident-worklist">{reportPackets.map(packet=><li key={packet.id}>
        <div><strong>{incidentTypeLabel(packet.source.facts.type)}</strong><p>{packet.id} · {packet.source.facts.location}</p></div>
        <Badge value={packet.status??'Not prepared'}/>
        <button className="outline" type="button" onClick={()=>setSelectedId(packet.id)}>Open Report</button>
      </li>)}</ul>:<p className="empty">No incident reports are available for preparation.</p>}
    </Panel>
    {selectedId&&<IncidentReportDialog incidentId={selectedId} close={()=>setSelectedId('')}/>}
  </>
}
