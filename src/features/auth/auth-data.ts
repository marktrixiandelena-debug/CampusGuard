import type { Activity, Person, Visit } from '../../data/data.ts'

export type UserRole='Security Head'|'Detachment Officer'|'Security Guard'
export type Permission=
  |'dashboard.read'|'dashboard.overview'|'dashboard.ownDuties'|'help.read'
  |'accounts.manage'|'account.pin.change'|'reports.read'|'personnel.read'|'personnel.private.read'|'personnel.write'|'personnel.activity.read'
  |'deployment.read'|'schedule.draft.read'|'schedule.draft.write'
  |'visitors.read'|'visitors.monitor'|'visitors.identity.lookup'|'visitors.identity.lookup.all'|'visitors.checkIn'|'visitors.checkOut'
  |'incidents.read'|'incidents.review'|'incidents.own.read'|'incidents.initial.create'|'incidents.prepareFormalReport'|'incidents.approveFormalReport'
  |'lostFound.read'|'lostFound.record'|'lostFound.edit'|'lostFound.documents.write'|'lostFound.match'|'lostFound.verify'|'lostFound.recover'|'lostFound.turnover.preview'|'lostFound.release'
  |'schedule.finalize'|'reassignment.request'|'reassignment.approve'
export type AccountSummary={id:string;role:UserRole;personId:string;enabled:boolean;gates:string[];prepareFormalReport:boolean}
export type MockAccount=AccountSummary & {credential:string}
export type SessionUser={accountId:string;name:string;role:UserRole;personId:string;gates:string[];prepareFormalReport:boolean}
export const securityGates=['Gate 1 (Main)','Gate 2 (Side)']
export const headAccountId='ACCOUNT-HEAD'
export const headPersonId='PERSON-HEAD'
export const demoAccountIds={
  'Security Head':headAccountId,
  'Detachment Officer':'ACCOUNT-DEMO-OFFICER',
  'Security Guard':'ACCOUNT-DEMO-GUARD',
} satisfies Record<UserRole,string>

const permissions:Record<UserRole,readonly Permission[]>={
  'Security Head':[
    'dashboard.read','dashboard.overview','help.read','accounts.manage','reports.read',
    'personnel.read','personnel.private.read','personnel.write','personnel.activity.read','deployment.read',
    'schedule.draft.read','schedule.draft.write','visitors.read','visitors.identity.lookup','visitors.identity.lookup.all','visitors.checkIn','visitors.checkOut',
    'incidents.read','incidents.initial.create','incidents.review','incidents.prepareFormalReport','incidents.approveFormalReport',
    'lostFound.read','lostFound.record','lostFound.edit','lostFound.documents.write','lostFound.match','lostFound.verify','lostFound.recover','lostFound.turnover.preview','lostFound.release',
    'schedule.finalize','reassignment.approve',
  ],
  'Detachment Officer':['dashboard.read','help.read','personnel.read','schedule.draft.read','schedule.draft.write','schedule.finalize','visitors.monitor','incidents.initial.create','incidents.own.read','reassignment.request',
    'lostFound.read','lostFound.record','lostFound.edit','lostFound.documents.write','lostFound.match','lostFound.verify','lostFound.recover','lostFound.turnover.preview'],
  'Security Guard':['dashboard.read','dashboard.ownDuties','account.pin.change','help.read','visitors.read','visitors.identity.lookup','visitors.checkIn','visitors.checkOut','incidents.own.read','incidents.initial.create'],
}

export function hasPermission(user:Pick<SessionUser,'role'|'prepareFormalReport'>|null,permission:Permission){
  if(!user)return false
  if(!Object.hasOwn(permissions,user.role))return false
  return permissions[user.role].includes(permission)||
    (permission==='incidents.prepareFormalReport'&&user.role==='Detachment Officer'&&user.prepareFormalReport===true)
}

export function accountName(account:AccountSummary|undefined,people:Person[]){
  return people.find(person=>person.id===account?.personId)?.name||'Not Recorded'
}

export function resolveSession(accounts:readonly AccountSummary[],sessionId:string|null,people:readonly Person[]):SessionUser|null{
  const account=accounts.find(row=>row.id===sessionId)
  const person=people.find(row=>row.id===account?.personId)
  if(!account?.enabled||person?.status!=='Active'||!Object.hasOwn(permissions,account.role))return null
  return {accountId:account.id,name:person.name,role:account.role,personId:person.id,prepareFormalReport:account.prepareFormalReport,
    gates:account.role==='Security Head'?[...securityGates]:[]}
}

export function canDeactivatePersonnel(accounts:readonly AccountSummary[],personId:string){
  return !accounts.some(account=>account.id===headAccountId&&account.personId===personId)
}

