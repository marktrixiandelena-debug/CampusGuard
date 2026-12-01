import { useState } from 'react'
import { useDemo } from '../../app/store'
import type { Incident } from '../../data/data'
import { Badge, Field } from '../../shared/ui/ui'
import { resolveSession, hasPermission } from '../auth/auth-data'
import { campusInstant } from '../personnel/reassignment'
import { campusDateTime } from '../visitors/visitor-data'
import { IncidentSourceDetails, IncidentTime } from './IncidentReports'
import { incidentReportLabel, incidentSource } from './incident-workflow'
import type { CaseChange, CaseEntry } from './incident-workflow'

export function IncidentTimeline({entries}:{entries:readonly CaseEntry[]}){
  return entries.length?<ol className="incident-timeline">{entries.map(entry=><li key={entry.id}>
    <strong>{entry.kind}</strong> · {entry.actor.name} · <IncidentTime at={entry.at}/>
    {entry.kind==='Referral'?<>
      <p>{entry.office} · Handed off <IncidentTime at={entry.handoffAt}/></p>
      <p>{entry.reason}</p>
      {entry.reportEventId&&<p>Finalized report linked</p>}
    </>:<p>{entry.text}</p>}
    {entry.kind==='Follow-up'&&<small>{entry.shared?'Shared with assigned preparer':'Head only'}</small>}
    {entry.kind==='Guard supplement'&&entry.photo&&<img className="upload-preview" src={entry.photo} alt="Supplementary incident evidence"/>}
  </li>)}</ol>:<p className="muted">No timeline entries yet.</p>
}

export default function IncidentCasePanel({incident,onReport}:{incident:Incident;onReport:()=>void}){
  const db=useDemo()
  const record=db.incidentCases[incident.id]
  const [action,setAction]=useState<'note'|'assign'|'refer'>()
  const [handoff,setHandoff]=useState('')
  const [error,setError]=useState('')
  const finalized=record?.report?.status==='Finalized'
  const options=db.accounts.filter(account=>account.role!=='Security Head'&&
    hasPermission(resolveSession(db.accounts,account.id,db.people),'incidents.prepareFormalReport'))
  function open(kind:typeof action){
    setAction(kind)
    setError('')
    if(kind==='refer'){
      const {date,time}=campusDateTime()
      setHandoff(date+'T'+time)
    }
  }
  function save(change:CaseChange){
    const failure=db.changeIncidentCase(change)
    if(failure)setError(failure)
    else open(undefined)
  }
  return <>
    {incident.initialSubmission&&<IncidentSourceDetails source={incidentSource(incident)}/>}
    <section className="incident-disclosure">
      <h3>Formal report</h3>
      <p><Badge value={incidentReportLabel(incident,record)}/> · {record?.preparer?'Assigned to '+record.preparer.name:'Head preparation available'}</p>
      {!record?.report&&incident.reportStatus==='Draft'&&<p className="muted">Legacy report status · Draft</p>}
      <div className="page-heading-actions">
        <button className="outline" type="button" onClick={onReport}>Open Formal Report</button>
        {!finalized&&<button className="outline" type="button" onClick={()=>open('assign')}>Assign Preparer</button>}
      </div>
    </section>
    <section className="incident-disclosure">
      <h3>Case timeline</h3>
      <div className="page-heading-actions">
        <button className="outline" type="button" onClick={()=>open('note')}>Add Follow-up</button>
        <button className="outline" type="button" onClick={()=>open('refer')}>Record Referral</button>
      </div>
      {action&&<form key={action} onSubmit={event=>{
        event.preventDefault()
        const data=new FormData(event.currentTarget),value=(key:string)=>String(data.get(key)??'')
        const common={incidentId:incident.id}
        if(action==='assign')save({...common,kind:action,accountId:value('account')})
        if(action==='note')save({...common,kind:action,text:value('note'),shared:data.has('shared')})
        if(action==='refer'){
          const [day='',time='']=handoff.split('T'),at=campusInstant(day,time)
          save({...common,kind:action,office:value('office'),reason:value('reason'),
            handoffAt:Number.isFinite(at)?new Date(at).toISOString():'',linkReport:data.has('report')})
        }
      }}>
        {action==='assign'&&<Field label="Report preparer"><select name="account" defaultValue={record?.preparer?.accountId??''}>
          <option value="">Unassigned</option>
          {record?.preparer&&!options.some(account=>account.id===record.preparer?.accountId)&&
            <option value={record.preparer.accountId} disabled>{record.preparer.name} (permission unavailable)</option>}
          {options.map(account=><option key={account.id} value={account.id}>
            {db.people.find(person=>person.id===account.personId)?.name} · {account.role}
          </option>)}
        </select></Field>}
        {action==='note'&&<>
          <Field label="Follow-up information"><textarea name="note" required/></Field>
          <label className="incident-check"><input name="shared" type="checkbox"/> Share with assigned report preparer</label>
        </>}
        {action==='refer'&&<>
          <p className="muted">Record a handoff already made outside CampusGuard.</p>
          <Field label="Concerned office"><input name="office" required/></Field>
          <Field label="Referral reason"><textarea name="reason" required/></Field>
          <Field label="Handoff time (Manila)"><input type="datetime-local" required value={handoff} onChange={event=>setHandoff(event.target.value)}/></Field>
          {finalized&&<label className="incident-check"><input name="report" type="checkbox"/> Link the finalized report</label>}
        </>}
        {error&&<p className="error-text" role="alert">{error}</p>}
        <div className="page-heading-actions">
          <button className="outline" type="button" onClick={()=>open(undefined)}>Cancel Entry</button>
          <button className="primary" type="submit">{action==='note'?'Save Follow-up':action==='assign'?'Save Assignment':'Save Referral'}</button>
        </div>
      </form>}
      <IncidentTimeline entries={record?.entries??[]}/>
    </section>
  </>
}
