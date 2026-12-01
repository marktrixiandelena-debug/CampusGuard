import { locations, personnelDesignations, personnelResponsibilities } from '../data/data.ts'
import type { Activity, Assignment, Incident, InitialIncidentFacts, Item, OperationalAttribution, Person, Visit } from '../data/data.ts'
import { authReducer, canDeactivatePersonnel, canUseGate, hasPermission, resolveSession } from '../features/auth/auth-data.ts'
import type { AccountChange, AuthState, MockAccount, PinChange, SessionUser, UserRole } from '../features/auth/auth-data.ts'
import { campusDateTime, exactReturningProfiles, visitorReducer } from '../features/visitors/visitor-data.ts'
import type { CheckInInput, CheckOutInput, VisitorAction, VisitorProfile, VisitorState } from '../features/visitors/visitor-data.ts'
import { publishedDutySchedules, rfidEntranceGate } from '../features/personnel/deployment.ts'
import type { CampusPost, DutyPostLinks } from '../features/personnel/deployment.ts'
import { campusInstant, effectiveDutyWindows, reassignmentStatus, validateReassignment } from '../features/personnel/reassignment.ts'
import type { Reassignment, ReassignmentChange } from '../features/personnel/reassignment.ts'
import { canonicalWeeklyDraft, overlappingDrafts, snapshotWeeklySchedule, validWeeklyPeriod, weeklyApprovalIssues, weeklyEditable, weeklyStatus } from '../features/personnel/weekly-draft.ts'
import type { WeeklyDraft, WeeklyDraftInput, WeeklyTransition } from '../features/personnel/weekly-draft.ts'
import { weeklyDuties } from '../features/personnel/weekly-duty-template.ts'
import { canEditItem, changeItemRecords } from '../features/lost-found/item-matching.ts'
import type { ItemChange } from '../features/lost-found/item-matching.ts'
import { itemDocumentPrefill, itemDocumentTemplate, ordinaryItemDocumentId, recordItemRelease } from '../features/lost-found/item-documents.ts'
import type { ItemDocument, NewItemDocument } from '../features/lost-found/item-documents.ts'
import { buildItemRecord } from '../features/lost-found/item-intake.ts'
import type { ItemIntake } from '../features/lost-found/item-intake.ts'
import { situationStatuses, validIncidentFacts } from '../features/incidents/incident-data.ts'

type SeedRecords={
  people:Person[];incidents:Incident[];assignments:Assignment[];items:Item[];accounts:MockAccount[];
  activities:Activity[];visitorProfiles:VisitorProfile[];visits:Visit[];demoMode:boolean;weeklyDrafts?:WeeklyDraft[]
}

export function initialStoreState(records:SeedRecords){
  const auth:AuthState={accounts:records.accounts,sessionId:null,sessionKey:null,result:null,activities:[],demoMode:records.demoMode}
  const visitor:VisitorState={profiles:records.visitorProfiles,visits:records.visits,result:null}
  return {
    auth,visitor,people:records.people,incidents:records.incidents,assignments:records.assignments,items:records.items,
    itemDocuments:[] as ItemDocument[],weeklyDrafts:records.weeklyDrafts??[],reassignments:[] as Reassignment[],
    activities:records.activities,rosterStates:{} as Record<string,string>,
    posts:locations.map<CampusPost>((name,i)=>({id:`post-${i+1}`,name,legacyName:name})),
    dutyPostLinks:{} as DutyPostLinks,mapPhoto:undefined as string|undefined,
  }
}

type StoreState=ReturnType<typeof initialStoreState>
export type PersonnelProfile=Pick<Person,'uncId'|'name'|'position'|'contact'|'designation'|'organizationalResponsibility'>
export const personnelPositions=['Security Guard','Senior Security Personnel']
export const profileFields={uncId:'UNC ID Number',name:'Full name',contact:'Contact number',position:'Position',designation:'Designation',organizationalResponsibility:'Organizational responsibility'} as const
export const editableProfileKeys=Object.keys(profileFields) as (keyof PersonnelProfile)[]

