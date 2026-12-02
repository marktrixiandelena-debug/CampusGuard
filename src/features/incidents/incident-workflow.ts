import type { Incident, IncidentStatus, InitialIncidentFacts, OperationalAttribution } from '../../data/data.ts'
import { hasPermission } from '../auth/auth-data.ts'
import type { SessionUser } from '../auth/auth-data.ts'
import { isReportDate } from '../reporting/reporting.ts'

export type IncidentSource = {
  kind:'Guard submission'|'Initial submission'|'Case record'; facts:InitialIncidentFacts; reporter:string; submittedAt?:string; duty?:OperationalAttribution['duty']
}
export type ReportFields = {description:string;observations:string;actions:string;evidence:string}
export type ReportStatus = 'Draft'|'Submitted'|'Returned for Revision'|'Finalized'
type Stamp = {id:string;at:string;actor:Pick<SessionUser,'accountId'|'personId'|'name'>}
export type ReportDocument = {title:string;date:string;subject:string;narrativeHtml:string}
export type ReportSnapshot = {id:string;incidentId:string;source:IncidentSource;fields:ReportFields;
  document?:ReportDocument;preparedBy?:Stamp['actor'];createdAt?:string;updatedAt?:string}
type ReportEvent = Stamp & ({kind:'Submitted'|'Finalized';snapshot:ReportSnapshot}|{kind:'Returned for Revision';reason:string})
export type FormalReport = ReportSnapshot & {status:ReportStatus;revision:number;history:readonly ReportEvent[]}
export type CaseEntry = Stamp & (
  {kind:'Follow-up';text:string;shared:boolean} |
  {kind:'Guard supplement';text:string;photo?:string} |
  {kind:'Case updated'|'Preparer assigned';text:string} |
  {kind:'Incident resolved'|'Incident reopened';from:IncidentStatus;to:IncidentStatus} |
  {kind:'Referral';office:string;reason:string;handoffAt:string;reportEventId?:string})
export type IncidentCase = {entries:readonly CaseEntry[]; preparer?:Stamp['actor']; report?:FormalReport}
export type IncidentCases = Partial<Record<string,IncidentCase>>
export type CaseChange = {incidentId:string} & (
  {kind:'note';text:string;shared:boolean} |
  {kind:'resolve'|'reopen'} |
  {kind:'supplement';text:string;photo?:string} |
  {kind:'assign';accountId:string} |
  {kind:'refer';office:string;reason:string;handoffAt:string;linkReport:boolean} |
  {kind:'save'|'submit';revision:number;fields:ReportFields;document?:ReportDocument} |
  {kind:'return';revision:number;reason:string} |
  {kind:'finalize';revision:number})

export function incidentSource(incident:Incident):IncidentSource{
  const initial=incident.initialSubmission
  if(initial)return {kind:'Initial submission',facts:{...initial.facts},reporter:initial.reporterName,
    submittedAt:initial.submittedAt,duty:initial.attribution?.duty}
  const {type,date,time,location,people,description,observations,actions,evidence,photo,reporter}=incident
  return {kind:'Case record',facts:{type,date,time,location,people,description,observations,actions,evidence,photo},reporter}
}
export const reportFields=({description,observations,actions,evidence}:InitialIncidentFacts):ReportFields=>
  ({description,observations,actions,evidence})

export function currentReportStatus(incident:Incident,record?:IncidentCase){
  return record?.report?.status??(incident.reportStatus==='Draft'?'Not prepared':incident.reportStatus)
}
export function incidentReportLabel(incident:Incident,record?:IncidentCase){
  const status=currentReportStatus(incident,record)
  return record?.report||status==='Not prepared'?status:'Legacy '+status
}

export const incidentReportPath=(id:string)=>'/incident-reports/'+encodeURIComponent(id)
export const reportAction=(status?:ReportStatus)=>!status?'Write Formal Report':
  status==='Draft'||status==='Returned for Revision'?'Continue Editing':'Open Formal Report'

export function mayPrepareIncident(actor:SessionUser|null,record?:IncidentCase){
  return hasPermission(actor,'incidents.prepareFormalReport')&&(hasPermission(actor,'incidents.review')||
    (!!actor&&record?.preparer?.accountId===actor.accountId&&record.preparer.personId===actor.personId&&record.report?.status!=='Finalized'))
}

