import type { Person } from '../../data/data.ts'
import { isReportDate } from '../reporting/reporting.ts'
import { campusDateTime } from '../visitors/visitor-data.ts'
import { ownFinalizedDutySchedules, finalizedDuties } from './deployment.ts'
import type { FinalizedDuty, FinalizedDutySchedule } from './deployment.ts'
import type { DutySelection } from './weekly-draft.ts'
import { formatDutyTour } from './weekly-duty-template.ts'

type Actor = {accountId:string;personId:string;name:string}
export type TimeWindow = {startAt:number;endAt:number}
export type DutyReference = Pick<FinalizedDuty,'id'|'scheduleId'|'date'> & {number:number;name:string}
type Decision = {at:number;actor:Actor} & (
  {kind:'approve';personnel:DutySelection} | {kind:'reject'|'cancel';reason:string})
export type Reassignment = TimeWindow & {
  id:string; personnel:DutySelection; source:DutyReference; destination:DutyReference; reason:string
  requestedAt:number; requestedBy:Actor; decisions:readonly Decision[]
}
export type ReassignmentRequest = TimeWindow & {sourceId:string;destinationId:string;date:string;reason:string}
export type ReassignmentChange = ({kind:'request'} & ReassignmentRequest) |
  {kind:'approve';id:string;acknowledgeVacancy:boolean} | {kind:'reject'|'cancel';id:string;reason:string}
export type EffectiveDuty = FinalizedDuty & TimeWindow & {
  personnel:DutySelection|undefined; reassignment?:{id:string;kind:'source'|'destination'}
}
type DutyQuery = {at?:number;personId?:string;limit?:number}

export function campusInstant(date:string,time:string){
  return isReportDate(date)&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)
    ?Date.parse(date+'T'+time+'+08:00'):NaN
}
export function coverageInstant(date:string,time:string,exact?:string|null){
  const base=campusInstant(date,time)
  const parsed=exact?Date.parse(exact):NaN
  const precision=time.length===5?60_000:1000
  return Math.floor(parsed/precision)===base/precision?parsed:base
}
export const dutyWindow=(row:FinalizedDuty):TimeWindow=>({
  startAt:campusInstant(row.date,row.duty.start),endAt:campusInstant(row.endDate,row.duty.end),
})
export const windowsOverlap=(a:TimeWindow,b:TimeWindow)=>a.startAt<b.endAt&&b.startAt<a.endAt
const dutyRef=(row:FinalizedDuty):DutyReference=>
  ({id:row.id,scheduleId:row.scheduleId,date:row.date,number:row.duty.number,name:row.duty.name})

function approvedWindow(record:Reassignment){
  const approval=record.decisions.find(event=>event.kind==='approve')
  if(!approval)return
  const cancellation=record.decisions.find(event=>event.kind==='cancel')
  const window={startAt:Math.max(record.startAt,approval.at),endAt:Math.min(record.endAt,cancellation?.at??Infinity)}
  if(window.startAt<window.endAt)return {...window,personnel:approval.personnel}
}

export function reassignmentStatus(record:Reassignment,at:number){
  const latest=record.decisions.at(-1)?.kind
  if(latest==='reject')return 'Rejected'
  if(latest==='cancel')return 'Cancelled'
  if(at>=record.endAt)return 'Expired'
  if(latest==='approve')return at>=Math.max(record.startAt,record.decisions[0].at)?'Active':'Approved'
  return 'Pending Approval'
}

