import { createContext, useContext, useState } from 'react'
import { accountName, demoAccountIds, hasPermission, mayViewVisit } from '../features/auth/auth-data'
import type { AccountSummary, UserRole } from '../features/auth/auth-data'
import { monitoredVisits } from '../features/visitors/visitor-data'
import { getGuardActivity } from '../features/dashboard/guard-activity'
import { ownIncidentReports } from '../features/incidents/incident-data'
import { visibleLostFoundItems } from '../features/lost-found/item-matching'
import { ownPublishedDutySchedules, publishedDutySchedules } from '../features/personnel/deployment'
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
  const visits=hasPermission(currentUser,'visitors.identity.lookup.all')?visitor.visits:visitor.visits.filter(visit=>mayViewVisit(currentUser,visit))
  const fullPersonnel=hasPermission(currentUser,'personnel.private.read')
  const workPersonnel=hasPermission(currentUser,'personnel.read')||hasPermission(currentUser,'schedule.draft.read')
  const deployment=hasPermission(currentUser,'deployment.read')
  const ownDuties=hasPermission(currentUser,'dashboard.ownDuties')
  const published=deployment||workPersonnel||ownDuties?publishedDutySchedules(records.weeklyDrafts):{schedules:[],unavailable:false}
  const readItems=hasPermission(currentUser,'lostFound.read')
  const readRelease=hasPermission(currentUser,'lostFound.release')
  const visitorPeople=new Set(visits.flatMap(visit=>[visit.entryGuardId,visit.exitGuardId,...(visit.entryAssignment?.personIds??[]),...(visit.exitAssignment?.personIds??[])]))
  const visitorActors=new Set(visits.flatMap(visit=>[visit.entryActorId,visit.exitActorId]))
  const myIncidentReports=ownIncidentReports(currentUser,records.incidents)
  const people=fullPersonnel?records.people:records.people
    .filter(person=>workPersonnel||person.id===currentUser?.personId)
    .map(({id,uncId,name,position,status,photo,designation,organizationalResponsibility})=>({id,uncId,name,position,status,photo,designation,organizationalResponsibility,contact:''}))
  const accounts=hasPermission(currentUser,'accounts.manage')?auth.accounts.map(({id,role,personId,enabled,gates,prepareFormalReport}):AccountSummary=>
    ({id,role,personId,enabled,gates:[...gates],prepareFormalReport})):[]
  const demoRoles=auth.demoMode?(Object.keys(demoAccountIds) as UserRole[]).filter(role=>auth.accounts.some(account=>account.id===demoAccountIds[role])):[]
  return {...actions,enterDemo:commands.enterDemo,signIn:commands.signIn,sessionKey,currentUser,people,accounts,demoRoles,authResult:auth.result,demoMode:auth.demoMode,
    bootstrapStatus:initialRecords.bootstrapStatus,visits,gateDutyId,campusNow,
    monitoredVisits:monitoredVisits(currentUser,visitor.visits),
    visitorProfiles:hasPermission(currentUser,'visitors.identity.lookup.all')?visitor.profiles:[],
    visitorResult:currentUser?.role==='Security Head'||(gateDutyId&&visitor.result?.dutyId===gateDutyId)?visitor.result:null,
    visitorActorName:(id:string)=>accountName(actions.isCurrentSession()&&visitorActors.has(id)?auth.accounts.find(account=>account.id===id):undefined,records.people),
    visitorPersonnelName:(id?:string)=>actions.isCurrentSession()&&visitorPeople.has(id)?records.people.find(person=>person.id===id)?.name??'Not Recorded':'Not Recorded',
    activities:hasPermission(currentUser,'personnel.activity.read')?[...auth.activities,...activities]:[],
    assignments:deployment?records.assignments:ownDuties?records.assignments.filter(row=>row.personId===currentUser?.personId):[],
    posts:deployment?records.posts:[],mapPhoto:deployment?records.mapPhoto:undefined,dutyPostLinks:deployment?records.dutyPostLinks:{},rosterStates:deployment?records.rosterStates:{},
    weeklyDrafts:hasPermission(currentUser,'schedule.draft.read')?structuredClone(records.weeklyDrafts):[],
    reassignments:hasPermission(currentUser,'reassignment.request')||hasPermission(currentUser,'reassignment.approve')
      ?structuredClone(records.reassignments):[],
    publishedSchedules:structuredClone(deployment||workPersonnel?published.schedules:ownDuties&&currentUser?
      ownPublishedDutySchedules(published.schedules,currentUser.personId):[]),
    publishedUnavailable:(deployment||workPersonnel)&&published.unavailable,
    incidents:hasPermission(currentUser,'incidents.read')?records.incidents:[],
    myIncidentReports,
    guardActivity:currentUser?.role==='Security Guard'?getGuardActivity(currentUser,myIncidentReports,visitor.visits):[],
    items:visibleLostFoundItems(currentUser,records.items),
    itemDocuments:readItems?records.itemDocuments.filter(document=>readRelease||document.template!=='turnover'):[],
  }
}
export const DemoContext=createContext<ReturnType<typeof useStoreValue>|null>(null)

export function useDemo(){const value=useContext(DemoContext);if(!value)throw new Error('DemoProvider missing');return value}