type PersonnelChange=
  |{kind:'register';profile:PersonnelProfile;status:'Active'|'Inactive';photo?:string}
  |{kind:'edit';id:string;profile:PersonnelProfile}
  |{kind:'status';id:string;status:'Active'|'Inactive'}
  |{kind:'photo';id:string;photo?:string}

type MapChange=
  |{kind:'add';name:string}
  |{kind:'rename';id:string;name:string}
  |{kind:'pin';id:string;pin:NonNullable<CampusPost['pin']>}
  |{kind:'remove';id:string}
  |{kind:'photo';photo?:string}
  |{kind:'links';id:string;duties:number[]}

export const sessionFor=(state:StoreState)=>resolveSession(state.auth.accounts,state.auth.sessionId,state.people)
export const sessionKeyFor=(state:StoreState)=>sessionFor(state)?state.auth.sessionKey:null

export function operationalSession(state:StoreState,when:{date:string;time:string}|number,includeHeadDuty=false){
  const actor=sessionFor(state)
  const date=typeof when==='number'?campusDateTime(new Date(when)).date:when.date
  const at=typeof when==='number'?when:campusInstant(date,when.time)
  const active=actor&&(actor.role==='Security Guard'||includeHeadDuty)
    ?effectiveDutyWindows(publishedDutySchedules(state.weeklyDrafts).schedules,state.reassignments,date,date,{at,personId:actor.personId}):[]
  const duty=active.length===1?active[0]:undefined
  const gate=duty&&rfidEntranceGate(duty.duty)
  return {actor:actor?.role==='Security Guard'?{...actor,gates:gate?[gate]:[]}:actor,duty,gate}
}

function operationalAttribution(state:StoreState,{actor,duty,gate}:ReturnType<typeof operationalSession>,at:string):OperationalAttribution|undefined{
  if(!actor)return
  const {accountId,personId,name}=actor
  if(!duty)return Object.freeze({accountId,personId,name,at})
  const links=state.dutyPostLinks[duty.duty.number]
  const post=gate??(links?.length===1?state.posts.find(post=>post.id===links[0])?.name:undefined)
  const {number,description}=duty.duty
  const start=campusDateTime(new Date(duty.startAt)),end=campusDateTime(new Date(duty.endAt))
  return Object.freeze({accountId,personId,name,at,duty:Object.freeze({scheduleId:duty.scheduleId,
    number,description,post,date:start.date,endDate:end.date,start:duty.startAt%60_000===0?start.time:start.seconds,
    end:duty.endAt%60_000===0?end.time:end.seconds,reassignmentId:duty.reassignment?.id})})
}

const validPhoto=(photo?:string)=>photo===undefined||/^data:image\/[\w.+-]+[;,]/i.test(photo)

function addActivity(state:StoreState,actor:SessionUser,event:string,detail:string,affectedRosters:readonly string[]=[]){
  const {date,seconds:time}=campusDateTime()
  const activity:Activity={id:crypto.randomUUID(),date,time,event,detail,actor:actor.name,actorId:actor.accountId,personId:actor.personId}
  const rosterStates=affectedRosters.length?
    Object.fromEntries(Object.entries(state.rosterStates).filter(([key])=>!affectedRosters.includes(key))):state.rosterStates
  return {...state,activities:[activity,...state.activities],rosterStates}
}

function validProfile(people:Person[],profile:PersonnelProfile,id?:string):PersonnelProfile|undefined{
  const {uncId,name,position,contact,designation,organizationalResponsibility}=profile
  if(!uncId.trim()||!name.trim()||!personnelPositions.includes(position)||
    (designation!==undefined&&!personnelDesignations.includes(designation))||
    (organizationalResponsibility!==undefined&&!personnelResponsibilities.includes(organizationalResponsibility))||
    people.some(row=>row.id!==id&&row.uncId===uncId.trim()))return
  return {uncId:uncId.trim(),name:name.trim(),position,contact:contact.trim(),designation,organizationalResponsibility}
}

