import { shiftReportDate } from '../reporting/reporting.ts'
import type { Person } from '../../data/data.ts'
import type { WeeklyDraft, WeeklyDraftDuty, WeeklyPeriod } from './weekly-draft.ts'
import { validWeeklyPeriod, validWeeklySnapshot, weeklyStatus } from './weekly-draft.ts'
import { securityGates } from '../auth/auth-data.ts'
import { weeklyDuties } from './weekly-duty-template.ts'

export type CampusPost = { id:string; name:string; legacyName?:string; pin?:{x:number;y:number} }
export type DutyPostLinks = Partial<Record<number,string[]>>

export const validDeploymentTime = (time:string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)

export type FinalizedDutySchedule=WeeklyPeriod&{id:string;duties:readonly WeeklyDraftDuty[]}
export type FinalizedDuty={id:string;scheduleId:string;date:string;endDate:string;duty:WeeklyDraftDuty}

export function finalizedDutySchedules(records:readonly WeeklyDraft[]){
  const finalized=records.filter(row=>weeklyStatus(row)==='Finalized')
  const schedules=finalized.flatMap(({id,finalization})=>{
    const snapshot=validWeeklySnapshot(finalization?.snapshot)
    if(!snapshot)return []
    const {start,end,duties}=snapshot
    return [{id,start,end,duties}]
  })
  return {schedules,unavailable:schedules.length!==finalized.length}
}

export function effectiveFinalizedDuty(records:readonly WeeklyDraft[],personId:string,{date,time}:{date:string;time:string}){
  const {schedules}=finalizedDutySchedules(records)
  const active=finalizedDuties(ownFinalizedDutySchedules(schedules,personId),date,date,time)
  return active.length===1?active[0]:undefined
}

export function rfidEntranceGate(duty:WeeklyDraftDuty){
  const index=({3:0,4:0,10:1,11:1} as Record<number,number>)[duty.number]
  const fixed=weeklyDuties[duty.number-1]
  if(index===undefined||!fixed||duty.description!==fixed.description||duty.start!==fixed.start||duty.end!==fixed.end)return
  return securityGates[index]
}

export function ownFinalizedDutySchedules(schedules:readonly FinalizedDutySchedule[],personId:string){
  return schedules.flatMap(({id,start,end,duties})=>{
    const own=duties.filter(duty=>duty.personnel?.id===personId)
    return own.length?[{id,start,end,duties:own}]:[]
  })
}

export function finalizedDuties(schedules:readonly FinalizedDutySchedule[],from:string,to:string,time='',limit=Infinity){
  if(!validWeeklyPeriod({start:from,end:to})||(time&&(!validDeploymentTime(time)||from!==to)))return []
  const results:FinalizedDuty[]=[]
  const previous=shiftReportDate(from,-1)
  for(const schedule of schedules){
    const first=schedule.start>previous?schedule.start:previous
    const last=schedule.end<to?schedule.end:to
    const sorted=[...schedule.duties].sort((a,b)=>a.start.localeCompare(b.start)||a.number-b.number)
    if(!sorted.length)continue
    let count=0
    for(let date=first;date<=last&&count<limit;date=shiftReportDate(date,1)){
      for(const duty of sorted){
        const overnight=duty.end<duty.start
        const endDate=overnight?shiftReportDate(date,1):date
        if(endDate<from)continue
        if(time&&(date+'T'+duty.start>from+'T'+time||endDate+'T'+duty.end<=from+'T'+time))continue
        results.push({id:`${schedule.id}:${date}:${duty.number}`,scheduleId:schedule.id,date,endDate,duty})
        if(++count>=limit)break
      }
      if(date===last)break
    }
  }
  return results.sort((a,b)=>a.date.localeCompare(b.date)||a.duty.start.localeCompare(b.duty.start)||a.duty.number-b.duty.number||a.id.localeCompare(b.id)).slice(0,limit)
}

export function finalizedDutyCounts(rows:readonly (FinalizedDuty&{personnel?:WeeklyDraftDuty['personnel']})[],people:readonly Pick<Person,'id'|'status'>[],historical=false){
  const active=new Set(people.filter(person=>person.status==='Active').map(person=>person.id))
  const unique=[...new Map(rows.map(row=>[row.id,row])).values()]
  const assignedIds=unique.flatMap(row=>{
    const assignee='personnel' in row?row.personnel:row.duty.personnel
    return assignee?[assignee.id]:[]
  })
  const staff=historical?assignedIds:assignedIds.filter(id=>active.has(id))
  return {staff:new Set(staff).size,assigned:assignedIds.length,vacant:unique.length-assignedIds.length,unavailable:assignedIds.length-staff.length}
}

export function finalizedCoverage(schedules:readonly FinalizedDutySchedule[],date:string,time:string,people:readonly Pick<Person,'id'|'status'>[]){
  return {today:finalizedDutyCounts(finalizedDuties(schedules,date,date),people),
    now:finalizedDutyCounts(finalizedDuties(schedules,date,date,time),people)}
}
