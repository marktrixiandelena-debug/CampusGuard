import type { Visit } from '../../data/data.ts'
import type { SessionUser } from '../auth/auth-data.ts'

type GuardEvent={key:string;reference:string;label:string;at:string;gate?:string}

export function getGuardActivity(user:SessionUser,reports:readonly {id:string;submittedAt:string}[],visits:readonly Visit[]){
  const events:GuardEvent[]=reports.map(report=>({key:'incident:'+report.id,reference:report.id,label:'Incident submitted',at:report.submittedAt}))
  const own=(accountId?:string,personId?:string)=>accountId?accountId===user.accountId:personId===user.personId
  for(const visit of visits){
    if(visit.outcome==='Entered'&&own(visit.entryActorId,visit.entryGuardId))
      events.push({key:'entry:'+visit.id,reference:visit.id,label:'Visitor checked in',at:visit.entryAt||`${visit.date}T${visit.time}+08:00`,gate:visit.gate})
    if(visit.exitAt&&own(visit.exitActorId,visit.exitGuardId))
      events.push({key:'exit:'+visit.id,reference:visit.id,label:'Visitor checked out',at:visit.exitAt,gate:visit.exitGate})
  }
  return events.filter(event=>Number.isFinite(Date.parse(event.at)))
    .sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.key.localeCompare(b.key))
}