const routePermissions:Readonly<Record<string,Permission>>={
  '/dashboard':'dashboard.read','/visitors':'visitors.read','/help':'help.read','/analytics':'reports.read','/reports':'reports.read',
  '/incidents':'incidents.read','/my-incidents':'incidents.own.read','/incident-reports':'incidents.prepareFormalReport','/lost-found':'lostFound.read','/accounts':'accounts.manage',
  '/my-duty':'dashboard.ownDuties','/my-activity':'dashboard.ownDuties','/my-account':'dashboard.ownDuties',
  '/personnel':'personnel.read','/personnel/activity-history':'personnel.activity.read',
  '/personnel/assignments':'deployment.read','/personnel/campus-posts':'deployment.read','/personnel/duty-schedule/selected-shift':'deployment.read',
  '/personnel/duty-schedule':'schedule.draft.read','/personnel/duty-schedule/new':'schedule.draft.write',
}

export function canAccessPath(user:SessionUser|null,path:string){
  const key=path.replace(/\/+$/,'')||'/'
  if(key==='/visitors'&&hasPermission(user,'visitors.monitor'))return true
  if(key==='/visitors'&&user?.role==='Security Guard')return user.gates.some(gate=>canUseGate(user,gate))
  const permission=routePermissions[key]??(/^\/incident-reports\/[^/]+$/.test(key)?'incidents.prepareFormalReport':
    /^\/personnel\/duty-schedule\/draft\/[^/]+$/.test(key)?'schedule.draft.read':undefined)
  return !!permission&&hasPermission(user,permission)
}

export const canUseGate=(user:SessionUser|null,gate:string,action:'visitors.checkIn'|'visitors.checkOut'='visitors.checkIn')=>
  hasPermission(user,action)&&securityGates.includes(gate)&&!!user?.gates.includes(gate)
export const mayViewVisit=(user:SessionUser|null,visit:Visit)=>
  hasPermission(user,'visitors.read')&&securityGates.includes(visit.gate)&&!!user?.gates.includes(visit.gate)

function credentialError(role:UserRole,credential:string){
  if(role==='Security Guard')return /^[0-9]{6}$/.test(credential)?'':'Enter a six-digit PIN.'
  return credential.length>=8&&credential.trim()?'':'Use at least eight characters for the password.'
}

export function bootstrapHead(input:{name?:string;uncId?:string;password?:string}){
  const name=input.name?.trim(),uncId=input.uncId?.trim(),password=input.password??''
  if(!name&&!uncId&&!password)return {status:'unconfigured' as const,people:[] as Person[],accounts:[] as MockAccount[]}
  if(!name||!uncId||credentialError('Security Head',password))return {status:'invalid' as const,people:[] as Person[],accounts:[] as MockAccount[]}
  const person:Person={id:headPersonId,name,uncId,status:'Active',position:'Senior Security Personnel',contact:'',organizationalResponsibility:'Security Head'}
  const account:MockAccount={id:headAccountId,personId:person.id,role:'Security Head',enabled:true,gates:[],prepareFormalReport:false,credential:password}
  return {status:'ready' as const,people:[person],accounts:[account]}
}

export type AccountChange=
  |{kind:'create';role:'Detachment Officer'|'Security Guard';personId:string;credential:string;gates?:string[]}
  |{kind:'access';accountId:string;gates:string[]}
  |{kind:'enabled';accountId:string;enabled:boolean}
  |{kind:'reset';accountId:string;credential:string;confirmation:string;currentCredential?:string}
  |{kind:'formalReport';accountId:string;granted:boolean}
export type AuthResult={requestId:string;ok:boolean;message?:string;errors:Record<string,string>}
export type PinChange={currentCredential:string;credential:string;confirmation:string}
export type AuthState={accounts:MockAccount[];sessionId:string|null;sessionKey:string|null;result:AuthResult|null;activities:Activity[];demoMode:boolean}
export type AuthAction=
  |{type:'login';requestId:string;uncId:string;credential:string;people:Person[]}
  |{type:'enter-demo';requestId:string;role:UserRole;people:Person[]}
  |{type:'logout'}
  |{type:'change-pin';requestId:string;change:PinChange;people:Person[];date:string;time:string}
  |{type:'manage';requestId:string;newAccountId:string;change:AccountChange;people:Person[];date:string;time:string}

