import { createContext, useContext, useState } from 'react'
import { accountName, demoAccountIds, hasPermission, mayViewVisit } from '../features/auth/auth-data'
import type { AccountSummary, UserRole } from '../features/auth/auth-data'
import { monitoredVisits, withVisitorEntryClock } from '../features/visitors/visitor-data'
import { projectOperationalActivity } from '../features/dashboard/operational-activity'
import { ownIncidentReports } from '../features/incidents/incident-data'
import { reportPacket } from '../features/incidents/incident-workflow'
import { visibleLostFoundItems } from '../features/lost-found/item-matching'
import { ownFinalizedDutySchedules, finalizedDutySchedules } from '../features/personnel/deployment'
import { initialRecords } from './initial-records'
import { createStoreCommands, initialStoreState, operationalSession } from './store-commands'
import { useCampusMinute } from '../shared/hooks/useCampusDate'

export function useStoreValue(){
  const [state,setState]=useState(()=>initialStoreState(initialRecords))
  // Commands share the latest in-memory snapshot, including between batched React renders.
  const [commands]=useState(()=>{
    let latest=state
    return createStoreCommands(()=>latest,next=>{
      latest=next
      setState(next)
    })
  })
  const {auth,visitor,activities,...records}=state
  const {at:campusNow}=useCampusMinute()
  const {actor:currentUser,duty,gate}=operationalSession(state,campusNow)
  const sessionKey=currentUser?state.auth.sessionKey:null
  const gateDutyId=gate&&duty?.id
  const actions=commands.forSession(sessionKey)
  const visits=(hasPermission(currentUser,'visitors.identity.lookup.all')?visitor.visits:visitor.visits.filter(visit=>mayViewVisit(currentUser,visit))).map(withVisitorEntryClock)
  const monitored=monitoredVisits(currentUser,visitor.visits)
  const fullPersonnel=hasPermission(currentUser,'personnel.private.read')
  const workPersonnel=hasPermission(currentUser,'personnel.read')||hasPermission(currentUser,'schedule.draft.read')
  const deployment=hasPermission(currentUser,'deployment.read')
  const ownDuties=hasPermission(currentUser,'dashboard.ownDuties')
  const finalized=deployment||workPersonnel||ownDuties?finalizedDutySchedules(records.weeklyDrafts):{schedules:[],unavailable:false}
  const readItems=hasPermission(currentUser,'lostFound.read')
  const readRelease=hasPermission(currentUser,'lostFound.release')
  const items=visibleLostFoundItems(currentUser,records.items)
  const itemDocuments=readItems?records.itemDocuments.filter(document=>readRelease||document.template!=='turnover'):[]
  const operationalActivity=projectOperationalActivity(currentUser,{...records,visits:visitor.visits,items,itemDocuments,activities:[...auth.activities,...activities]})
  const visibleVisits=[...visits,...monitored]
  const visitorPeople=new Set(visibleVisits.flatMap(visit=>[visit.entryGuardId,visit.exitGuardId,...(visit.entryAssignment?.personIds??[]),...(visit.exitAssignment?.personIds??[])]))
  const visitorActors=new Set(visibleVisits.flatMap(visit=>[visit.entryActorId,visit.exitActorId]))
  const myIncidentReports=ownIncidentReports(currentUser,records.incidents).map(report=>({...report,
    supplements:structuredClone(records.incidentCases[report.id]?.entries.filter(entry=>
      entry.kind==='Guard supplement'&&entry.actor.personId===currentUser?.personId)??[])}))
  const mayReadIncidents=hasPermission(currentUser,'incidents.read')
  const reportPackets=hasPermission(currentUser,'incidents.prepareFormalReport')?structuredClone(records.incidents.flatMap(incident=>{
    const packet=reportPacket(currentUser,incident,records.incidentCases[incident.id])
    return packet?[packet]:[]
  })):[]
  const people=fullPersonnel?records.people:records.people
    .filter(person=>workPersonnel||person.id===currentUser?.personId)
    .map(({id,uncId,name,position,status,photo,designation,organizationalResponsibility})=>({id,uncId,name,position,status,photo,designation,organizationalResponsibility,contact:''}))
  const accounts=hasPermission(currentUser,'accounts.manage')?auth.accounts.map(({id,role,personId,enabled,gates,prepareFormalReport}):AccountSummary=>
    ({id,role,personId,enabled,gates:[...gates],prepareFormalReport})):[]
  const demoRoles=auth.demoMode?(Object.keys(demoAccountIds) as UserRole[]).filter(role=>auth.accounts.some(account=>account.id===demoAccountIds[role])):[]
  return {...actions,enterDemo:commands.enterDemo,signIn:commands.signIn,sessionKey,currentUser,people,accounts,demoRoles,authResult:auth.result,demoMode:auth.demoMode,
    bootstrapStatus:initialRecords.bootstrapStatus,visits,gateDutyId,campusNow,currentDuty:ownDuties?duty:undefined,
    monitoredVisits:monitored,
    visitorProfiles:hasPermission(currentUser,'visitors.identity.lookup.all')?visitor.profiles:[],
    visitorResult:currentUser?.role==='Security Head'||(gateDutyId&&visitor.result?.dutyId===gateDutyId)?visitor.result:null,
    visitorActorName:(id:string)=>accountName(actions.isCurrentSession()&&visitorActors.has(id)?auth.accounts.find(account=>account.id===id):undefined,records.people),
    visitorPersonnelName:(id?:string)=>actions.isCurrentSession()&&visitorPeople.has(id)?records.people.find(person=>person.id===id)?.name??'Not Recorded':'Not Recorded',
    activities:hasPermission(currentUser,'personnel.activity.read')?[...auth.activities,...activities]:[],
    operationalActivity,
    assignments:deployment?records.assignments:ownDuties?records.assignments.filter(row=>row.personId===currentUser?.personId):[],
    weeklyDrafts:hasPermission(currentUser,'schedule.draft.read')?structuredClone(records.weeklyDrafts):[],
    reassignments:hasPermission(currentUser,'reassignment.request')||hasPermission(currentUser,'reassignment.approve')
      ?structuredClone(records.reassignments):[],
    finalizedSchedules:structuredClone(deployment||workPersonnel?finalized.schedules:ownDuties&&currentUser?
      ownFinalizedDutySchedules(finalized.schedules,currentUser.personId):[]),
    finalizedUnavailable:(deployment||workPersonnel)&&finalized.unavailable,
    incidents:mayReadIncidents?records.incidents:[],
    incidentCases:mayReadIncidents?structuredClone(records.incidentCases):{},
    reportPackets,
    myIncidentReports,
    items,itemDocuments,
  }
}
export const DemoContext=createContext<ReturnType<typeof useStoreValue>|null>(null)

export function useDemo(){const value=useContext(DemoContext);if(!value)throw new Error('DemoProvider missing');return value}
