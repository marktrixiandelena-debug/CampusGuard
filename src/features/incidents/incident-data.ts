import { dateLabel } from '../../data/data.ts'
import { campusDateTime, recordedInstant } from '../visitors/visitor-data.ts'
import type { Incident, InitialIncidentFacts, StoredIncident } from '../../data/data.ts'
import { isReportDate } from '../reporting/reporting.ts'
import { hasPermission } from '../auth/auth-data.ts'
import type { SessionUser } from '../auth/auth-data.ts'

export const incidentTypes=['Disturbance','Protection-Related','Suspected Theft','Unauthorized Access','Parking-Related','Bullying']
export const situationStatuses=['Open','Resolved'] as const

export function normalizeIncident({status,...record}:StoredIncident):Incident{
  return status==='Being Monitored'?{...record,status:'Open',legacyStatus:status}:{...record,status}
}

export function readIncidentFacts(data:FormData):InitialIncidentFacts{
  const value=(name:string)=>String(data.get(name)??'').trim()
  const [date='',time='']=value('datetime').split('T')
  return {type:value('type'),date,time,location:value('location'),people:value('people'),description:value('description'),
    observations:value('observations'),actions:value('actions'),evidence:value('evidence')}
}

export function validIncidentFacts(fields:InitialIncidentFacts,previousType?:string){
  return !!fields.location.trim()&&!!fields.description.trim()&&(!fields.type||fields.type===previousType||incidentTypes.includes(fields.type))&&
    ((!fields.date&&!fields.time)||(isReportDate(fields.date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.time)))
}

export const incidentTypeLabel=(type:string)=>type||'Uncategorized'
export const incidentOccurrenceLabel=({date,time}:Pick<Incident,'date'|'time'>)=>
  isReportDate(date)?dateLabel(date)+(time?' ? '+time:''):'Unknown'
export function incidentReportingClock(incident:Incident){
  if(isReportDate(incident.date))return {date:incident.date,time:incident.time}
  const at=recordedInstant(incident.initialSubmission?.submittedAt)
  return Number.isFinite(at)?campusDateTime(new Date(at)):{date:'',time:''}
}

export function incidentSubmissionClock(incident:Incident){
  const at=recordedInstant(incident.initialSubmission?.submittedAt)
  return Number.isFinite(at)?{at,...campusDateTime(new Date(at))}:undefined
}

export function ownIncidentReports(actor:SessionUser|null,incidents:readonly Incident[]){
  if(!actor||!hasPermission(actor,'incidents.own.read'))return []
  return incidents.flatMap(({id,status,initialSubmission})=>initialSubmission?.authorPersonId===actor.personId?
    [{id,status,reporterName:initialSubmission.reporterName,submittedAt:initialSubmission.submittedAt,
      facts:{...initialSubmission.facts},duty:initialSubmission.attribution?.duty}]:[])
}
