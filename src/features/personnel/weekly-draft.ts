import type { Person } from '../../data/data.ts'
import { isReportDate } from '../reporting/reporting.ts'
import { weeklyDuties } from './weekly-duty-template.ts'

export type DutySelection = Pick<Person,'id'|'name'|'designation'>
export type WeeklyDraftDuty = (typeof weeklyDuties)[number] & {personnel?:DutySelection}
export type WeeklyPeriod = {start:string;end:string}
export const weeklyStatuses=['Draft','Finalized'] as const
export const weeklyDocumentCode='UNC-FM-SO-09'
export type WeeklyStatus=typeof weeklyStatuses[number]
export type WeeklySnapshot=WeeklyPeriod & {duties:WeeklyDraftDuty[];controlNumber:typeof weeklyDocumentCode}
type LegacyWeeklyHistoryEntry={revision:number;at:string;actor:{accountId:string;personId:string;name:string}}&(
  |{status:'Pending Approval';snapshot:WeeklySnapshot}
  |{status:'Returned for Revision';reason:string}
  |{status:'Published';snapshot:WeeklySnapshot;acknowledgedVacancies:number[]})
type Finalization={revision:number;at:string;actor:{accountId:string;personId:string;name:string};snapshot:WeeklySnapshot}
export type WeeklyDraft = WeeklyPeriod & {id:string;updatedAt:string;duties:WeeklyDraftDuty[];status?:WeeklyStatus;revision?:number;history?:LegacyWeeklyHistoryEntry[];finalization?:Finalization}
export type WeeklyDraftInput=Pick<WeeklyDraft,'id'|'start'|'end'|'duties'> & {expectedRevision?:number}
export type StoredWeeklyDraft=Omit<WeeklyDraft,'status'>&{status?:WeeklyStatus|LegacyWeeklyHistoryEntry['status']}
export function migrateWeeklyDraft({status,...record}:StoredWeeklyDraft):WeeklyDraft{
  if(status==='Published'){
    const previous=record.history?.findLast(entry=>entry.status==='Published')
    const snapshot=previous?.snapshot
    const usable=validWeeklySnapshot(snapshot)
    const period=usable?{start:usable.start,end:usable.end}:{}
    const duties=usable?.duties??record.duties
    return {...record,...period,duties,status:'Finalized',
      finalization:previous?{revision:previous.revision,at:previous.at,actor:previous.actor,snapshot:previous.snapshot}:undefined}
  }
  return {...record,status:status==='Finalized'?'Finalized':'Draft'}
}
export const weeklyStatus=(draft:WeeklyDraft)=>draft.status??'Draft'
export const weeklyEditable=(draft:WeeklyDraft)=>weeklyStatus(draft)==='Draft'

export function snapshotWeeklySchedule({start,end,duties}:WeeklyDraft):WeeklySnapshot{
  return structuredClone({start,end,duties,controlNumber:weeklyDocumentCode})
}

export function validWeeklyPeriod(period:WeeklyPeriod){
  return isReportDate(period.start)&&isReportDate(period.end)&&period.start<=period.end
}

export function validWeeklySnapshot(snapshot?:WeeklySnapshot){
  if(snapshot&&validWeeklyPeriod(snapshot)&&snapshot.controlNumber===weeklyDocumentCode&&
    Array.isArray(snapshot.duties)&&snapshot.duties.length===weeklyDuties.length&&weeklyDuties.every((duty,index)=>{
      const row=snapshot.duties[index]
      return row?.number===duty.number&&row.start===duty.start&&row.end===duty.end
    }))return snapshot
}

export function overlappingDrafts(drafts:readonly WeeklyDraft[],period:WeeklyPeriod,editingId?:string){
  return validWeeklyPeriod(period)?drafts.filter(draft=>draft.id!==editingId&&draft.start<=period.end&&period.start<=draft.end):[]
}

export function previousWeeklyDraft(drafts:readonly WeeklyDraft[],start:string,editingId?:string){
  if(!isReportDate(start))return
  return drafts.filter(draft=>draft.id!==editingId&&draft.end<start&&(weeklyEditable(draft)||validWeeklySnapshot(draft.finalization?.snapshot)))
    .sort((a,b)=>b.end.localeCompare(a.end)||b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id))[0]
}

export function copyWeeklySelections(source:WeeklyDraft,people:ReadonlyMap<string,Pick<Person,'id'|'name'|'designation'|'status'>>){
  const selections:Record<number,DutySelection>={},skipped:Record<number,string>={}
  const sourceByNumber=new Map(source.duties.map(duty=>[duty.number,duty.personnel]))
  for(const {number} of weeklyDuties){
    const selection=sourceByNumber.get(number)
    if(!selection)continue
    const person=people.get(selection.id)
    if(person?.status==='Active')selections[number]={id:person.id,name:person.name,designation:person.designation}
    else skipped[number]=selection.name
  }
  return {selections,skipped}
}