type ReassignmentInputs={
  schedules:readonly FinalizedDutySchedule[]; reassignmentRecords:readonly Reassignment[]; people:readonly Person[]
}
export function validateReassignment(request:Omit<ReassignmentRequest,'reason'>,{schedules,reassignmentRecords,people}:ReassignmentInputs,now:number){
  if(![request.startAt,request.endAt].every(at=>Number.isSafeInteger(at)&&Number.isFinite(new Date(at).getTime()))||
    request.startAt>=request.endAt)
    return 'Enter a valid start and end.'
  if(request.endAt<=now)return 'This reassignment window has expired.'
  if(!isReportDate(request.date))return 'Select a valid campus date.'
  const date=campusDateTime(new Date(request.startAt)).date
  const endDate=campusDateTime(new Date(request.endAt-1)).date
  if(request.date!==date&&request.date!==endDate)return 'Select a date touched by the reassignment window.'
  if(request.endAt-request.startAt>24*60*60*1000)return 'The reassignment must fit within both selected duties.'
  const duties=finalizedDuties(schedules,date,endDate)
  const source=duties.find(row=>row.id===request.sourceId)
  const destination=duties.find(row=>row.id===request.destinationId)
  if(!source||!destination||source.id===destination.id)return 'Select two different Finalized duty occurrences.'
  const contains=(row:FinalizedDuty)=>{
    const window=dutyWindow(row)
    return window.startAt<=request.startAt&&request.endAt<=window.endAt
  }
  if(!contains(source)||!contains(destination))return 'The entire window must fit within both duties.'
  const person=people.find(person=>person.id===source.duty.personnel?.id)
  if(person?.status!=='Active')return 'The original duty must have an active assignee.'
  if(people.some(person=>person.id===destination.duty.personnel?.id&&person.status==='Active'))
    return 'The destination already has an active assignee.'
  const remaining={startAt:Math.max(request.startAt,now),endAt:request.endAt}
  if(duties.some(row=>row.id!==source.id&&row.duty.personnel?.id===person.id&&windowsOverlap(dutyWindow(row),remaining)))
    return 'The person has another Finalized duty during this window.'
  const refs=new Set([source.id,destination.id])
  if(reassignmentRecords.some(record=>{
    const approved=approvedWindow(record)
    return approved&&windowsOverlap(approved,remaining)&&
      (record.personnel.id===person.id||refs.has(record.source.id)||refs.has(record.destination.id))
  }))return 'An approved reassignment already uses this person or duty during the window.'
  return {source:dutyRef(source),destination:dutyRef(destination),personnel:{id:person.id,name:person.name,designation:person.designation}}
}

export function effectiveDutyWindows(schedules:readonly FinalizedDutySchedule[],reassignments:readonly Reassignment[],from:string,to:string,
  {at,personId,limit=Infinity}:DutyQuery={}):EffectiveDuty[]{
  const dayStart=campusInstant(from,'00:00'),dayEnd=campusInstant(to,'23:59:59')+1000
  if(!Number.isFinite(dayStart)||!Number.isFinite(dayEnd)||dayStart>=dayEnd)return []
  const approved=reassignments.flatMap(record=>{
    const window=approvedWindow(record)
    return window?[{record,window}]:[]
  })
  const own=personId?ownFinalizedDutySchedules(schedules,personId):schedules
  const rows=finalizedDuties(own,from,to,'',limit+approved.length)
  if(personId){
    const ids=new Set(rows.map(row=>row.id))
    for(const {record,window} of approved){
      if(record.personnel.id!==personId||ids.has(record.destination.id)||!windowsOverlap(window,{startAt:dayStart,endAt:dayEnd}))continue
      const target=schedules.find(schedule=>schedule.id===record.destination.scheduleId)
      if(!target)continue
      const incoming=finalizedDuties([target],record.destination.date,record.destination.date)
        .find(row=>row.id===record.destination.id)
      if(incoming){rows.push(incoming);ids.add(incoming.id)}
    }
  }
  const result:EffectiveDuty[]=[]
  for(const row of rows){
    const {startAt,endAt}=dutyWindow(row)
    const overrides=approved.filter(({record,window})=>
      (row.id===record.source.id||row.id===record.destination.id)&&windowsOverlap(window,{startAt,endAt}))
      .sort((a,b)=>a.window.startAt-b.window.startAt)
    const add=(start:number,end:number,personnel:EffectiveDuty['personnel'],reassignment?:EffectiveDuty['reassignment'])=>{
      if(start>=end||!windowsOverlap({startAt:start,endAt:end},{startAt:dayStart,endAt:dayEnd})||
        (at!==undefined&&!(start<=at&&at<end))||(personId&&personnel?.id!==personId))return
      result.push({...row,id:start===startAt&&!reassignment?row.id:row.id+':'+start+(reassignment?':'+reassignment.id:''),
        startAt:start,endAt:end,personnel,reassignment})
    }
    let cursor=startAt
    for(const {record,window} of overrides){
      const start=Math.max(cursor,window.startAt),end=Math.min(endAt,window.endAt)
      add(cursor,start,row.duty.personnel)
      const kind=row.id===record.source.id?'source':'destination'
      add(start,end,kind==='source'?undefined:window.personnel,{id:record.id,kind})
      cursor=Math.max(cursor,end)
    }
    add(cursor,endAt,row.duty.personnel)
  }
  return result.sort((a,b)=>a.startAt-b.startAt||a.duty.number-b.duty.number||a.id.localeCompare(b.id)).slice(0,limit)
}

export function effectiveDutyTour(row:EffectiveDuty){
  const {startAt,endAt}=dutyWindow(row)
  if(row.startAt===startAt&&row.endAt===endAt)return formatDutyTour(row.duty)
  const label=(at:number)=>{
    const {time,seconds}=campusDateTime(new Date(at))
    return at%60_000===0?time:seconds
  }
  return label(row.startAt)+'–'+label(row.endAt)
}
