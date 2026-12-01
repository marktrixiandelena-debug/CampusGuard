import { useState } from 'react'
import { useDemo } from '../../app/store'
import { Badge, Field, Footer, Modal, Panel } from '../../shared/ui/ui'
import { hasPermission } from '../auth/auth-data'
import { campusDateTime } from '../visitors/visitor-data'
import { finalizedDuties, rfidEntranceGate } from './deployment'
import type { FinalizedDuty } from './deployment'
import { campusInstant, dutyWindow, reassignmentStatus, windowsOverlap } from './reassignment'
import type { Reassignment } from './reassignment'
import { formatDutyTour } from './weekly-duty-template'

function localInput(at:number){
  const {date,time}=campusDateTime(new Date(at))
  return date+'T'+time
}
function localLabel(at:number){
  const {date,time,seconds}=campusDateTime(new Date(at))
  return date+' · '+(at%60_000===0?time:seconds)
}
function parseLocal(value:string){
  const [date='',time='']=value.split('T')
  return campusInstant(date,time)
}
const dutyLabel=(row:FinalizedDuty)=>`${row.duty.name} · ${formatDutyTour(row.duty)} · ${row.date}`

export default function TemporaryReassignments(){
  const db=useDemo()
  const canRequest=hasPermission(db.currentUser,'reassignment.request')
  const canDecide=hasPermission(db.currentUser,'reassignment.approve')
  const [creating,setCreating]=useState(false)
  const [reviewId,setReviewId]=useState('')
  const record=db.reassignments.find(row=>row.id===reviewId)
  if(!canRequest&&!canDecide)return null
  return <Panel title="Temporary Reassignments" className="reassignment-panel" action={canRequest&&
    <button className="outline" type="button" onClick={()=>setCreating(true)}>Request Reassignment</button>}>
    {db.reassignments.length?<ul className="reassignment-list">{db.reassignments.map(row=>
      <li key={row.id}>
        <div><strong>{row.personnel.name}</strong><p>{row.source.name} → {row.destination.name}</p>
          <small>{localLabel(row.startAt)} to {localLabel(row.endAt)} (Manila)</small></div>
        <div className="weekly-lifecycle-actions"><Badge value={reassignmentStatus(row,db.campusNow)}/>
          <button className="outline" type="button" onClick={()=>setReviewId(row.id)}>View Request</button></div>
      </li>)}</ul>:<p className="empty">No temporary reassignment requests.</p>}
    {creating&&canRequest&&<RequestForm close={()=>setCreating(false)}/>}
    {record&&<ReviewRequest key={record.id} record={record} close={()=>setReviewId('')}/>}
  </Panel>
}

function RequestForm({close}:{close:()=>void}){
  const db=useDemo()
  const [day,setDay]=useState(()=>campusDateTime().date)
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [start,setStart]=useState('')
  const [end,setEnd]=useState('')
  const [error,setError]=useState('')
  const rows=finalizedDuties(db.finalizedSchedules,day,day)
  const active=new Set(db.people.filter(person=>person.status==='Active').map(person=>person.id))
  const sources=rows.filter(row=>!!row.duty.personnel&&active.has(row.duty.personnel.id)&&dutyWindow(row).endAt>db.campusNow)
  const source=sources.find(row=>row.id===from)
  const destinations=source?rows.filter(row=>row.id!==source.id&&
    (!row.duty.personnel||!active.has(row.duty.personnel.id))&&dutyWindow(row).endAt>db.campusNow&&
    windowsOverlap(dutyWindow(source),dutyWindow(row))):[]
  const destination=destinations.find(row=>row.id===to)
  function chooseDestination(id:string){
    setTo(id);setError('')
    const row=destinations.find(row=>row.id===id)
    if(!row||!source){setStart('');setEnd('');return}
    const a=dutyWindow(source),b=dutyWindow(row)
    setStart(localInput(Math.max(a.startAt,b.startAt,db.campusNow)))
    setEnd(localInput(Math.min(a.endAt,b.endAt)))
  }
  return <Modal title="Request Temporary Reassignment" subtitle="Move one person between two Finalized duties. Use Manila time." close={close}>{dismiss=>
    <form onSubmit={event=>{
      event.preventDefault()
      const reason=String(new FormData(event.currentTarget).get('reason')??'')
      const failure=db.changeReassignment({kind:'request',date:day,sourceId:from,destinationId:to,startAt:parseLocal(start),endAt:parseLocal(end),reason})
      if(failure)setError(failure);else dismiss()
    }}>
      <Field label="Duty date"><input type="date" required value={day} onChange={event=>{
        setDay(event.target.value);setFrom('');chooseDestination('')
      }}/></Field>
      <Field label="Original duty and personnel"><select required value={from} onChange={event=>{
        setFrom(event.target.value);chooseDestination('')
      }}>
        <option value="">Select an assigned duty</option>
        {sources.map(row=><option key={row.id} value={row.id}>{row.duty.personnel?.name} · {dutyLabel(row)}</option>)}
      </select></Field>
      {!sources.length&&<p className="muted">No eligible assigned duties on this date.</p>}
      <Field label="Temporary duty"><select required value={to} disabled={!source} onChange={event=>chooseDestination(event.target.value)}>
        <option value="">Select a destination duty</option>
        {destinations.map(row=><option key={row.id} value={row.id}>{dutyLabel(row)} · {row.duty.personnel?'Assignee unavailable':'Vacant'}</option>)}
      </select></Field>
      {source&&!destinations.length&&<p className="muted">No overlapping vacant or unavailable duties on this date.</p>}
      <div className="form-grid">
        <Field label="Start (Manila)"><input type="datetime-local" required value={start} onChange={event=>setStart(event.target.value)}/></Field>
        <Field label="End (Manila)"><input type="datetime-local" required value={end} onChange={event=>setEnd(event.target.value)}/></Field>
      </div>
      <Field label="Reason"><textarea name="reason" required rows={3}/></Field>
      {source&&destination&&<p className="callout amber">{source.duty.name} will be vacant during the move.</p>}
      {error&&<p className="error-text" role="alert">{error}</p>}
      <Footer close={dismiss}><button className="primary" type="submit" disabled={!source||!destination}>Submit Request</button></Footer>
    </form>
  }</Modal>
}

