import { locations, personnelDesignations, personnelResponsibilities } from '../data/data.ts'
import type { Activity, Assignment, Incident, InitialIncidentFacts, Item, Person, Visit } from '../data/data.ts'
import { authReducer, canDeactivatePersonnel, hasPermission, resolveSession } from '../features/auth/auth-data.ts'
import type { AccountChange, AuthState, MockAccount, SessionUser, UserRole } from '../features/auth/auth-data.ts'
import { campusDateTime, visitorReducer } from '../features/visitors/visitor-data.ts'
import type { CheckInInput, CheckOutInput, VisitorAction, VisitorProfile, VisitorState } from '../features/visitors/visitor-data.ts'
import type { CampusPost, DutyPostLinks } from '../features/personnel/deployment.ts'
import { canonicalWeeklyDraft, overlappingDrafts, validWeeklyPeriod } from '../features/personnel/weekly-draft.ts'
import type { WeeklyDraft } from '../features/personnel/weekly-draft.ts'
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
  activities:Activity[];visitorProfiles:VisitorProfile[];visits:Visit[];demoMode:boolean
}

export function initialStoreState(records:SeedRecords){
  const auth:AuthState={accounts:records.accounts,sessionId:null,sessionKey:null,result:null,activities:[],demoMode:records.demoMode}
  const visitor:VisitorState={profiles:records.visitorProfiles,visits:records.visits,result:null}
  return {
    auth,visitor,people:records.people,incidents:records.incidents,assignments:records.assignments,items:records.items,
    itemDocuments:[] as ItemDocument[],weeklyDrafts:[] as WeeklyDraft[],activities:records.activities,rosterStates:{} as Record<string,string>,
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
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'incidents.initial.create')||!validIncidentFacts(input)||!validPhoto(input.photo))return false
    const {type,date,time,location,people,description,observations,actions,evidence,photo}=input
    const facts={type,date,time,location:location.trim(),people:people.trim(),description:description.trim(),observations:observations.trim(),actions:actions.trim(),evidence:evidence.trim(),photo}
    const record:Incident={...facts,id:nextIncidentId(state.incidents),reporter:actor.name,personnel:'',status:'Open',reportStatus:'Draft',
      initialSubmission:{authorPersonId:actor.personId,reporterName:actor.name,submittedAt:new Date().toISOString(),facts}}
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
  function saveWeeklyDraft(draft:WeeklyDraft){
    const state=read()
    if(!hasPermission(sessionFor(state),'schedule.draft.write')||!draft.id||!validWeeklyPeriod(draft)||
      overlappingDrafts(state.weeklyDrafts,draft,draft.id).some(row=>row.start===draft.start&&row.end===draft.end))return false
    const previous=state.weeklyDrafts.find(row=>row.id===draft.id)
    const saved=canonicalWeeklyDraft(draft,previous,state.people,new Date().toISOString())
    if(!saved)return false
    const weeklyDrafts=previous?state.weeklyDrafts.map(row=>row.id===saved.id?saved:row):[...state.weeklyDrafts,saved]
    commit({...state,weeklyDrafts})
    return true
  }
  function visitorTransaction(input:Omit<Extract<VisitorAction,{type:'checkIn'}>,'requestId'|'at'|'context'>|
    Omit<Extract<VisitorAction,{type:'checkOut'}>,'requestId'|'at'|'context'>){
    const state=read(),requestId=crypto.randomUUID()
    const visitor=visitorReducer(state.visitor,{...input,requestId,at:new Date().toISOString(),
      context:{people:state.people,assignments:state.assignments,actor:sessionFor(state)}})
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
      isCurrentSession,logout:protect(logout,undefined),manageAccount:protect(manageAccount,''),
      changePersonnel:protect(changePersonnel,undefined),changeCampusMap:protect(changeCampusMap,undefined),
      saveIncident:protect(saveIncident,false),submitInitialIncident:protect(submitInitialIncident,false),
      changeItem:protect(changeItem,false),confirmItemRelease:protect(confirmItemRelease,false),
      saveItemDocument:protect(saveItemDocument,false),createItemRecord:protect(createItemRecord,false),editItemRecord:protect(editItemRecord,false),
      saveWeeklyDraft:protect(saveWeeklyDraft,false),checkInVisitor:protect(checkInVisitor,''),checkOutVisitor:protect(checkOutVisitor,''),
    }
  }
  return {enterDemo,signIn,logout,manageAccount,changePersonnel,changeCampusMap,saveIncident,submitInitialIncident,changeItem,confirmItemRelease,
    saveItemDocument,createItemRecord,editItemRecord,saveWeeklyDraft,checkInVisitor,checkOutVisitor,forSession}
}
