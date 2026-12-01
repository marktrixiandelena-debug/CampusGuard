import type { Incident, InitialIncidentFacts } from '../../data/data.ts'
import { isReportDate } from '../reporting/reporting.ts'
import { hasPermission } from '../auth/auth-data.ts'
import type { SessionUser } from '../auth/auth-data.ts'

export const incidentTypes=['Disturbance','Protection-Related','Suspected Theft','Unauthorized Access','Parking-Related','Bullying']
export const situationStatuses=['Open','Being Monitored','Resolved']

export function readIncidentFacts(data:FormData):InitialIncidentFacts{
  const value=(name:string)=>String(data.get(name)??'').trim()
  const [date='',time='']=value('datetime').split('T')
  return {type:value('type'),date,time,location:value('location'),people:value('people'),description:value('description'),
    observations:value('observations'),actions:value('actions'),evidence:value('evidence')}
}

export function validIncidentFacts(fields:InitialIncidentFacts){
  return !!fields.location.trim()&&!!fields.description.trim()&&incidentTypes.includes(fields.type)&&
    isReportDate(fields.date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.time)
}

export function ownIncidentReports(actor:SessionUser|null,incidents:readonly Incident[]){
  if(!actor||!hasPermission(actor,'incidents.own.read'))return []
  return incidents.flatMap(({id,status,initialSubmission})=>initialSubmission?.authorPersonId===actor.personId?
    [{id,status,reporterName:initialSubmission.reporterName,submittedAt:initialSubmission.submittedAt,
      facts:{...initialSubmission.facts},duty:initialSubmission.attribution?.duty}]:[])
}