function ReviewRequest({record,close}:{record:Reassignment;close:()=>void}){
  const db=useDemo()
  const canDecide=hasPermission(db.currentUser,'reassignment.approve')
  const status=reassignmentStatus(record,db.campusNow)
  const [action,setAction]=useState<'approve'|'reject'|'cancel'>('approve')
  const [error,setError]=useState('')
  const rows=finalizedDuties(db.finalizedSchedules,record.source.date<record.destination.date?record.source.date:record.destination.date,
    record.source.date>record.destination.date?record.source.date:record.destination.date)
  const source=rows.find(row=>row.id===record.source.id)
  const destination=rows.find(row=>row.id===record.destination.id)
  const approval=record.decisions.find(event=>event.kind==='approve')
  const cancellation=record.decisions.find(event=>event.kind==='cancel')
  const effectiveStart=approval?Math.max(record.startAt,approval.at):undefined
  const effectiveEnd=Math.min(record.endAt,cancellation?.at??Infinity)
  const pending=status==='Pending Approval'
  const canSubmit=canDecide&&(pending||status==='Approved'||status==='Active')
  return <Modal title="Temporary Reassignment" close={close}>{dismiss=>
    <form onSubmit={event=>{
      event.preventDefault()
      const fields=new FormData(event.currentTarget)
      const kind=pending?action:'cancel'
      const decision=kind==='approve'?{kind,id:record.id,acknowledgeVacancy:fields.has('vacancy')} as const:
        {kind,id:record.id,reason:String(fields.get('reason')??'')} as const
      const failure=db.changeReassignment(decision)
      if(failure)setError(failure);else dismiss()
    }}>
      <dl className="details-grid">
        <div><dt>Status</dt><dd><Badge value={status}/></dd></div>
        <div><dt>Personnel</dt><dd>{record.personnel.name}</dd></div>
        <div><dt>Original duty</dt><dd>{source?dutyLabel(source):record.source.name}</dd></div>
        <div><dt>Temporary duty</dt><dd>{destination?dutyLabel(destination):record.destination.name}</dd></div>
        <div><dt>Requested window (Manila)</dt><dd>{localLabel(record.startAt)} to {localLabel(record.endAt)}</dd></div>
        {effectiveStart!==undefined&&<div><dt>Effective window (Manila)</dt><dd>{effectiveStart<effectiveEnd
          ?localLabel(effectiveStart)+' to '+localLabel(effectiveEnd):'Cancelled before start'}</dd></div>}
        <div><dt>Requested by</dt><dd>{record.requestedBy.name} · {localLabel(record.requestedAt)}</dd></div>
        <div><dt>Reason</dt><dd>{record.reason}</dd></div>
      </dl>
      {pending&&<div className="callout amber">
        <strong>Source vacancy</strong><p>{record.source.name} will be vacant during the approved window.</p>
        {source&&destination&&<p>Scheduled Guard gate access · {rfidEntranceGate(source.duty)??'None'} → {rfidEntranceGate(destination.duty)??'None'}</p>}
      </div>}
      {record.decisions.length>0&&<ul className="reassignment-decisions" aria-label="Decision history">{record.decisions.map(event=>
        <li key={event.kind}>{event.kind==='approve'?'Approved':event.kind==='reject'?'Rejected':'Cancelled'} by {event.actor.name}
          {' · '}{localLabel(event.at)}{'reason' in event&&<p>{event.reason}</p>}</li>)}</ul>}
      {canSubmit&&pending&&<Field label="Decision"><select value={action} onChange={event=>{
        setAction(event.target.value==='approve'?'approve':'reject');setError('')
      }}><option value="approve">Approve</option><option value="reject">Reject</option></select></Field>}
      {canSubmit&&(pending&&action==='approve'?<label className="reassignment-check">
        <input type="checkbox" name="vacancy" required/> I acknowledge the source vacancy for this window.
      </label>:<Field label={pending?'Rejection reason':'Cancellation reason'}><textarea required name="reason" rows={3}/></Field>)}
      {error&&<p className="error-text" role="alert">{error}</p>}
      <Footer close={dismiss}>{canSubmit&&<button className={pending&&action==='approve'?'primary':'outline'} type="submit">
        {pending?action==='approve'?'Approve Reassignment':'Reject Request':'Cancel Reassignment'}
      </button>}</Footer>
    </form>
  }</Modal>
}