export const canRemoveCampusPost=(state:Pick<StoreState,'dutyPostLinks'|'assignments'>,post:CampusPost)=>
  !Object.values(state.dutyPostLinks).some(ids=>ids?.includes(post.id))&&!state.assignments.some(row=>row.location===post.legacyName)

export function createStoreCommands(read:()=>StoreState,commit:(state:StoreState)=>void){
  let returningSelection:{sessionKey:string|null;token:string;dutyId:string;profileId:string;fullName:string}|undefined
  function enterDemo(role:UserRole){
    const state=read(),requestId=crypto.randomUUID()
    const priorAuth=state.auth.sessionId&&!sessionFor(state)?authReducer(state.auth,{type:'logout'}):state.auth
    const auth=authReducer(priorAuth,{type:'enter-demo',requestId,role,people:state.people})
    commit({...state,auth,visitor:auth.result?.ok?{...state.visitor,result:null}:state.visitor})
    return requestId
  }
  function signIn(uncId:string,credential:string){
    const state=read(),requestId=crypto.randomUUID()
    const priorAuth=state.auth.sessionId&&!sessionFor(state)?authReducer(state.auth,{type:'logout'}):state.auth
    const auth=authReducer(priorAuth,{type:'login',requestId,uncId,credential,people:state.people})
    commit({...state,auth,visitor:auth.result?.ok?{...state.visitor,result:null}:state.visitor})
    return requestId
  }
  function logout(){
    returningSelection=undefined
    const state=read()
    commit({...state,auth:authReducer(state.auth,{type:'logout'}),visitor:{...state.visitor,result:null}})
  }
  function manageAccount(change:AccountChange){
    const state=read(),requestId=crypto.randomUUID()
    const {date,seconds:time}=campusDateTime()
    const auth=authReducer(state.auth,{type:'manage',requestId,newAccountId:`ACCOUNT-${crypto.randomUUID()}`,change,people:state.people,date,time})
    commit({...state,auth})
    return requestId
  }
  function changePin(change:PinChange){
    const state=read(),requestId=crypto.randomUUID()
    const {date,seconds:time}=campusDateTime()
    const auth=authReducer(state.auth,{type:'change-pin',requestId,change,people:state.people,date,time})
    commit({...state,auth,visitor:auth.result?.ok?{...state.visitor,result:null}:state.visitor})
    return requestId
  }
  function changePersonnel(change:PersonnelChange){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'personnel.write'))return
    if(change.kind==='register'){
      const profile=validProfile(state.people,change.profile)
      if(!profile||!validPhoto(change.photo)||(change.status!=='Active'&&change.status!=='Inactive'))return
      const person:Person={...profile,id:crypto.randomUUID(),status:change.status,photo:change.photo}
      commit(addActivity({...state,people:[...state.people,person]},actor,'Personnel registered',`${person.uncId} · ${person.name}`))
      return person
    }
    const current=state.people.find(person=>person.id===change.id)
    if(!current)return
    if(change.kind==='edit'){
      const profile=validProfile(state.people,change.profile,current.id)
      if(!profile)return
      const changed=editableProfileKeys.filter(key=>profile[key]!==current[key])
      if(!changed.length)return current
      const person={...current,...profile}
      const event=changed.length===1&&changed[0]==='designation'?'Personnel designation changed':
        changed.length===1&&changed[0]==='organizationalResponsibility'?'Organizational responsibility changed':'Personnel profile updated'
      const fields=changed.map(key=>key==='uncId'?`UNC ID Number changed from ${current.uncId} to ${person.uncId}`:profileFields[key])
      commit(addActivity({...state,people:state.people.map(row=>row.id===current.id?person:row)},actor,event,`${person.uncId} · ${fields.join(', ')}`))
      return person
    }
    if(change.kind==='status'){
      const status=change.status
      if((status!=='Active'&&status!=='Inactive')||current.status===status||
        (status==='Inactive'&&!canDeactivatePersonnel(state.auth.accounts,current.id)))return
      const person={...current,status}
      const affected=state.assignments.filter(row=>row.personId===current.id).map(row=>`${row.date}|${row.start}|${row.end}`)
      const event=status==='Inactive'?'Personnel deactivated':'Personnel reactivated'
      const next=addActivity({...state,people:state.people.map(row=>row.id===current.id?person:row)},actor,event,`${person.uncId} · Profile status: ${status}`,affected)
      commit(next)
      return person
    }
    if(change.kind!=='photo'||!validPhoto(change.photo))return
    const person={...current,photo:change.photo}
    commit({...state,people:state.people.map(row=>row.id===current.id?person:row)})
    return person
  }
  function changeCampusMap(change:MapChange){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'deployment.map.write'))return
    if(change.kind==='photo'){
      if(!validPhoto(change.photo))return
      const event=change.photo?(state.mapPhoto?'Campus map replaced':'Campus map uploaded'):'Campus map removed'
      const posts=state.posts.map(post=>({...post,pin:undefined}))
      commit(addActivity({...state,posts,mapPhoto:change.photo},actor,event,'UNC campus map'))
      return true
    }
    if(change.kind==='add'||change.kind==='rename'){
      const name=change.name.trim(),id=change.kind==='rename'?change.id:crypto.randomUUID()
      if(!name||name.length>80||state.posts.some(post=>post.id!==id&&post.name.toLowerCase()===name.toLowerCase()))return
      const previous=change.kind==='rename'?state.posts.find(post=>post.id===id):undefined
      if(change.kind==='rename'&&!previous)return
      if(previous?.name===name)return previous
      const post={...previous,id,name}
      const posts=previous?state.posts.map(row=>row.id===id?post:row):[...state.posts,post]
      commit(addActivity({...state,posts},actor,previous?'Campus post renamed':'Campus post created',previous?previous.name+' → '+name:name))
      return post
    }
    const post=state.posts.find(row=>row.id===change.id)
    if(!post)return
    switch(change.kind){
      case 'remove':
        if(!canRemoveCampusPost(state,post))return
        commit(addActivity({...state,posts:state.posts.filter(row=>row.id!==post.id)},actor,'Campus post removed',post.name))
        break
      case 'pin': {
        const {x,y}=change.pin
        if(!state.mapPhoto||!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>100||y<0||y>100)return
        const posts=state.posts.map(row=>row.id===post.id?{...row,pin:{x,y}}:row)
        commit(addActivity({...state,posts},actor,post.pin?'Campus post moved':'Campus post pin placed',post.name))
        break
      }
      case 'links': {
        const checked=new Set(change.duties)
        if(change.duties.some(number=>!weeklyDuties.some(duty=>duty.number===number)))return
        if(weeklyDuties.every(duty=>checked.has(duty.number)===!!state.dutyPostLinks[duty.number]?.includes(post.id)))return
        const dutyPostLinks=Object.fromEntries(weeklyDuties.map(duty=>[duty.number,[
          ...(state.dutyPostLinks[duty.number]??[]).filter(id=>id!==post.id),...(checked.has(duty.number)?[post.id]:[]),
        ]]))
        commit(addActivity({...state,dutyPostLinks},actor,'Campus post duty links updated',post.name))
        break
      }
      default:return
    }
    return true
  }
  const nextIncidentId=(incidents:Incident[])=>`INC-2026-${String(Math.max(0,...incidents.map(row=>Number(row.id.split('-')[2])||0))+1).padStart(3,'0')}`
  function saveIncident(fields:Omit<Incident,'id'|'reportStatus'|'initialSubmission'|'photo'>,existingId?:string){
    const state=read(),actor=sessionFor(state)
    if(!hasPermission(actor,existingId?'incidents.review':'incidents.create'))return false
    const existing=existingId?state.incidents.find(row=>row.id===existingId):undefined
    if((existingId&&!existing)||!validIncidentFacts(fields)||!situationStatuses.includes(fields.status)||
      (fields.personnel&&fields.personnel!==existing?.personnel&&!state.people.some(person=>person.id===fields.personnel&&person.status==='Active')))return false
    const id=existing?.id??nextIncidentId(state.incidents)
    const {type,date,time,location,personnel,reporter,status,people,description,observations,actions,evidence}=fields
    const record={...existing,id,type,date,time,location,personnel,reporter,status,people,description,observations,actions,evidence,reportStatus:existing?.reportStatus??'Draft'}
    commit({...state,incidents:existing?state.incidents.map(row=>row.id===existing.id?record:row):[record,...state.incidents]})
    return true
  }
  function submitInitialIncident(input:InitialIncidentFacts){
    const state=read(),now=new Date()
    const session=operationalSession(state,now.getTime()),actor=session.actor
    if(!actor||!hasPermission(actor,'incidents.initial.create')||!validIncidentFacts(input)||!validPhoto(input.photo))return false
    const {type,date,time,location,people,description,observations,actions,evidence,photo}=input
    const facts={type,date,time,location:location.trim(),people:people.trim(),description:description.trim(),observations:observations.trim(),actions:actions.trim(),evidence:evidence.trim(),photo}
    const submittedAt=now.toISOString()
    const record:Incident={...facts,id:nextIncidentId(state.incidents),reporter:actor.name,personnel:'',status:'Open',reportStatus:'Draft',
      initialSubmission:{authorPersonId:actor.personId,reporterName:actor.name,submittedAt,facts,attribution:operationalAttribution(state,session,submittedAt)}}
    commit({...state,incidents:[record,...state.incidents]})
    return true
  }
  function changeItem(change:ItemChange){
    const state=read(),actor=sessionFor(state)
    if(!actor)return false
    const items=changeItemRecords(state.items,change,actor,new Date().toISOString())
    if(items===state.items)return false
    commit({...state,items})
    return true
  }
  function confirmItemRelease(input:Parameters<typeof recordItemRelease>[1]){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'lostFound.release'))return false
    const instant=new Date()
    const {date,time}=campusDateTime(instant)
    const released=recordItemRelease(state,input,actor,instant.toISOString(),date+'T'+time)
    if(released===state)return false
    commit({...state,...released})
    return true
  }
  function saveItemDocument(input:NewItemDocument){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'lostFound.documents.write'))return false
    const item=state.items.find(record=>record.id===input.itemId)
    if(!item||!ordinaryItemDocumentId(input.id)||itemDocumentTemplate(item)!==input.template||state.itemDocuments.some(saved=>saved.id===input.id))return false
    const document:ItemDocument={...input,fields:{...input.fields,...itemDocumentPrefill(item)},
      createdAt:new Date().toISOString(),preparedBy:{id:actor.accountId,name:actor.name}}
    commit({...state,itemDocuments:[document,...state.itemDocuments]})
    return true
  }
  function createItemRecord(id:string,input:ItemIntake,form?:NewItemDocument){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'lostFound.record')||(form&&!hasPermission(actor,'lostFound.documents.write')))return false
    const item=buildItemRecord(id,input,campusDateTime().date)
    if(!item||state.items.some(existing=>existing.id===id)||
      (form&&(!ordinaryItemDocumentId(form.id)||form.itemId!==id||itemDocumentTemplate(item)!==form.template||state.itemDocuments.some(saved=>saved.id===form.id))))return false
    const document=form&&{...form,fields:{...form.fields,...itemDocumentPrefill(item)},
      createdAt:new Date().toISOString(),preparedBy:{id:actor.accountId,name:actor.name}}
    commit({...state,items:[item,...state.items],itemDocuments:document?[document,...state.itemDocuments]:state.itemDocuments})
    return true
  }
  function editItemRecord(id:string,input:Omit<ItemIntake,'type'|'date'|'time'>){
    const state=read(),actor=sessionFor(state)
    if(!hasPermission(actor,'lostFound.edit'))return false
    const existing=state.items.find(item=>item.id===id)
    if(!existing||!canEditItem(state.items,existing)||(existing.type!=='Lost'&&existing.type!=='Found')||
      (input.photo!==existing.photo&&!validPhoto(input.photo)))return false
    const draft=buildItemRecord(id,{...input,type:existing.type,date:existing.date,time:existing.time},campusDateTime().date)
    if(!draft)return false
    const {name,category,location,description,reporter,reporterType,contact,brand,model,color,eventAt,photo}=draft
    const corrected={...existing,name,category,location,description,reporter,reporterType,contact,brand,model,color,eventAt,photo}
    commit({...state,items:state.items.map(item=>item.id===id?corrected:item)})
    return true
  }
  function saveWeeklyDraft(draft:WeeklyDraftInput){
    const state=read()
    if(!hasPermission(sessionFor(state),'schedule.draft.write')||!draft.id||!validWeeklyPeriod(draft)||
      overlappingDrafts(state.weeklyDrafts,draft,draft.id).some(row=>row.start===draft.start&&row.end===draft.end))return false
    const previous=state.weeklyDrafts.find(row=>row.id===draft.id)
    if(previous&&(!weeklyEditable(previous)||draft.expectedRevision!==(previous.revision??0)))return false
    if(!previous&&draft.expectedRevision!==undefined)return false
    const saved=canonicalWeeklyDraft(draft,previous,state.people,new Date().toISOString())
    if(!saved)return false
    const weeklyDrafts=previous?state.weeklyDrafts.map(row=>row.id===saved.id?saved:row):[...state.weeklyDrafts,saved]
    commit({...state,weeklyDrafts})
    return true
  }
  function transitionWeeklySchedule(change:WeeklyTransition){
    if(!['submit','return','publish'].includes(change.kind))return 'This schedule action is unavailable.'
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,change.kind==='submit'?'schedule.submit':'schedule.approve'))return 'This account cannot take that action.'
    const schedule=state.weeklyDrafts.find(row=>row.id===change.id)
    if(!schedule||(schedule.revision??0)!==change.expectedRevision)return 'This schedule has changed. Reopen it and review the latest version.'
    if(change.kind==='submit'?!weeklyEditable(schedule):weeklyStatus(schedule)!=='Pending Approval')return 'This action is unavailable for the current status.'
    const latest=schedule.history?.at(-1)
    const submitted=latest?.status==='Pending Approval'?latest.snapshot:undefined
    if(change.kind==='publish'&&!submitted)return 'The submitted schedule is unavailable.'
    const reviewed=change.kind==='publish'&&submitted?submitted:schedule
    const at=new Date().toISOString(),revision=change.expectedRevision+1
    const event={at,revision,actor:{accountId:actor.accountId,personId:actor.personId,name:actor.name}}
    let entry:NonNullable<WeeklyDraft['history']>[number]
    if(change.kind==='return'){
      const reason=typeof change.reason==='string'?change.reason.trim():''
      if(!reason)return 'Enter a reason for returning this schedule.'
      entry={...event,status:'Returned for Revision',reason}
    }else{
      const issues=weeklyApprovalIssues(reviewed,schedule.id,state.weeklyDrafts,state.people)
      if(issues.blocked)return 'Resolve the blocking issues before continuing.'
      if(change.kind==='publish'&&issues.vacancies.length&&change.acknowledgeVacancies!==true)return 'Acknowledge the vacant duties before publishing.'
      entry=change.kind==='submit'
        ?{...event,status:'Pending Approval',snapshot:snapshotWeeklySchedule(schedule)}
        :{...event,status:'Published',snapshot:structuredClone(submitted!),acknowledgedVacancies:issues.vacancies.map(duty=>duty.number)}
    }
    const changed={...schedule,updatedAt:at,revision,status:entry.status,history:[...(schedule.history??[]),entry]}
    commit({...state,weeklyDrafts:state.weeklyDrafts.map(row=>row.id===changed.id?changed:row)})
    return null
  }
  function getEffectiveDuties(from:string,to:string,options:Parameters<typeof effectiveDutyWindows>[4]={}){
    const state=read(),actor=sessionFor(state)
    if(!actor||(!hasPermission(actor,'schedule.draft.read')&&!hasPermission(actor,'dashboard.ownDuties')))return []
    const windows=effectiveDutyWindows(publishedDutySchedules(state.weeklyDrafts).schedules,state.reassignments,from,to,
      actor.role==='Security Guard'?{...options,personId:actor.personId}:options)
    return structuredClone(actor.role==='Security Guard'?windows.map(row=>({...row,duty:{...row.duty,personnel:row.personnel}})):windows)
  }
  function changeReassignment(change:ReassignmentChange){
    const state=read(),actor=sessionFor(state),now=new Date().getTime()
    if(!actor||!hasPermission(actor,change.kind==='request'?'reassignment.request':'reassignment.approve'))
      return 'This account cannot take that action.'
    const inputs={schedules:publishedDutySchedules(state.weeklyDrafts).schedules,reassignmentRecords:state.reassignments,people:state.people}
    if(change.kind==='request'){
      const reason=typeof change.reason==='string'?change.reason.trim():''
      if(!reason)return 'Enter a reason for the temporary move.'
      const details=validateReassignment(change,inputs,now)
      if(typeof details==='string')return details
      if(state.reassignments.some(row=>reassignmentStatus(row,now)==='Pending Approval'&&row.source.id===change.sourceId&&
        row.destination.id===change.destinationId&&row.startAt===change.startAt&&row.endAt===change.endAt))
        return 'This request is already pending.'
      const row:Reassignment={...details,id:crypto.randomUUID(),startAt:change.startAt,endAt:change.endAt,reason,
        requestedAt:now,requestedBy:{accountId:actor.accountId,personId:actor.personId,name:actor.name},decisions:[]}
      commit(addActivity({...state,reassignments:[row,...state.reassignments]},actor,'Temporary reassignment requested',row.personnel.name+' · '+row.id))
      return null
    }
    const row=state.reassignments.find(record=>record.id===change.id)
    if(!row)return 'This request is unavailable.'
    const status=reassignmentStatus(row,now)
    if(status==='Expired')return 'This reassignment window has expired.'
    if(change.kind==='cancel'?status!=='Approved'&&status!=='Active':status!=='Pending Approval')return 'This action is unavailable for the current status.'
    const event={at:now,actor:{accountId:actor.accountId,personId:actor.personId,name:actor.name}}
    let decision:Reassignment['decisions'][number]
    if(change.kind==='approve'){
      if(change.acknowledgeVacancy!==true)return 'Acknowledge the source vacancy before approving.'
      const details=validateReassignment({...row,sourceId:row.source.id,destinationId:row.destination.id,
        date:campusDateTime(new Date(row.startAt)).date},inputs,now)
      if(typeof details==='string')return details
      if(details.personnel.id!==row.personnel.id)return 'The original assignee has changed.'
      decision={...event,kind:'approve',personnel:details.personnel}
    }else if(change.kind==='reject'||change.kind==='cancel'){
      const reason=typeof change.reason==='string'?change.reason.trim():''
      if(!reason)return 'Enter a reason for this decision.'
      decision={...event,kind:change.kind,reason}
    }else return 'This reassignment action is unavailable.'
    const reassignments=state.reassignments.map(record=>record.id===row.id?{...record,decisions:[...row.decisions,decision]}:record)
    const label=change.kind==='approve'?'approved':change.kind==='reject'?'rejected':'cancelled'
    commit(addActivity({...state,reassignments},actor,'Temporary reassignment '+label,row.personnel.name+' · '+row.id))
    return null
  }
  function lookupReturningVisitor(fullName:string){
    returningSelection=undefined
    const state=read(),{actor,duty,gate}=operationalSession(state,new Date().getTime())
    if(!actor||actor.role!=='Security Guard'||!hasPermission(actor,'visitors.identity.lookup')||!duty||!gate||!canUseGate(actor,gate))
      return {message:'A published RFID entrance duty is required to look up a returning visitor.'}
    const matches=exactReturningProfiles(state.visitor.profiles,fullName)
    if(matches.length>1)return {message:'More than one record matches this name. Contact the Security Head to verify the visitor.'}
    if(!matches.length)return {message:'No exact match. Check the visitor’s full name or contact the Security Head.'}
    const token=crypto.randomUUID(),profile=matches[0]
    returningSelection={sessionKey:state.auth.sessionKey,token,dutyId:duty.id,profileId:profile.id,fullName}
    return {token,profile:{...profile}}
  }
  function clearReturningLookup(token?:string){
    if(token&&returningSelection?.token===token)returningSelection=undefined
  }
  function visitorTransaction(input:Omit<Extract<VisitorAction,{type:'checkIn'}>,'requestId'|'at'|'context'>|
    Omit<Extract<VisitorAction,{type:'checkOut'}>,'requestId'|'at'|'context'>){
    const state=read(),requestId=crypto.randomUUID(),now=new Date(),at=now.toISOString()
    const session=operationalSession(state,now.getTime(),true)
    const dutyId=session.actor?.role==='Security Guard'?session.duty?.id:undefined
    const selection=returningSelection
    let returningProfileId:string|undefined
    if(input.type==='checkIn'&&selection&&input.input.lookupToken===selection.token&&selection.dutyId===dutyId&&
      selection.sessionKey===state.auth.sessionKey){
      const matches=exactReturningProfiles(state.visitor.profiles,selection.fullName)
      if(matches.length===1&&matches[0].id===selection.profileId)returningProfileId=selection.profileId
    }
    const visitor=visitorReducer(state.visitor,{...input,requestId,at,context:{
      people:state.people,assignments:state.assignments,actor:session.actor,dutyId,returningProfileId,
      attribution:operationalAttribution(state,session,at),
    }})
    if(input.type==='checkIn'&&visitor.result?.ok)returningSelection=undefined
    commit({...state,visitor})
    return requestId
  }
  const checkInVisitor=(input:CheckInInput)=>visitorTransaction({type:'checkIn',input,visitId:`VIS-${crypto.randomUUID()}`,newProfileId:`VP-${crypto.randomUUID()}`})
  const checkOutVisitor=(input:CheckOutInput)=>visitorTransaction({type:'checkOut',input})
  function forSession(key:string|null){
    const isCurrentSession=()=>key!==null&&key===sessionKeyFor(read())
    const protect=<Args extends unknown[],Result>(action:(...args:Args)=>Result,fallback:Result)=>
      (...args:Args)=>isCurrentSession()?action(...args):fallback
    return {
      isCurrentSession,logout:protect(logout,undefined),manageAccount:protect(manageAccount,''),changePin:protect(changePin,''),
      changePersonnel:protect(changePersonnel,undefined),changeCampusMap:protect(changeCampusMap,undefined),
      saveIncident:protect(saveIncident,false),submitInitialIncident:protect(submitInitialIncident,false),
      changeItem:protect(changeItem,false),confirmItemRelease:protect(confirmItemRelease,false),
      saveItemDocument:protect(saveItemDocument,false),createItemRecord:protect(createItemRecord,false),editItemRecord:protect(editItemRecord,false),
      saveWeeklyDraft:protect(saveWeeklyDraft,false),transitionWeeklySchedule:protect(transitionWeeklySchedule,'Your session has ended.'),
      getEffectiveDuties:protect(getEffectiveDuties,[]),changeReassignment:protect(changeReassignment,'Your session has ended.'),
      lookupReturningVisitor:protect(lookupReturningVisitor,{message:'Your session has ended.'}),
      clearReturningLookup:protect(clearReturningLookup,undefined),
      checkInVisitor:protect(checkInVisitor,''),checkOutVisitor:protect(checkOutVisitor,''),
    }
  }
  return {enterDemo,signIn,logout,manageAccount,changePersonnel,changeCampusMap,saveIncident,submitInitialIncident,changeItem,confirmItemRelease,
    saveItemDocument,createItemRecord,editItemRecord,saveWeeklyDraft,transitionWeeklySchedule,checkInVisitor,checkOutVisitor,forSession}
}
