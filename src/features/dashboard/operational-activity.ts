import type { Activity, Incident, Item, Visit } from '../../data/data.ts'
import { canAccessPath, hasPermission, mayViewVisit } from '../auth/auth-data.ts'
import type { SessionUser } from '../auth/auth-data.ts'
import { mayPrepareIncident } from '../incidents/incident-workflow.ts'
import type { IncidentCases } from '../incidents/incident-workflow.ts'
import type { ItemDocument } from '../lost-found/item-documents.ts'
import type { WeeklyDraft } from '../personnel/weekly-draft.ts'
import { isReportDate } from '../reporting/reporting.ts'
import { campusDateTime, recordedInstant } from '../visitors/visitor-data.ts'

export type ActivityRow = Activity & {
  category:'Visitor transactions'|'Incident activity'|'Lost & Found'|'Duty scheduling'|'Personnel changes'
  actorKey:string;reference?:string;href?:string
}
type Records = {
  activities:readonly Activity[]; visits:readonly Visit[]; incidents:readonly Incident[]; incidentCases:IncidentCases
  items:readonly Item[]; itemDocuments:readonly ItemDocument[]; weeklyDrafts:readonly WeeklyDraft[]
}
type Stamp = {accountId?:string;personId?:string;name?:string;at?:string}
const timePattern=/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/

function activityClock(at?:string,date?:string,time?:string){
  const timestamp=recordedInstant(at)
  if(Number.isFinite(timestamp)){
    const {date,seconds}=campusDateTime(new Date(timestamp))
    return {at,date,time:seconds}
  }
  const recordedDate=date&&isReportDate(date)?date:''
  return {date:recordedDate,time:recordedDate&&time&&timePattern.test(time)?time:undefined}
}
const recordLink=(path:string,id:string)=>path+'?'+new URLSearchParams({record:id,period:'All'})

