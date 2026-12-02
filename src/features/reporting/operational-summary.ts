import { incidentReportingClock } from '../incidents/incident-data.ts'
import type { Incident, Item, Visit } from '../../data/data.ts'
import { admittedVisits } from '../visitors/visitor-data.ts'
import { itemMatchState } from '../lost-found/item-matching.ts'
import { weeklyDutyGroups } from '../personnel/weekly-duty-groups.ts'
import type { EffectiveDuty } from '../personnel/reassignment.ts'
import { isReportDate } from './reporting.ts'
import type { ReportRange } from './reporting.ts'

export function recordsInPeriod<T extends {id:string;date:string}>(records:readonly T[],{from,to}:ReportRange){
  return [...new Map(records.map(row=>[row.id,row])).values()].filter(row=>isReportDate(row.date)&&row.date>=from&&row.date<=to)
}

export function dutyPeriodSummary(rows:readonly EffectiveDuty[]){
  const key=(row:EffectiveDuty)=>JSON.stringify([row.scheduleId,row.date,row.duty.number])
  const windows=[...new Map(rows.map(row=>[JSON.stringify([key(row),row.startAt,row.endAt]),row])).values()]
  const assigned=windows.filter(row=>row.personnel)
  const byGroup=weeklyDutyGroups.map(group=>({name:group.name,value:assigned.filter(row=>group.slots.includes(row.duty.number)).length}))
  return {slots:new Set(windows.map(key)).size,assigned:assigned.length,vacant:windows.length-assigned.length,
    personnel:new Set(assigned.map(row=>row.personnel?.id)).size,byGroup}
}

export function operationalPeriod(records:{visits:Visit[];incidents:Incident[];items:Item[]},range:ReportRange|null,duties:readonly EffectiveDuty[]){
  const visits=range?admittedVisits(records.visits,range.from,range.to).filter(visit=>isReportDate(visit.date)):[]
  const incidents=range?recordsInPeriod(records.incidents.map(incident=>({
    id:incident.id,date:incidentReportingClock(incident).date,incident,
  })),range).map(row=>row.incident):[]
  const items=range?recordsInPeriod(records.items,range):[]
  return {visits,incidents,items,coverage:dutyPeriodSummary(duties),
    vehicleEntries:visits.filter(row=>row.vehicle&&row.vehicle!=='No').length,
    openIncidents:incidents.filter(row=>row.status==='Open').length,
    resolvedIncidents:incidents.filter(row=>row.status==='Resolved').length,
    possibleMatches:items.filter(row=>itemMatchState(records.items,row)==='Possible Match').length,
    returnedItems:items.filter(row=>row.status==='Returned').length}
}