export function authReducer(state:AuthState,action:AuthAction):AuthState{
  if(action.type==='logout')return {...state,sessionId:null,sessionKey:null,result:null}
  const errors:Record<string,string>={}
  const fail=()=>({...state,result:{requestId:action.requestId,ok:false,errors}})
  const signedIn=(accountId:string)=>({...state,sessionId:accountId,sessionKey:action.requestId,result:{requestId:action.requestId,ok:true,errors:{}}})
  if(action.type==='enter-demo'){
    if(state.demoMode&&!state.sessionId&&Object.hasOwn(demoAccountIds,action.role)){
      const accountId=demoAccountIds[action.role]
      if(resolveSession(state.accounts,accountId,action.people)?.role===action.role)return signedIn(accountId)
    }
    errors.form='Demo access is unavailable.'
    return fail()
  }
  if(action.type==='login'){
    const uncId=action.uncId.trim()
    if(!uncId)errors.uncId='Enter your UNC ID Number.'
    if(!action.credential)errors.credential='Enter your password or PIN.'
    if(Object.keys(errors).length)return fail()
    const profiles=action.people.filter(person=>person.uncId===uncId)
    const accounts=state.accounts.filter(account=>account.personId===profiles[0]?.id)
    const account=accounts[0]
    if(!state.sessionId&&profiles.length===1&&accounts.length===1&&account.credential===action.credential&&resolveSession(state.accounts,account.id,action.people))return signedIn(account.id)
    errors.form='The credentials are incorrect or this account is unavailable.'
    return fail()
  }
  const actor=resolveSession(state.accounts,state.sessionId,action.people)
  if(!actor||!hasPermission(actor,action.type==='change-pin'?'account.pin.change':'accounts.manage')){
    errors.form=action.type==='change-pin'?'PIN changes require an active Guard session.':'Only the Security Head can manage accounts.'
    return fail()
  }
  const finish=(account:MockAccount,event:string,message:string,detail='',invalidate=false)=>{
    const target=accountName(account,action.people)
    const activity:Activity={id:action.requestId,date:action.date,time:action.time,event,detail:[target,account.id,detail].filter(Boolean).join(' · '),
      actor:actor.name,actorId:actor.accountId,personId:actor.personId}
    return {...state,accounts:action.type==='manage'&&action.change.kind==='create'?[...state.accounts,account]:state.accounts.map(row=>row.id===account.id?account:row),
      sessionId:invalidate&&state.sessionId===account.id?null:state.sessionId,
      sessionKey:invalidate&&state.sessionId===account.id?null:state.sessionKey,
      result:{requestId:action.requestId,ok:true,message,errors:{}},activities:[activity,...state.activities]}
  }
  if(action.type==='change-pin'){
    const account=state.accounts.find(row=>row.id===actor.accountId)!
    const {currentCredential,credential,confirmation}=action.change
    if(currentCredential!==account.credential)errors.currentCredential='Enter your current PIN.'
    const error=credentialError(account.role,credential)
    if(error)errors.credential=error
    if(!confirmation||confirmation!==credential)errors.confirmation='Confirm the new PIN.'
    if(Object.keys(errors).length)return fail()
    return finish({...account,credential},'Account PIN changed','PIN changed. Sign in again.','',true)
  }
  const change=action.change
  if(change.kind==='access'||(change.kind==='create'&&change.gates?.length)){
    errors.form='Guard gate access is determined by finalized RFID entrance duties.'
    return fail()
  }
  if(change.kind==='create'){
    if(change.role!=='Detachment Officer'&&change.role!=='Security Guard')errors.role='Choose an available account role.'
    const profile=action.people.find(person=>person.id===change.personId)
    if(profile?.status!=='Active'||!profile.uncId.trim()||action.people.filter(person=>person.uncId===profile.uncId).length!==1)
      errors.personId='Choose an active personnel profile with a unique UNC ID Number.'
    if(state.accounts.some(account=>account.personId===change.personId))errors.personId='This person already has an account.'
    if(!action.newAccountId||state.accounts.some(account=>account.id===action.newAccountId))errors.form='The account reference is already in use.'
    const error=credentialError(change.role,change.credential)
    if(error)errors.credential=error
    if(Object.keys(errors).length)return fail()
    const account:MockAccount={id:action.newAccountId,role:change.role,personId:change.personId,enabled:true,credential:change.credential,
      gates:[],prepareFormalReport:false}
    return finish(account,'Account created',change.role+' account created.',change.role)
  }
  const account=state.accounts.find(row=>row.id===change.accountId)
  if(!account){errors.form='Select an existing account.';return fail()}
  if(change.kind==='formalReport'&&change.granted&&account.role!=='Detachment Officer')
    errors.form='Formal report preparation can be granted to Detachment Officers.'
  if(change.kind==='enabled'){
    if(account.role==='Security Head')errors.form='The bootstrap Head account must remain enabled.'
    else if(change.enabled&&!action.people.some(person=>person.id===account.personId&&person.status==='Active'))
      errors.form='Activate the personnel profile before enabling this account.'
  }
  if(change.kind==='reset'){
    if(account.role==='Security Head'&&(actor.accountId!==account.id||change.currentCredential!==account.credential))
      errors.currentCredential='Enter your current password.'
    const error=credentialError(account.role,change.credential)
    if(error)errors.credential=error
    if(!change.confirmation)errors.confirmation='Confirm the new credential.'
    else if(change.confirmation!==change.credential)errors.confirmation='The confirmation does not match.'
  }
  if(Object.keys(errors).length)return fail()
  switch(change.kind){
    case 'enabled':
      return finish({...account,enabled:change.enabled},change.enabled?'Account enabled':'Account disabled',
        change.enabled?'Account enabled.':'Account disabled.','',!change.enabled)
    case 'reset':
      return finish({...account,credential:change.credential},'Account credential reset',
        account.role==='Security Guard'?'PIN reset.':'Password reset.','',true)
    case 'formalReport':
      return finish({...account,prepareFormalReport:change.granted},'Formal report permission changed',
        change.granted?'Formal report preparation granted.':'Formal report preparation grant removed.',
        change.granted?'Formal report preparation granted':'Formal report preparation grant removed')
  }
}
