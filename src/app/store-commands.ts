import { locations, personnelDesignations, personnelResponsibilities } from '../data/data.ts'
import type { Activity, ActivityTarget, Assignment, Incident, Item, OperationalAttribution, Person, StoredIncident, Visit } from '../data/data.ts'
import { authReducer, canDeactivatePersonnel, canUseGate, hasPermission, resolveSession } from '../features/auth/auth-data.ts'
import type { AccountChange, AuthState, MockAccount, PinChange, SessionUser, UserRole } from '../features/auth/auth-data.ts'
import { campusDateTime, exactReturningProfiles, visitorName, visitorReducer } from '../features/visitors/visitor-data.ts'
import type { CheckInInput, CheckOutInput, VisitorAction, VisitorProfile, VisitorState } from '../features/visitors/visitor-data.ts'
import { finalizedDutySchedules, rfidEntranceGate } from '../features/personnel/deployment.ts'
import type { CampusPost, DutyPostLinks } from '../features/personnel/deployment.ts'
import { campusInstant, effectiveDutyWindows, reassignmentStatus, validateReassignment } from '../features/personnel/reassignment.ts'
import type { Reassignment, ReassignmentChange } from '../features/personnel/reassignment.ts'
import { canonicalWeeklyDraft, migrateWeeklyDraft, overlappingDrafts, snapshotWeeklySchedule, validWeeklyPeriod, weeklyFinalizationIssues, weeklyEditable } from '../features/personnel/weekly-draft.ts'
import type { WeeklyDraft, WeeklyDraftInput, StoredWeeklyDraft } from '../features/personnel/weekly-draft.ts'
import { canEditItem, changeItemRecords } from '../features/lost-found/item-matching.ts'
import type { ItemChange } from '../features/lost-found/item-matching.ts'
import { itemDocumentPrefill, itemDocumentTemplate, ordinaryItemDocumentId, recordItemRelease } from '../features/lost-found/item-documents.ts'
import type { ItemDocument, NewItemDocument } from '../features/lost-found/item-documents.ts'
import { buildItemRecord } from '../features/lost-found/item-intake.ts'
import type { ItemIntake } from '../features/lost-found/item-intake.ts'
import { normalizeIncident, validIncidentFacts } from '../features/incidents/incident-data.ts'
import { changeFormalReport } from '../features/incidents/incident-workflow.ts'
import type { CaseChange, CaseEntry, IncidentCase, IncidentCases } from '../features/incidents/incident-workflow.ts'

type SeedRecords={
  people:Person[];incidents:StoredIncident[];incidentCases?:IncidentCases;assignments:Assignment[];items:Item[];accounts:MockAccount[];
  activities:Activity[];visitorProfiles:VisitorProfile[];visits:Visit[];demoMode:boolean;weeklyDrafts?:StoredWeeklyDraft[];posts?:CampusPost[];dutyPostLinks?:DutyPostLinks;mapPhoto?:string
}

export function initialStoreState(records:SeedRecords){
  const auth:AuthState={accounts:records.accounts,sessionId:null,sessionKey:null,result:null,activities:[],demoMode:records.demoMode}
  const visitor:VisitorState={profiles:records.visitorProfiles,visits:records.visits,result:null}
  return {
    auth,visitor,people:records.people,incidents:records.incidents.map(normalizeIncident),incidentCases:records.incidentCases??{},assignments:records.assignments,items:records.items,
    itemDocuments:[] as ItemDocument[],weeklyDrafts:(records.weeklyDrafts??[]).map(migrateWeeklyDraft),reassignments:[] as Reassignment[],
    activities:records.activities,rosterStates:{} as Record<string,string>,
    posts:records.posts??locations.map<CampusPost>((name,i)=>({id:`post-${i+1}`,name,legacyName:name})),
    dutyPostLinks:records.dutyPostLinks??{},mapPhoto:records.mapPhoto,
  }
}

type StoreState=ReturnType<typeof initialStoreState>
export type PersonnelProfile=Pick<Person,'uncId'|'name'|'contact'|'designation'|'organizationalResponsibility'>
export const profileFields={uncId:'UNC ID Number',name:'Full name',contact:'Contact number',designation:'Designation',organizationalResponsibility:'Organizational responsibility'} as const
export const editableProfileKeys=Object.keys(profileFields) as (keyof PersonnelProfile)[]