export function reportPacket(actor:SessionUser|null,incident:Incident,record?:IncidentCase){
  if(!mayPrepareIncident(actor,record))return
  const report=record?.report
  const source=report?.source??incidentSource(incident)
  const last=report?.history.at(-1)
  return {id:incident.id,source,status:report?.status,revision:report?.revision??0,fields:report?.fields??reportFields(source.facts),
    reference:report?.id,document:report?.document,preparedBy:report?.preparedBy,createdAt:report?.createdAt,updatedAt:report?.updatedAt,
    sharedNotes:record?.entries.flatMap(entry=>entry.kind==='Follow-up'&&entry.shared?
      [{id:entry.id,at:entry.at,text:entry.text,by:entry.actor.name}]:[])??[],
    returnReason:last?.kind==='Returned for Revision'?last.reason:undefined}
}
export type ReportPacket = NonNullable<ReturnType<typeof reportPacket>>

export function changeFormalReport(record:IncidentCase,incident:Incident,change:Extract<CaseChange,{revision:number}>,
  actor:SessionUser,stamp:Stamp):FormalReport|string{
  const existing=record.report
  if(!mayPrepareIncident(actor,record))return 'You no longer have access to this report.'
  const revision=(existing?.revision??0)+1
  if(change.revision!==revision-1)return 'This report has changed. Reopen the latest version.'
  if(change.kind==='save'||change.kind==='submit'){
    if(existing&&existing.status!=='Draft'&&existing.status!=='Returned for Revision')return 'This report is locked.'
    if(!change.fields)return 'Enter the report fields.'
    const {description,observations,actions,evidence}=change.fields
    const values=[description,observations,actions,evidence]
    if(values.some(value=>typeof value!=='string')||(change.kind==='submit'&&!description.trim()))return 'Enter an incident narrative before submitting.'
    const fields={description:description.trim(),observations:observations.trim(),actions:actions.trim(),evidence:evidence.trim()}
    let document:ReportDocument|undefined
    if(change.document!==undefined||existing?.document){
      const incoming=change.document
      if(!incoming||typeof incoming.title!=='string'||!incoming.title.trim()||incoming.title.length>120||
        typeof incoming.date!=='string'||!isReportDate(incoming.date)||typeof incoming.subject!=='string'||incoming.subject.length>200||
        typeof incoming.narrativeHtml!=='string'||incoming.narrativeHtml.length>500_000)return 'Check the document title, date, subject, and narrative length.'
      document={title:incoming.title.trim(),date:incoming.date,subject:incoming.subject,narrativeHtml:incoming.narrativeHtml}
    }
    const snapshot:ReportSnapshot={id:existing?.id??stamp.id,incidentId:incident.id,source:existing?.source??incidentSource(incident),fields,
      document,preparedBy:existing?.preparedBy??stamp.actor,createdAt:existing?.createdAt??stamp.at,updatedAt:stamp.at}
    const history=existing?.history??[]
    return {...snapshot,revision,status:change.kind==='submit'?'Submitted':existing?.status??'Draft',
      history:change.kind==='submit'?[...history,{...stamp,kind:'Submitted',snapshot:structuredClone(snapshot)}]:history}
  }
  if(!hasPermission(actor,'incidents.approveFormalReport'))return 'Only the Head can decide on submitted reports.'
  const submitted=existing?.history.at(-1)
  if(existing?.status!=='Submitted'||submitted?.kind!=='Submitted')return 'A submitted report is required.'
  if(change.kind==='return'){
    const reason=typeof change.reason==='string'?change.reason.trim():''
    if(!reason)return 'Enter a reason for returning the report.'
    return {...existing,status:'Returned for Revision',revision,history:[...existing.history,{...stamp,kind:'Returned for Revision',reason}]}
  }
  return {...structuredClone(submitted.snapshot),status:'Finalized',revision,
    history:[...existing.history,{...stamp,kind:'Finalized',snapshot:structuredClone(submitted.snapshot)}]}
}