export function projectOperationalActivity(actor:SessionUser|null,records:Records):ActivityRow[]{
  if(!actor)return []
  const head=hasPermission(actor,'personnel.activity.read')
  const rows:ActivityRow[]=[]
  const incidents=new Map(records.incidents.map(row=>[row.id,row]))
  const owns=(stamp:Stamp)=>stamp.accountId?stamp.accountId===actor.accountId:stamp.personId===actor.personId
  const add=(id:string,event:string,category:ActivityRow['category'],stamp:Stamp,
    {reference,href,detail='',date,time}:{reference?:string;href?:string;detail?:string;date?:string;time?:string}={})=>{
    if(!head&&!owns(stamp))return
    rows.push({id,event,category,reference,href:href&&canAccessPath(actor,href.split('?')[0])?href:undefined,
      detail,actorId:stamp.accountId,personId:stamp.personId,actor:stamp.name||'Name not recorded',
      actorKey:stamp.personId||stamp.accountId||stamp.name||'unrecorded',...activityClock(stamp.at,date,time)})
  }
  const formalAllowed=(id:string)=>head||mayPrepareIncident(actor,records.incidentCases[id])
  const formalHref=(id:string)=>recordLink(head?'/incidents':'/incident-reports',id)
  const scheduleHref=(id:string)=>'/personnel/duty-schedule/draft/'+encodeURIComponent(id)
  for(const row of records.activities){
    const target=row.target
    const stamp={accountId:row.actorId,personId:row.personId,name:row.actor,at:row.at}
    const clock={date:row.date,time:row.time}
    if(!target){
      if(head)add(row.id,row.event,'Personnel changes',stamp,{...clock,detail:row.detail})
      continue
    }
    const {kind,id}=target
    if(kind==='formal'&&formalAllowed(id))add(row.id,row.event,'Incident activity',stamp,{...clock,reference:id,href:formalHref(id)})
    if(kind==='incidents'&&head)add(row.id,row.event,'Incident activity',stamp,{...clock,reference:id,href:recordLink('/incidents',id)})
    if(kind==='items'&&hasPermission(actor,'lostFound.read'))add(row.id,row.event,'Lost & Found',stamp,{...clock,reference:id,href:recordLink('/lost-found',id)})
    if((kind==='schedule'||kind==='reassignment')&&hasPermission(actor,'schedule.draft.read'))
      add(row.id,row.event,'Duty scheduling',stamp,{...clock,reference:id,href:kind==='schedule'?scheduleHref(id):'/personnel/duty-schedule'})
  }
  for(const visit of records.visits){
    const href=mayViewVisit(actor,visit)?recordLink('/visitors',visit.id):undefined
    const entry=visit.entryAttribution??{accountId:visit.entryActorId,personId:visit.entryGuardId,at:visit.entryAt}
    const exit=visit.exitAttribution??{accountId:visit.exitActorId,personId:visit.exitGuardId,at:visit.exitAt}
    if(visit.outcome==='Entered'&&(entry.accountId||entry.personId))add('entry:'+visit.id,'Visitor Check-In','Visitor transactions',entry,
      {reference:visit.id,href,detail:visit.gate,date:visit.date,time:visit.time})
    if((visit.status==='Exited'||visit.exitAttribution||visit.exitAt)&&(exit.accountId||exit.personId))
      add('exit:'+visit.id,'Visitor Check-Out','Visitor transactions',exit,
        {reference:visit.id,href,detail:visit.exitGate??''})
  }
  for(const incident of records.incidents){
    const entry=incident.initialSubmission
    if(!entry)continue
    add('initial:'+incident.id,'Incident submitted','Incident activity',
      entry.attribution??{personId:entry.authorPersonId,name:entry.reporterName,at:entry.submittedAt},
      {reference:incident.id,href:recordLink(head?'/incidents':'/my-incidents',incident.id)})
  }
  for(const [id,record] of Object.entries(records.incidentCases)){
    if(!record)continue
    for(const entry of record.entries){
      if(entry.kind==='Guard supplement'&&(head||incidents.get(id)?.initialSubmission?.authorPersonId===actor.personId)){
        add(entry.id,'Incident supplement added','Incident activity',{...entry.actor,at:entry.at},
          {reference:id,href:recordLink(head?'/incidents':'/my-incidents',id)})
      }else if(head&&entry.kind!=='Guard supplement'){
        add(entry.id,entry.kind==='Referral'?'Incident referral recorded':entry.kind==='Follow-up'?'Incident follow-up added':entry.kind,
          'Incident activity',{...entry.actor,at:entry.at},{reference:id,href:recordLink('/incidents',id)})
      }
    }
    if(formalAllowed(id))for(const event of record.report?.history??[])
      add(event.id,'Formal report · '+event.kind,'Incident activity',{...event.actor,at:event.at},{reference:id,href:formalHref(id)})
  }
  if(hasPermission(actor,'lostFound.read')){
    for(const item of records.items){
      const includeRelease=hasPermission(actor,'lostFound.release')
      for(const [event,stamp] of [
        ['Ownership verified',item.verification],['Item recovery recorded',item.recovery],['Item released',includeRelease?item.release:undefined],
      ] as const){
        if(!stamp)continue
        add(event+':'+item.id,event,'Lost & Found',{accountId:stamp.actorId,name:stamp.actorName,at:stamp.at},
          {reference:item.id,href:recordLink('/lost-found',item.id)})
      }
    }
    for(const document of records.itemDocuments){
      if(document.template==='turnover')continue
      add('document:'+document.id,'Lost & Found document prepared','Lost & Found',
        {accountId:document.preparedBy.id,name:document.preparedBy.name,at:document.createdAt},
        {reference:document.itemId,href:recordLink('/lost-found',document.itemId)})
    }
  }
  return [...new Map(rows.map(row=>[row.id,row])).values()]
    .sort((a,b)=>b.date.localeCompare(a.date)||(b.time??'').localeCompare(a.time??'')||
      (b.at??'').localeCompare(a.at??'')||a.id.localeCompare(b.id))
}