const minutesPerDay=1440
const dayNumber=(date:string)=>Date.parse(date+'T00:00:00Z')/86_400_000
const timeMinutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3))

export function weeklyAssignmentConflicts(period:WeeklyPeriod,duties:readonly WeeklyDraftDuty[],drafts:readonly WeeklyDraft[],editingId?:string){
  const internal:{first:WeeklyDraftDuty;second:WeeklyDraftDuty}[]=[]
  const between:{first:WeeklyDraftDuty;second:WeeklyDraftDuty;draft:WeeklyDraft}[]=[]
  if(!validWeeklyPeriod(period))return {internal,between}
  const start=dayNumber(period.start),end=dayNumber(period.end)
  function compare(otherPeriod:WeeklyPeriod,otherDuties:readonly WeeklyDraftDuty[],otherDraft?:WeeklyDraft){
    const otherStart=dayNumber(otherPeriod.start),otherEnd=dayNumber(otherPeriod.end)
    // A duty can overlap a duty starting on the same date or one date either side.
    const offsets=[-1,0,1].filter(offset=>start+offset<=otherEnd&&otherStart<=end+offset)
    if(!offsets.length)return
    for(const [index,first] of duties.entries()){
      if(!first.personnel)continue
      const firstStart=timeMinutes(first.start)
      const firstEnd=timeMinutes(first.end)+(first.end<first.start?minutesPerDay:0)
      for(const second of otherDraft?otherDuties:otherDuties.slice(index+1)){
        if(first.personnel.id!==second.personnel?.id)continue
        const secondStart=timeMinutes(second.start)
        const secondEnd=timeMinutes(second.end)+(second.end<second.start?minutesPerDay:0)
        if(offsets.some(offset=>firstStart<secondEnd+offset*minutesPerDay&&secondStart+offset*minutesPerDay<firstEnd)){
          if(otherDraft)between.push({first,second,draft:otherDraft})
          else internal.push({first,second})
        }
      }
    }
  }
  compare(period,duties)
  for(const draft of drafts)if(draft.id!==editingId)compare(draft,draft.duties,draft)
  return {internal,between}
}

export function weeklyFinalizationIssues(schedule:WeeklyPeriod&{duties:readonly WeeklyDraftDuty[]},id:string,drafts:readonly WeeklyDraft[],people:readonly Pick<Person,'id'|'status'>[]){
  const finalized=drafts.filter(row=>weeklyStatus(row)==='Finalized').map(row=>({...row,...validWeeklySnapshot(row.finalization?.snapshot)}))
  const active=new Set(people.filter(person=>person.status==='Active').map(person=>person.id))
  const unavailable=schedule.duties.filter(duty=>duty.personnel&&!active.has(duty.personnel.id))
  const vacancies=schedule.duties.filter(duty=>!duty.personnel)
  const coverageOverlaps=overlappingDrafts(finalized,schedule,id)
  const conflicts=weeklyAssignmentConflicts(schedule,schedule.duties,finalized,id)
  const blocked=!validWeeklyPeriod(schedule)||!!(unavailable.length||coverageOverlaps.length||conflicts.internal.length||conflicts.between.length)
  return {blocked,unavailable,vacancies,coverageOverlaps,conflicts}
}

export function canonicalWeeklyDraft(draft:WeeklyDraftInput,previous:WeeklyDraft|undefined,people:readonly Person[],updatedAt:string):WeeklyDraft|undefined{
  if(!Array.isArray(draft.duties)||draft.duties.length!==weeklyDuties.length)return
  const inputs=new Map(draft.duties.map(duty=>[duty?.number,duty]))
  const priorSelections=new Map(previous?.duties.map(duty=>[duty.number,duty.personnel]))
  const active=new Map(people.filter(person=>person.status==='Active').map(person=>[person.id,person]))
  const duties:WeeklyDraftDuty[]=[]
  for(const duty of weeklyDuties){
    const input=inputs.get(duty.number)
    if(!input)return
    const prior=priorSelections.get(duty.number)
    const selection=input.personnel
    const person=selection&&(prior?.id===selection.id?prior:active.get(selection.id))
    if(selection!==undefined&&!person)return
    duties.push({...duty,...(person?{personnel:{id:person.id,name:person.name,designation:person.designation}}:{})})
  }
  return {id:draft.id,start:draft.start,end:draft.end,updatedAt,duties,status:previous?.status??'Draft',
    revision:(previous?.revision??0)+1,history:previous?.history??[]}
}