type PersonnelChange=
  |{kind:'register';profile:PersonnelProfile;status:'Active'|'Inactive';photo?:string}
  |{kind:'edit';id:string;profile:PersonnelProfile;photoUpdate?:{photo?:string}}
  |{kind:'status';id:string;status:'Active'|'Inactive'}
  |{kind:'photo';id:string;photo?:string}

export const sessionFor=(state:StoreState)=>resolveSession(state.auth.accounts,state.auth.sessionId,state.people)
export const sessionKeyFor=(state:StoreState)=>sessionFor(state)?state.auth.sessionKey:null

export function operationalSession(state:StoreState,when:{date:string;time:string}|number,includeHeadDuty=false){
  const actor=sessionFor(state)
  const date=typeof when==='number'?campusDateTime(new Date(when)).date:when.date
  const at=typeof when==='number'?when:campusInstant(date,when.time)
  const active=actor&&(actor.role==='Security Guard'||includeHeadDuty)
    ?effectiveDutyWindows(finalizedDutySchedules(state.weeklyDrafts).schedules,state.reassignments,date,date,{at,personId:actor.personId}):[]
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

function addActivity(state:StoreState,actor:SessionUser,event:string,detail:string,
  {affectedRosters=[],target,at=new Date().toISOString()}:{affectedRosters?:readonly string[];target?:ActivityTarget;at?:string}={}){
  const {date,seconds:time}=campusDateTime(new Date(at))
  const activity:Activity={id:crypto.randomUUID(),date,time,at,event,detail,actor:actor.name,actorId:actor.accountId,personId:actor.personId,target}
  const rosterStates=affectedRosters.length?
    Object.fromEntries(Object.entries(state.rosterStates).filter(([key])=>!affectedRosters.includes(key))):state.rosterStates
  return {...state,activities:[activity,...state.activities],rosterStates}
}

function validProfile(people:Person[],profile:PersonnelProfile,current?:Person):PersonnelProfile|undefined{
  const {uncId,name,contact,designation,organizationalResponsibility}=profile
  const validDesignation=designation===undefined||
    (personnelDesignations as readonly string[]).includes(designation)||
    (!!current&&designation===current.designation)
  const validResponsibility=organizationalResponsibility===undefined||
    (personnelResponsibilities as readonly string[]).includes(organizationalResponsibility)||
    (!!current&&organizationalResponsibility===current.organizationalResponsibility)
  if(!uncId.trim()||!name.trim()||!validDesignation||!validResponsibility||
    people.some(row=>row.id!==current?.id&&row.uncId===uncId.trim()))return
  return {uncId:uncId.trim(),name:name.trim(),contact:contact.trim(),designation,organizationalResponsibility}
}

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
      const profile=validProfile(state.people,change.profile,current)
      if(!profile||(change.photoUpdate&&!validPhoto(change.photoUpdate.photo)))return
      const changed=editableProfileKeys.filter(key=>profile[key]!==current[key])
      const photoChanged=!!change.photoUpdate&&change.photoUpdate.photo!==current.photo
      if(!changed.length&&!photoChanged)return current
      const person={...current,...profile,...(photoChanged?{photo:change.photoUpdate?.photo}:{})}
      const event=!changed.length?'Personnel photo updated':
        changed.length===1&&changed[0]==='designation'?'Personnel designation changed':
        changed.length===1&&changed[0]==='organizationalResponsibility'?'Organizational responsibility changed':'Personnel profile updated'
      const fields=changed.map(key=>key==='uncId'?`UNC ID Number changed from ${current.uncId} to ${person.uncId}`:profileFields[key])
      if(photoChanged)fields.push('Personnel photo')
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
      const next=addActivity({...state,people:state.people.map(row=>row.id===current.id?person:row)},actor,event,`${person.uncId} · Profile status: ${status}`,{affectedRosters:affected})
      commit(next)
      return person
    }
    if(change.kind!=='photo'||!validPhoto(change.photo))return
    const person={...current,photo:change.photo}
    commit(addActivity({...state,people:state.people.map(row=>row.id===current.id?person:row)},actor,'Personnel photo updated',person.uncId))
    return person
  }
  const nextIncidentId=(incidents:Incident[])=>`INC-2026-${String(Math.max(0,...incidents.map(row=>Number(row.id.split('-')[2])||0))+1).padStart(3,'0')}`
  const incidentStamp=(actor:SessionUser)=>({id:crypto.randomUUID(),at:new Date().toISOString(),
    actor:{accountId:actor.accountId,personId:actor.personId,name:actor.name}})
  function appendCaseEntry(record:IncidentCase|undefined,entry:CaseEntry):IncidentCase{
    return {...record,entries:[...(record?.entries??[]),entry]}
  }
  function saveIncident(fields:Omit<Incident,'id'|'status'|'reportStatus'|'initialSubmission'|'photo'|'legacyStatus'>,existingId:string){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'incidents.review'))return false
    const existing=state.incidents.find(row=>row.id===existingId)
    if(!existing||!validIncidentFacts(fields,existing.type)||
      (fields.personnel&&fields.personnel!==existing?.personnel&&!state.people.some(person=>person.id===fields.personnel&&person.status==='Active')))return false
    const id=existing.id
    const {type,date,time,location,personnel,reporter,people,description,observations,actions,evidence}=fields
    const record={...existing,type,date,time,location,personnel,reporter,people,description,observations,actions,evidence}
    let incidentCases=state.incidentCases
    if(existing){
      const changes=[]
      if(type!==existing.type)changes.push(`Classification changed from ${existing.type||'Uncategorized'} to ${type||'Uncategorized'}`)
      if(personnel!==existing.personnel)changes.push('Responder changed to '+(state.people.find(row=>row.id===personnel)?.name??'Unassigned'))
      if((['type','date','time','location','reporter','people','description','observations','actions','evidence'] as const)
        .some(key=>existing[key]!==record[key]))changes.push('Case details updated')
      if(changes.length)incidentCases={...incidentCases,[id]:appendCaseEntry(incidentCases[id],
        {...incidentStamp(actor),kind:'Case updated',text:changes.join(' · ')})}
    }
    commit({...state,incidentCases,incidents:state.incidents.map(row=>row.id===id?record:row)})
    return true
  }
  function submitInitialIncident(input:Pick<Incident,'location'|'description'|'photo'>){
    const state=read(),now=new Date()
    const session=operationalSession(state,now.getTime(),true),actor=session.actor
    if(!actor||!hasPermission(actor,'incidents.initial.create')||!input.location.trim()||!input.description.trim()||!validPhoto(input.photo)||(input.photo?.length??0)>6_700_000)return false
    const facts={type:'',date:'',time:'',location:input.location.trim(),description:input.description.trim(),
      people:'',observations:'',actions:'',evidence:'',photo:input.photo}
    const submittedAt=now.toISOString()
    const record:Incident={...facts,id:nextIncidentId(state.incidents),reporter:actor.name,personnel:'',status:'Open',reportStatus:'Draft',
      initialSubmission:{authorPersonId:actor.personId,reporterName:actor.name,submittedAt,facts,attribution:operationalAttribution(state,session,submittedAt)}}
    commit({...state,incidents:[record,...state.incidents]})
    return true
  }
  function changeIncidentCase(change:CaseChange){
    const state=read(),actor=sessionFor(state)
    const incident=state.incidents.find(row=>row.id===change.incidentId)
    if(!actor||!incident)return 'This incident is unavailable.'
    const record=state.incidentCases[incident.id]??{entries:[]}
    const save=(next:IncidentCase)=>{
      commit({...state,incidentCases:{...state.incidentCases,[incident.id]:next}})
      return null
    }
    const stamp=incidentStamp(actor)
    if(change.kind==='supplement'){
      if(actor.role!=='Security Guard'||incident.initialSubmission?.authorPersonId!==actor.personId)
        return 'This incident is unavailable.'
      const text=typeof change.text==='string'?change.text.trim():''
      if(!text||!validPhoto(change.photo))return 'Enter supplementary information and check the photo.'
      return save(appendCaseEntry(record,{...stamp,kind:'Guard supplement',text,photo:change.photo}))
    }
    if(change.kind==='save'||change.kind==='submit'||change.kind==='return'||change.kind==='finalize'){
      const result=changeFormalReport(record,incident,change,actor,stamp)
      if(typeof result==='string')return result
      if(change.kind==='save'){
        const next={...state,incidentCases:{...state.incidentCases,[incident.id]:{...record,report:result}}}
        commit(addActivity(next,actor,'Formal report draft saved','',{at:stamp.at,target:{kind:'formal',id:incident.id}}))
        return null
      }
      return save({...record,report:result})
    }
    if(!hasPermission(actor,'incidents.review'))return 'Only the Head can manage this case.'
    if(change.kind==='resolve'||change.kind==='reopen'){
      const status=change.kind==='resolve'?'Resolved':'Open'
      if(incident.status===status)return 'This incident is already '+status.toLowerCase()+'.'
      const kind=change.kind==='resolve'?'Incident resolved':'Incident reopened'
      commit({...state,incidents:state.incidents.map(row=>row.id===incident.id?{...row,status}:row),
        incidentCases:{...state.incidentCases,[incident.id]:appendCaseEntry(record,{...stamp,kind,from:incident.status,to:status})}})
      return null
    }
    if(change.kind==='note'){
      const text=typeof change.text==='string'?change.text.trim():''
      if(!text)return 'Enter a follow-up note.'
      return save(appendCaseEntry(record,{...stamp,kind:'Follow-up',text,shared:change.shared===true}))
    }
    if(change.kind==='assign'){
      if(record.report?.status==='Finalized')return 'The finalized report is locked.'
      const account=change.accountId?resolveSession(state.auth.accounts,change.accountId,state.people):null
      if(change.accountId&&(!account||account.role==='Security Head'||!hasPermission(account,'incidents.prepareFormalReport')))
        return 'Choose an active account with formal-report preparation permission.'
      if(record.preparer?.accountId===account?.accountId)return null
      const preparer=account?{accountId:account.accountId,personId:account.personId,name:account.name}:undefined
      return save({...appendCaseEntry(record,{...stamp,kind:'Preparer assigned',text:preparer?'Assigned to '+preparer.name:'Assignment removed'}),
        preparer,report:record.report?{...record.report,revision:record.report.revision+1}:undefined})
    }
    if(change.kind==='refer'){
      const office=typeof change.office==='string'?change.office.trim():''
      const reason=typeof change.reason==='string'?change.reason.trim():''
      const when=Date.parse(change.handoffAt)
      if(!office||!reason||!Number.isFinite(when)||when>Date.parse(stamp.at))return 'Enter the office, reason, and a handoff time up to now.'
      const final=record.report?.history.at(-1)
      if(change.linkReport&&final?.kind!=='Finalized')return 'Finalize a report before linking it.'
      return save(appendCaseEntry(record,{...stamp,kind:'Referral',office,reason,handoffAt:new Date(when).toISOString(),
        reportEventId:change.linkReport?final?.id:undefined}))
    }
    return 'This incident action is unavailable.'
  }
  function mayPrintIncident(incidentId:string,revision:number){
    const state=read(),report=state.incidentCases[incidentId]?.report
    return hasPermission(sessionFor(state),'incidents.approveFormalReport')&&report?.status==='Finalized'&&report.revision===revision
  }
  function changeItem(change:ItemChange){
    const state=read(),actor=sessionFor(state)
    if(!actor)return false
    const at=new Date().toISOString()
    const items=changeItemRecords(state.items,change,actor,at)
    if(items===state.items)return false
    const next={...state,items}
    commit(change.kind==='match'||change.kind==='dismiss'?addActivity(next,actor,
      change.kind==='match'?'Item match confirmed':'Item match dismissed','',{at,target:{kind:'items',id:change.id}}):next)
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
  function createItemRecord(id:string,input:Omit<ItemIntake,'date'|'time'>,form?:NewItemDocument){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'lostFound.record')||(form&&!hasPermission(actor,'lostFound.documents.write')))return false
    const now=new Date(),at=now.toISOString(),{date,time}=campusDateTime(now)
    const item=buildItemRecord(id,{...input,date,time},date)
    if(!item||state.items.some(existing=>existing.id===id)||
      (form&&(!ordinaryItemDocumentId(form.id)||form.itemId!==id||itemDocumentTemplate(item)!==form.template||state.itemDocuments.some(saved=>saved.id===form.id))))return false
    const recorded={...item,recordedBy:{actorId:actor.accountId,actorName:actor.name,at}}
    const document=form&&{...form,fields:{...form.fields,...itemDocumentPrefill(recorded)},
      createdAt:at,preparedBy:{id:actor.accountId,name:actor.name}}
    commit(addActivity({...state,items:[recorded,...state.items],itemDocuments:document?[document,...state.itemDocuments]:state.itemDocuments},
      actor,'Item report recorded','',{at,target:{kind:'items',id:item.id}}))
    return true
  }
  function editItemRecord(id:string,input:Omit<ItemIntake,'type'|'date'|'time'>){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'lostFound.edit'))return false
    const existing=state.items.find(item=>item.id===id)
    if(!existing||!canEditItem(state.items,existing)||(existing.type!=='Lost'&&existing.type!=='Found')||
      (input.photo!==existing.photo&&!validPhoto(input.photo)))return false
    const draft=buildItemRecord(id,{...input,type:existing.type,date:existing.date,time:existing.time},campusDateTime().date)
    if(!draft)return false
    const {name,category,location,description,reporter,reporterType,contact,brand,model,color,eventAt,photo,academicDetails}=draft
    const corrected={...existing,name,category,location,description,reporter,reporterType,contact,brand,model,color,eventAt,photo,
      academicDetails:input.academicDetails===undefined?existing.academicDetails:academicDetails}
    commit(addActivity({...state,items:state.items.map(item=>item.id===id?corrected:item)},actor,'Item report updated','',
      {target:{kind:'items',id}}))
    return true
  }
  function saveWeeklyDraft(draft:WeeklyDraftInput){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'schedule.draft.write')||!draft.id||!validWeeklyPeriod(draft)||
      overlappingDrafts(state.weeklyDrafts,draft,draft.id).some(row=>row.start===draft.start&&row.end===draft.end))return false
    const previous=state.weeklyDrafts.find(row=>row.id===draft.id)
    if(previous&&(!weeklyEditable(previous)||draft.expectedRevision!==(previous.revision??0)))return false
    if(!previous&&draft.expectedRevision!==undefined)return false
    const saved=canonicalWeeklyDraft(draft,previous,state.people,new Date().toISOString())
    if(!saved)return false
    const weeklyDrafts=previous?state.weeklyDrafts.map(row=>row.id===saved.id?saved:row):[...state.weeklyDrafts,saved]
    commit(addActivity({...state,weeklyDrafts},actor,'Weekly schedule draft saved','',{target:{kind:'schedule',id:saved.id},at:saved.updatedAt}))
    return true
  }
  function finalizeWeeklySchedule(draft:WeeklyDraftInput){
    const state=read(),actor=sessionFor(state)
    if(!actor||!hasPermission(actor,'schedule.finalize'))return 'This account cannot finalize schedules.'
    if(!draft.id||!validWeeklyPeriod(draft))return 'Enter a valid coverage period.'
    const previous=state.weeklyDrafts.find(row=>row.id===draft.id)
    if(previous?(!weeklyEditable(previous)||draft.expectedRevision!==(previous.revision??0)):draft.expectedRevision!==undefined)
      return 'This schedule has changed. Reopen the latest version.'
    const at=new Date().toISOString(),saved=canonicalWeeklyDraft(draft,previous,state.people,at)
    if(!saved)return 'Review the duty rows and personnel selections.'
    if(weeklyFinalizationIssues(saved,saved.id,state.weeklyDrafts,state.people).blocked)
      return 'Resolve the blocking validation issues before finalizing.'
    const changed:WeeklyDraft={...saved,status:'Finalized',finalization:{at,revision:saved.revision!,
      actor:{accountId:actor.accountId,personId:actor.personId,name:actor.name},snapshot:snapshotWeeklySchedule(saved)}}
    const weeklyDrafts=previous?state.weeklyDrafts.map(row=>row.id===changed.id?changed:row):[changed,...state.weeklyDrafts]
    commit(addActivity({...state,weeklyDrafts},actor,'Weekly schedule finalized','',{target:{kind:'schedule',id:changed.id},at}))
    return null
  }
  function getEffectiveDuties(from:string,to:string,options:Parameters<typeof effectiveDutyWindows>[4]={}){
    const state=read(),actor=sessionFor(state)
    if(!actor||(!hasPermission(actor,'schedule.draft.read')&&!hasPermission(actor,'dashboard.ownDuties')))return []
    const windows=effectiveDutyWindows(finalizedDutySchedules(state.weeklyDrafts).schedules,state.reassignments,from,to,
      actor.role==='Security Guard'?{...options,personId:actor.personId}:options)
    return structuredClone(actor.role==='Security Guard'?windows.map(row=>({...row,duty:{...row.duty,personnel:row.personnel}})):windows)
  }
  function changeReassignment(change:ReassignmentChange){
    const state=read(),actor=sessionFor(state),now=new Date().getTime()
    if(!actor||!hasPermission(actor,change.kind==='request'?'reassignment.request':'reassignment.approve'))
      return 'This account cannot take that action.'
    const inputs={schedules:finalizedDutySchedules(state.weeklyDrafts).schedules,reassignmentRecords:state.reassignments,people:state.people}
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
      commit(addActivity({...state,reassignments:[row,...state.reassignments]},actor,'Temporary reassignment requested','',
        {target:{kind:'reassignment',id:row.id},at:new Date(now).toISOString()}))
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
    commit(addActivity({...state,reassignments},actor,'Temporary reassignment '+label,'',
      {target:{kind:'reassignment',id:row.id},at:new Date(now).toISOString()}))
    return null
  }
  function lookupReturningVisitor(fullName:string){
    returningSelection=undefined
    const state=read(),{actor,duty,gate}=operationalSession(state,new Date().getTime())
    if(!actor||actor.role!=='Security Guard'||!hasPermission(actor,'visitors.identity.lookup')||!duty||!gate||!canUseGate(actor,gate))
      return {message:'A finalized RFID entrance duty is required to look up a returning visitor.'}
    const matches=exactReturningProfiles(state.visitor.profiles,fullName)
    if(matches.length>1)return {message:'More than one record matches this name. Contact the Security Head to verify the visitor.'}
    if(!matches.length)return {}
    const token=crypto.randomUUID(),profile=matches[0]
    returningSelection={sessionKey:state.auth.sessionKey,token,dutyId:duty.id,profileId:profile.id,fullName}
    return {token,name:visitorName(profile)}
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
    if(input.type==='checkIn'&&session.actor?.role==='Security Guard')
      input={...input,input:{...input.input,gate:input.input.gate??session.gate}}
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
      changePersonnel:protect(changePersonnel,undefined),
      saveIncident:protect(saveIncident,false),submitInitialIncident:protect(submitInitialIncident,false),
      changeIncidentCase:protect(changeIncidentCase,'Your session has ended.'),mayPrintIncident:protect(mayPrintIncident,false),
      mayPrintSecuritySummary:protect(()=>hasPermission(sessionFor(read()),'reports.read'),false),
      changeItem:protect(changeItem,false),confirmItemRelease:protect(confirmItemRelease,false),
      saveItemDocument:protect(saveItemDocument,false),createItemRecord:protect(createItemRecord,false),editItemRecord:protect(editItemRecord,false),
      saveWeeklyDraft:protect(saveWeeklyDraft,false),finalizeWeeklySchedule:protect(finalizeWeeklySchedule,'Your session has ended.'),
      getEffectiveDuties:protect(getEffectiveDuties,[]),changeReassignment:protect(changeReassignment,'Your session has ended.'),
      lookupReturningVisitor:protect(lookupReturningVisitor,{message:'Your session has ended.'}),
      clearReturningLookup:protect(clearReturningLookup,undefined),
      checkInVisitor:protect(checkInVisitor,''),checkOutVisitor:protect(checkOutVisitor,''),
    }
  }
  return {enterDemo,signIn,logout,manageAccount,changePersonnel,saveIncident,submitInitialIncident,changeItem,confirmItemRelease,
    saveItemDocument,createItemRecord,editItemRecord,saveWeeklyDraft,finalizeWeeklySchedule,checkInVisitor,checkOutVisitor,forSession}
}
