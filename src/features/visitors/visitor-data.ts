import type { Assignment, OperationalAttribution, Person, Visit, VisitorAssignment } from '../../data/data.ts'
import { canUseGate, hasPermission, mayViewVisit, securityGates } from '../auth/auth-data.ts'
import type { SessionUser } from '../auth/auth-data.ts'

export type VisitorProfile={id:string}&({fullName:string;firstName?:never;middleName?:never;lastName?:never;idType?:never}|
  {fullName?:never;firstName:string;middleName?:string;lastName:string;idType:string})
export type MonitoredVisit=Pick<Visit,'id'|'date'|'time'|'gate'|'entryAt'|'exitAt'|'exitGate'|'status'|'outcome'>
export const visitorGates=securityGates
// shortcut: gate-to-post relationships are unconfirmed; populate only after UNC confirms them.
export const visitorGatePosts:Readonly<Record<string,string>>={}
export const visitorName=(p:VisitorProfile)=>p.fullName??[p.firstName,p.middleName,p.lastName].filter(Boolean).join(' ')
const cleanName=(s:string)=>s.trim().replace(/\s+/g,' ')
const normalized=(s:string)=>cleanName(s).toLowerCase()
const identityReferral='This check-in could not be completed. Contact the Security Head for assistance.'
export const checkoutReferral='Contact the Security Head if you cannot check out a visitor at their original entrance.'

export function monitoredVisits(actor:SessionUser|null,visits:readonly Visit[]):MonitoredVisit[]{
  if(!hasPermission(actor,'visitors.monitor'))return []
  return visits.filter(visit=>visitorGates.includes(visit.gate)).map(withVisitorEntryClock).map(({id,date,time,gate,entryAt,exitAt,exitGate,status,outcome})=>
    ({id,date,time,gate,entryAt,exitAt,exitGate,status,outcome}))
}

export function exactReturningProfiles(profiles:readonly VisitorProfile[],fullName:string){
  const name=normalized(fullName)
  return name.includes(' ')?profiles.filter(profile=>normalized(visitorName(profile))===name):[]
}
export function matchingVisitors(profiles:VisitorProfile[],query:string){
  const text=normalized(query)
  if(text.length<2)return []
  const exact=exactReturningProfiles(profiles,query)
  if(exact.length>=5)return exact.slice(0,5)
  return [...exact,...profiles.filter(p=>!exact.includes(p)&&text.split(' ').every(part=>normalized(visitorName(p)).includes(part)))].slice(0,5)
}
export function campusDateTime(at=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(at)
  const value=(name:string)=>parts.find(p=>p.type===name)!.value
  return {date:`${value('year')}-${value('month')}-${value('day')}`,time:`${value('hour')}:${value('minute')}`,seconds:`${value('hour')}:${value('minute')}:${value('second')}`}
}
export function recordedInstant(at?:string){
  return at&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(at)?Date.parse(at):NaN
}
export function visitorPeriodMatches(date:string,period:string,today:string){
  if(period==='All')return true
  if(period==='Month')return date.slice(0,7)===today.slice(0,7)
  if(period==='Week'){
    const monday=new Date(today+'T00:00:00Z'),weekday=(monday.getUTCDay()+6)%7
    monday.setUTCDate(monday.getUTCDate()-weekday)
    const sunday=new Date(monday);sunday.setUTCDate(sunday.getUTCDate()+6)
    return date>=monday.toISOString().slice(0,10)&&date<=sunday.toISOString().slice(0,10)
  }
  return date===today
}
export function visitorSummary(visits:(MonitoredVisit&Partial<Pick<Visit,'vehicle'>>)[],today:string){
  const records=[...new Map(visits.map(visit=>[visit.id,visit])).values()]
  const entries=admittedVisits(records,today,today)
  return {inside:records.filter(canCheckOut).length,entries:entries.length,vehicles:entries.filter(v=>v.vehicle&&v.vehicle!=='No').length,denied:records.filter(v=>withVisitorEntryClock(v).date===today&&v.outcome==='Denied').length}
}
export function withVisitorEntryClock<T extends Pick<Visit,'date'|'time'|'entryAt'>>(visit:T):T{
  const at=recordedInstant(visit.entryAt)
  if(!Number.isFinite(at))return visit.entryAt?{...visit,entryAt:undefined}:visit
  const {date,time}=campusDateTime(new Date(at))
  return {...visit,date,time}
}
export function admittedVisits<T extends MonitoredVisit>(records:readonly T[],from:string,to:string){
  return [...new Map(records.map(visit=>[visit.id,visit])).values()].map(withVisitorEntryClock)
    .filter(visit=>visit.outcome==='Entered'&&visit.date>=from&&visit.date<=to)
}
export function visitorEntryTimestamp(visit:Pick<Visit,'date'|'time'|'entryAt'>){
  const recorded=recordedInstant(visit.entryAt)
  const legacy=Date.parse(`${visit.date}T${visit.time}+08:00`)
  const at=Number.isFinite(recorded)?recorded:legacy
  return Number.isFinite(at)?new Date(at).toISOString():''
}
export const canCheckOut=(visit:Pick<Visit,'status'|'outcome'>)=>visit.status==='Inside'&&visit.outcome==='Entered'
export const visitorCustodyLabel=(visit:Visit)=>visit.idDeposited===undefined?'Not Recorded':!visit.idDeposited?'Not Deposited':visit.idReturned?'Returned':visit.status==='Inside'?'Held':'Return Pending'
export function snapshotVisitorAssignment(gate:string,date:string,time:string,assignments:Assignment[],mapping=visitorGatePosts):VisitorAssignment|undefined{
  const post=mapping[gate]
  if(!post)return undefined
  const matching=assignments.filter(a=>a.location===post&&a.date===date&&a.start<=time&&time<a.end)
  const shifts=new Set(matching.map(a=>a.start+'|'+a.end))
  if(shifts.size!==1)return undefined
  return {post,date,start:matching[0].start,end:matching[0].end,personIds:[...new Set(matching.map(a=>a.personId))]}
}

