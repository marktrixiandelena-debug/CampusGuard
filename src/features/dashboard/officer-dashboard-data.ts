import type { Item, Person } from '../../data/data.ts'
import { canVerify, isInCustody } from '../lost-found/item-matching.ts'
import type { WeeklyDraft } from '../personnel/weekly-draft.ts'
import { weeklyStatus } from '../personnel/weekly-draft.ts'
import { visitorGates, visitorSummary } from '../visitors/visitor-data.ts'
import type { MonitoredVisit } from '../visitors/visitor-data.ts'

type OfficerRecords={
  monitoredVisits:MonitoredVisit[]
  items:Item[]
  people:Pick<Person,'id'|'status'>[]
  weeklyDrafts:WeeklyDraft[]
}

export function getOfficerDashboard({monitoredVisits,items,people,weeklyDrafts}:OfficerRecords,today:string){
  const active=new Set(people.filter(person=>person.status==='Active').map(person=>person.id))
  const latest=(a:WeeklyDraft,b:WeeklyDraft)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id)
  const unpublished=weeklyDrafts.filter(draft=>weeklyStatus(draft)!=='Published')
  const current=unpublished.filter(draft=>draft.start<=today&&draft.end>=today).sort(latest)[0]
  const draft=current??unpublished.filter(draft=>draft.start>today)
    .sort((a,b)=>a.start.localeCompare(b.start)||latest(a,b))[0]
  const assigned=draft?.duties.filter(duty=>duty.personnel)??[]
  const recent=[
    ...monitoredVisits.map(({id,date,time,gate,entryAt,status,outcome})=>({
      id,date,time,source:gate,status:outcome==='Denied'?'Denied':status,path:'/visitors',
      timestamp:Date.parse(entryAt||`${date}T${time}+08:00`),
    })),
    ...items.map(({id,date,time,type,status})=>({
      id,date,time,source:`${type} report`,status,path:'/lost-found',
      timestamp:Date.parse(`${date}T${time}+08:00`),
    })),
  ].filter(row=>Number.isFinite(row.timestamp))
    .sort((a,b)=>b.timestamp-a.timestamp||a.id.localeCompare(b.id)).slice(0,5)

  return {
    visitors:visitorSummary(monitoredVisits,today),
    gates:visitorGates.map(gate=>({gate,...visitorSummary(monitoredVisits.filter(visit=>visit.gate===gate),today)})),
    custody:items.filter(isInCustody).length,
    pending:items.filter(canVerify).length,
    active:active.size,
    totalPeople:people.length,
    draftCount:unpublished.length,
    draft:draft&&{record:draft,current:!!current,assigned:assigned.length,
      vacant:draft.duties.length-assigned.length,
      unavailable:assigned.filter(duty=>duty.personnel&&!active.has(duty.personnel.id)).length},
    recent,
  }
}
