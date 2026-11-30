import type { Person } from '../../data/data.ts'
import { isReportDate } from '../reporting/reporting.ts'
import { weeklyDuties } from './weekly-duty-template.ts'

export type DutySelection = Pick<Person,'id'|'name'|'designation'>
export type WeeklyDraftDuty = (typeof weeklyDuties)[number] & {personnel?:DutySelection}
export type WeeklyPeriod = {start:string;end:string}
export type WeeklyDraft = WeeklyPeriod & {id:string;updatedAt:string;duties:WeeklyDraftDuty[]}

export function validWeeklyPeriod(period:WeeklyPeriod){
  return isReportDate(period.start)&&isReportDate(period.end)&&period.start<=period.end
}

export function overlappingDrafts(drafts:readonly WeeklyDraft[],period:WeeklyPeriod,editingId?:string){
  return validWeeklyPeriod(period)?drafts.filter(draft=>draft.id!==editingId&&draft.start<=period.end&&period.start<=draft.end):[]
}

export function canonicalWeeklyDraft(draft:WeeklyDraft,previous:WeeklyDraft|undefined,people:readonly Person[],updatedAt:string):WeeklyDraft|undefined{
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
  return {id:draft.id,start:draft.start,end:draft.end,updatedAt,duties}
}