export type CheckInInput={profileId?:string;lookupToken?:string;differentPerson?:boolean;fullName:string;purpose:string;idDeposited:string;gate?:string;identityVerified:boolean}
export type CheckOutInput={visitId:string;gate:string;departed:boolean;idReturned:boolean}
export type VisitorResult={requestId:string;ok:boolean;visitId?:string;message?:string;errors:Record<string,string>;dutyId?:string}
export type VisitorState={profiles:VisitorProfile[];visits:Visit[];result:VisitorResult|null}
type TransactionContext={people:Person[];assignments:Assignment[];actor:SessionUser|null;attribution?:OperationalAttribution;dutyId?:string;returningProfileId?:string}
export type VisitorAction=({type:'checkIn';input:CheckInInput;visitId:string;newProfileId:string}|{type:'checkOut';input:CheckOutInput})&{requestId:string;at:string;context:TransactionContext}
export function visitorReducer(state:VisitorState,action:VisitorAction):VisitorState{
  if(state.result?.requestId===action.requestId)return state
  const errors:Record<string,string>={}
  const actor=action.context.actor
  const transactionPermission=action.type==='checkIn'?'visitors.checkIn':'visitors.checkOut'
  if(!actor)errors.form='Sign in before recording visitor transactions.'
  if(!canUseGate(actor,action.input.gate??'',transactionPermission))errors.gate=actor?.role==='Security Guard'
    ?action.type==='checkOut'?checkoutReferral:'A finalized RFID entrance duty is required at the entry gate.'
    :'Choose a gate authorized for your account.'
  if(actor?.role==='Security Guard'&&!action.context.people.some(p=>p.id===actor.personId&&p.status==='Active'))errors.form='Your personnel profile is unavailable. Contact the Security Head.'
  if(!Number.isFinite(Date.parse(action.at)))errors.form='The transaction time is invalid. Try again.'
  const result={requestId:action.requestId,dutyId:action.context.dutyId,errors}
  const fail=():VisitorState=>({...state,result:{...result,ok:false}})
  if(!hasPermission(actor,transactionPermission))return fail()
  if(action.type==='checkIn'){
    const input=action.input
    const fullLookup=hasPermission(actor,'visitors.identity.lookup.all')
    const name=cleanName(input.fullName)
    if(!name.includes(' '))errors.fullName='Enter the visitor’s full name.'
    if(!input.purpose.trim())errors.purpose='Enter the purpose of the visit.'
    if(!['Yes','No'].includes(input.idDeposited))errors.idDeposited='Choose whether an ID was deposited.'
    if(input.identityVerified!==true)errors.identityVerified='Verify the visitor identity before check-in.'
    const matches=exactReturningProfiles(state.profiles,name)
    const selectedId=fullLookup?input.profileId:input.profileId?undefined:action.context.returningProfileId
    const saved=matches.find(p=>p.id===selectedId)
    const differentPerson=fullLookup&&input.differentPerson===true&&!input.profileId&&matches.length>0
    if((input.profileId||input.lookupToken)&&!saved)errors.profile=fullLookup
      ?'Select a profile that matches the visitor’s name.':identityReferral
    if(!saved&&matches.length&&!differentPerson)errors.profile=fullLookup
      ?'Select an existing profile or confirm this is a different person.'
      :matches.length>1?'More than one record matches this name. Contact the Security Head to verify the visitor.':identityReferral
    const activeVisit=state.visits.find(v=>v.status==='Inside'&&saved&&v.profileId===saved.id)
    if(activeVisit)errors.form=fullLookup||mayViewVisit(actor,activeVisit)?'This visitor is already recorded Inside. Check the existing visit before continuing.':identityReferral
    // shortcut: use exact names for unlinked legacy visits until they can be verified and linked.
    const legacyVisit=!differentPerson&&state.visits.find(v=>v.status==='Inside'&&!v.profileId&&normalized(v.name)===normalized(name))
    if(legacyVisit)errors.form=fullLookup||mayViewVisit(actor,legacyVisit)?'A legacy visit with this name is still Inside. Review that visit before checking in again.':identityReferral
    if(!action.visitId||state.visits.some(v=>v.id===action.visitId))errors.form='This check-in has already been recorded. Open the existing visit.'
    if(!saved&&(!action.newProfileId||state.profiles.some(p=>p.id===action.newProfileId)))errors.profile='The profile reference is invalid. Try again.'
    const gate=input.gate
    if(Object.keys(errors).length||!gate)return fail()
    const profile=saved||{id:action.newProfileId,fullName:name}
    const when=campusDateTime(new Date(action.at))
    const visit:Visit={id:action.visitId,profileId:profile.id,name:visitorName(profile),identification:'Not Recorded',date:when.date,time:when.time,gate,purpose:input.purpose.trim(),vehicle:'No',pass:'None',status:'Inside',outcome:'Entered',entryAt:action.at,entryGuardId:actor?.role==='Security Guard'?actor.personId:undefined,entryActorId:actor!.accountId,idDeposited:input.idDeposited==='Yes',idReturned:false,entryAssignment:snapshotVisitorAssignment(gate,when.date,when.time,action.context.assignments),entryAttribution:action.context.attribution}
    return {profiles:saved?state.profiles:[profile,...state.profiles],visits:[visit,...state.visits],result:{...result,ok:true,visitId:visit.id}}
  }
  const visit=state.visits.find(v=>v.id===action.input.visitId&&mayViewVisit(actor,v))
  if(!visit||!canCheckOut(visit))errors.form=!visit&&actor?.role==='Security Guard'
    ?checkoutReferral:'Only a visitor currently Inside with an admitted entry can be checked out. This visit may already have changed.'
  if(visit&&(action.input.gate!==visit.gate||!canUseGate(actor,visit.gate,'visitors.checkOut')))
    errors.form='Check-out must use the authorized original entry gate.'
  if(action.input.departed!==true)errors.departed='Confirm that the visitor has departed.'
  if(visit?.entryAt&&Date.parse(action.at)<Date.parse(visit.entryAt))errors.form='Exit time cannot be earlier than entry. Check the device clock.'
  if(Object.keys(errors).length||!visit)return fail()
  const when=campusDateTime(new Date(action.at))
  const input=action.input
  const updated:Visit={...visit,status:'Exited',exitAt:action.at,exitGate:visit.gate,exitGuardId:actor?.role==='Security Guard'?actor.personId:undefined,exitActorId:actor!.accountId,exitAssignment:snapshotVisitorAssignment(visit.gate,when.date,when.time,action.context.assignments),exitAttribution:action.context.attribution,...(visit.idDeposited===true?{idReturned:visit.idReturned===true||input.idReturned===true}:{})}
  return {...state,visits:state.visits.map(v=>v.id===visit.id?updated:v),result:{...result,ok:true,visitId:visit.id,message:`${visit.name} checked out.${visit.idDeposited===true&&!updated.idReturned?' ID return remains unresolved.':''}`}}
}
