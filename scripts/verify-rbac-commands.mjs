import assert from 'node:assert/strict'
import { createStoreCommands, initialStoreState, operationalSession, sessionFor, sessionKeyFor } from '../src/app/store-commands.ts'
import { demoGateSchedule } from '../src/app/demo-duty.ts'
import { finalizedDutySchedules, rfidEntranceGate } from '../src/features/personnel/deployment.ts'
import { effectiveDutyWindows, reassignmentStatus } from '../src/features/personnel/reassignment.ts'
import { reportPacket } from '../src/features/incidents/incident-workflow.ts'
import { visibleLostFoundItems } from '../src/features/lost-found/item-matching.ts'
import { canAccessPath, hasPermission } from '../src/features/auth/auth-data.ts'
import { ownIncidentReports } from '../src/features/incidents/incident-data.ts'
import { projectOperationalActivity } from '../src/features/dashboard/operational-activity.ts'
import { weeklyDuties } from '../src/features/personnel/weekly-duty-template.ts'
import { copyWeeklySelections, previousWeeklyDraft } from '../src/features/personnel/weekly-draft.ts'
import { initialRecords } from './fixtures/sample-records.ts'
import { campusDateTime } from '../src/features/visitors/visitor-data.ts'

let state=initialStoreState(initialRecords)
const rosterKey='2026-10-19|06:00|14:00'
const {id:incidentId,reportStatus,...incident}=state.incidents[0]
const officerProfile=state.people.find(person=>person.id==='SEC-002')
const found=state.items.find(item=>item.type==='Found'&&item.status==='In Custody')
const lost=state.items.find(item=>item.type==='Lost'&&item.status==='Unresolved'&&!item.matchedId)
state={...state,rosterStates:{[rosterKey]:'Checked',keep:'Draft'},mapPhoto:'data:image/png;base64,AA==',items:[
  {...found,matchedId:lost.id,ownershipVerified:true,claimant:'Fictional recipient',verification:{idType:'Student ID',at:'2026-10-19T04:00:00Z',actorId:'ACCOUNT-HEAD',actorName:'Head'}},
  {...lost,matchedId:found.id},
  ...state.items.filter(item=>item.id!==lost.id&&item.id!==found.id),
]}
const commands=createStoreCommands(()=>state,next=>{state=next})
const headPassword=state.auth.accounts.find(account=>account.id==='ACCOUNT-HEAD').credential
const profile={uncId:'00-01010',name:'Test personnel',position:'Security Guard',contact:''}
const incidentPatch={...incident,description:'Updated description'}
const intake={type:'Found',name:'Test umbrella',description:'Blue handle',location:'Library',date:'2026-10-19',time:'08:00',
  reporter:'Test guard',reporterType:'Guard',category:'Personal Items',contact:''}
const release={itemId:found.id,recipient:'Fictional recipient',location:'Security Office',remarks:'',confirmed:true,recoverLinked:true}
const draft={id:'test-draft',start:'2026-11-30',end:'2026-12-05',updatedAt:'2026-11-30T00:00:00Z',duties:weeklyDuties}
const document={id:'test-report',itemId:found.id,template:'found',fields:{}}
const deniedWrites=[
  ()=>commands.changePersonnel({kind:'register',profile,status:'Active'}),
  ()=>commands.changePersonnel({kind:'edit',id:'SEC-001',profile}),
  ()=>commands.changePersonnel({kind:'status',id:'SEC-001',status:'Inactive'}),
  ()=>commands.changePersonnel({kind:'photo',id:'SEC-001',photo:'data:image/png;base64,AA=='}),
  ()=>commands.saveIncident(incidentPatch),
  ()=>commands.saveIncident(incidentPatch,incidentId),
  ()=>commands.confirmItemRelease({...release,actor:{role:'Security Head',accountId:'ACCOUNT-HEAD'}}),
]
const itemWrites=[
  ()=>commands.createItemRecord('TEST-FOUND',intake),
  ()=>commands.createItemRecord('TEST-FOUND',intake,{...document,itemId:'TEST-FOUND'}),
  ()=>commands.saveItemDocument(document),
  ()=>commands.changeItem({kind:'match',id:lost.id,candidateId:found.id}),
  ()=>commands.changeItem({kind:'dismiss',id:lost.id,candidateId:found.id}),
  ()=>commands.changeItem({kind:'verify',id:found.id,claimant:'Fictional claimant',evidence:'Test evidence',idType:'Student ID',confirmed:true}),
  ()=>commands.changeItem({kind:'recover',id:lost.id,confirmed:true}),
  ()=>commands.editItemRecord('TEST-FOUND',intake),
]
function assertDeniedWrites(label,{allowWeeklyDraft=false,allowItemWrites=false}={}){
  const before=state
  const contents=structuredClone(state)
  const writes=[...deniedWrites,...(allowItemWrites?[]:itemWrites),...(allowWeeklyDraft?[]:[()=>commands.saveWeeklyDraft(draft)])]
  for(const write of writes){
    assert.ok(!write(),label)
    assert.equal(state,before,label)
    assert.deepEqual(state,contents,label)
  }
}
const visitInput={fullName:'RBAC Test',purpose:'Admissions',
  idDeposited:'No',identityVerified:true,gate:'Gate 1 (Main)',guardId:'SEC-006'}
function assertDeniedVisit(write,label){
  const before=state
  write()
  assert.equal(state.visitor.result.ok,false,label)
  assert.equal(state.visitor.visits,before.visitor.visits,label)
  assert.equal(state.visitor.profiles,before.visitor.profiles,label)
  assert.deepEqual({...state,visitor:before.visitor},before,label)
}

assertDeniedWrites('anonymous commands denied')
assertDeniedVisit(()=>commands.checkInVisitor(visitInput),'anonymous check-in denied')
commands.signIn('00-00990',headPassword)
const head=sessionFor(state)
assert.ok(hasPermission(head,'schedule.finalize'))
assert.ok(hasPermission(head,'reassignment.approve'))
assert.ok(!canAccessPath(head,'/personnel/unknown'))
assert.ok(!canAccessPath(head,'/personnel/personnel'))
assert.ok(!canAccessPath(head,'/personnel/duty-schedule/draft/anything/extra'))
assert.ok(canAccessPath(head,'/personnel/duty-schedule/draft/existing-id/'))
assert.ok(!hasPermission(head,'not.registered'))
assert.ok(!hasPermission({...head,role:'constructor'},'accounts.manage'))
const retainedRelease=commands.confirmItemRelease
const retainedDraftSave=commands.saveWeeklyDraft
const retainedVisitor=commands.checkInVisitor
const headScreen=commands.forSession(sessionKeyFor(state))
assert.ok(commands.changePersonnel({kind:'register',profile,status:'Active'}))
assert.ok(commands.changePersonnel({kind:'edit',id:'SEC-001',profile:{...profile,uncId:'00-00001',name:'Corrected staff'}}))
assert.ok(!commands.changePersonnel({kind:'status',id:head.personId,status:'Inactive'}))
assert.ok(commands.changePersonnel({kind:'status',id:'SEC-001',status:'Inactive'}))
assert.ok(!Object.hasOwn(state.rosterStates,rosterKey))
assert.equal(state.rosterStates.keep,'Draft')
assert.ok(commands.changePersonnel({kind:'status',id:'SEC-001',status:'Active'}))
assert.ok(commands.saveIncident({...incidentPatch,reportStatus:'Forwarded'},incidentId))
assert.equal(state.incidents.find(row=>row.id===incidentId).reportStatus,reportStatus)
assert.ok(commands.submitInitialIncident({...incidentPatch,reportStatus:'Forwarded'}))
assert.equal(state.incidents[0].reportStatus,'Draft')
const headSubmission=state.incidents[0]
assert.deepEqual([headSubmission.type,headSubmission.date,headSubmission.time,headSubmission.status],['','','','Open'])
assert.equal(headSubmission.initialSubmission.authorPersonId,head.personId)
assert.equal(headSubmission.initialSubmission.attribution.at,headSubmission.initialSubmission.submittedAt)
assert.equal(commands.submitInitialIncident({location:' ',description:'Observed situation'}),false)
assert.equal(commands.submitInitialIncident({location:'Library',description:' '}),false)
assert.ok(retainedDraftSave(draft))
assert.ok(commands.saveItemDocument(document))
const beforeForgedDocument=state
assert.equal(commands.saveItemDocument({...document,id:'forged-turnover',template:'turnover'}),false)
assert.equal(state,beforeForgedDocument)
assert.ok(commands.createItemRecord('TEST-FOUND',{...intake,status:'Returned',release:{},ownershipVerified:true,matchedId:'forged'}))
const intakeResult=state.items.find(item=>item.id==='TEST-FOUND')
assert.equal(intakeResult.status,'In Custody')
assert.ok(!intakeResult.release&&!intakeResult.ownershipVerified&&!intakeResult.matchedId)
assert.ok(!commands.changeItem({kind:'recover',id:lost.id,confirmed:true}))
assert.ok(!commands.changeItem({kind:'recover',id:found.id,confirmed:true}))

commands.manageAccount({kind:'create',role:'Detachment Officer',personId:officerProfile.id,credential:'OfficerFixture!',gates:[]})
const officerAccount=state.auth.accounts.find(row=>row.personId===officerProfile.id)
commands.manageAccount({kind:'formalReport',accountId:officerAccount.id,granted:true})
commands.logout()
assertDeniedWrites('old command references after synchronous logout')
assert.equal(retainedRelease(release),false)
commands.signIn(officerProfile.uncId,'OfficerFixture!')
const officer=sessionFor(state)
const officerScreen=commands.forSession(sessionKeyFor(state))
const beforeStaleAction=state
assert.equal(headScreen.saveWeeklyDraft(draft),false)
assert.equal(headScreen.manageAccount({kind:'formalReport',accountId:officerAccount.id,granted:false}),'')
headScreen.logout()
assert.equal(state,beforeStaleAction,'An expired Head screen cannot reuse the Officer session')
assert.ok(hasPermission(officer,'incidents.prepareFormalReport'))
assert.ok(hasPermission(officer,'reassignment.request'))
assert.ok(!hasPermission(officer,'reassignment.approve'))
assert.ok(!canAccessPath(officer,'/incidents'))
for(const path of ['/personnel','/personnel/duty-schedule','/personnel/duty-schedule/new','/personnel/duty-schedule/draft/test-draft','/visitors'])assert.ok(canAccessPath(officer,path),path)
for(const path of ['/personnel/duty-schedule/selected-shift','/personnel/campus-posts','/personnel/assignments','/personnel/activity-history','/accounts'])assert.ok(!canAccessPath(officer,path),path)
assert.ok(!hasPermission(officer,'personnel.private.read'))
assert.ok(hasPermission(officer,'schedule.finalize'))
assert.ok(!hasPermission(officer,'visitors.identity.lookup'))
assertDeniedWrites('Officer with report preparation grant',{allowWeeklyDraft:true,allowItemWrites:true})
assert.ok(commands.submitInitialIncident(incidentPatch))
assert.equal(state.incidents[0].initialSubmission.authorPersonId,officer.personId)
assert.equal(state.incidents[0].initialSubmission.facts.type,'')
assert.equal(state.incidents[0].status,'Open')
const officerFound='LF-OFFICER-FOUND',officerLost='LF-OFFICER-LOST'
const officerDoc={...document,id:'OFFICER-FOUND-DOC',itemId:officerFound}
assert.ok(commands.createItemRecord(officerFound,{...intake,academicDetails:'BSIT 2A'},officerDoc))
const creation=state.items.find(row=>row.id===officerFound)
const reportStamp=campusDateTime(new Date(creation.recordedBy.at))
assert.deepEqual([creation.date,creation.time],[reportStamp.date,reportStamp.time])
assert.equal(creation.recordedBy.actorId,officer.accountId)
assert.equal(creation.eventAt,undefined)
assert.equal(state.itemDocuments.find(row=>row.id===officerDoc.id).fields.academicDetails,'BSIT 2A')
const afterCreation=state
assert.equal(commands.createItemRecord(officerFound,intake,{...officerDoc,id:'REPEAT-DOC'}),false)
assert.equal(state,afterCreation)
assert.ok(commands.createItemRecord(officerLost,{...intake,type:'Lost'}))
assert.ok(commands.changeItem({kind:'match',id:officerLost,candidateId:officerFound}))
assert.ok(commands.editItemRecord(officerFound,{...intake,name:'Corrected umbrella',date:'1999-01-01',status:'Returned',matchedId:'forged'}))
const editedItem=state.items.find(row=>row.id===officerFound)
assert.equal(editedItem.name,'Corrected umbrella')
assert.equal(editedItem.date,creation.date)
assert.equal(editedItem.recordedBy,creation.recordedBy)
assert.equal(editedItem.status,'In Custody')
assert.equal(editedItem.matchedId,officerLost)
assert.equal(state.itemDocuments.find(row=>row.id===officerDoc.id).fields.itemName,intake.name)
assert.ok(commands.saveItemDocument({...officerDoc,id:'OFFICER-SECOND-DOC'}))
assert.ok(commands.changeItem({kind:'verify',id:officerFound,claimant:'Verified officer case',evidence:'Unique marks',idType:'Student ID',confirmed:true}))
const beforeRelease=state
assert.ok(!commands.editItemRecord(officerLost,intake)&&!commands.editItemRecord(officerFound,intake))
assert.ok(!commands.changeItem({kind:'recover',id:officerLost,confirmed:true}))
assert.ok(!commands.saveItemDocument({...officerDoc,id:'forged-turnover',template:'turnover'}))
assert.ok(!officerScreen.saveItemDocument({...officerDoc,id:'TURNOVER-'+officerFound}))
assert.ok(!officerScreen.createItemRecord('LF-RESERVED',intake,{...officerDoc,id:'TURNOVER-LF-RESERVED',itemId:'LF-RESERVED'}))
assert.ok(!retainedRelease({...release,itemId:officerFound}))
assert.equal(state,beforeRelease)
assert.ok(commands.createItemRecord('LF-OFFICER-RECOVERY',{...intake,type:'Lost'}))
assert.ok(commands.changeItem({kind:'recover',id:'LF-OFFICER-RECOVERY',confirmed:true}))
const beforeDraft=structuredClone(state),loadedDraft=structuredClone(state.weeklyDrafts[0])
const editedDraft={...loadedDraft,end:'2026-12-06',updatedAt:'1900-01-01T00:00:00Z',expectedRevision:loadedDraft.revision}
assert.ok(officerScreen.saveWeeklyDraft(editedDraft),'An Officer can edit a shared draft created by the Head')
assert.deepEqual({...state.weeklyDrafts[0],updatedAt:editedDraft.updatedAt,expectedRevision:loadedDraft.revision},{...editedDraft,revision:loadedDraft.revision+1})
assert.ok(Date.parse(state.weeklyDrafts[0].updatedAt)>Date.parse(editedDraft.updatedAt))
assert.deepEqual({...state,weeklyDrafts:beforeDraft.weeklyDrafts,activities:beforeDraft.activities},beforeDraft,'An Officer draft save only changes drafts and activity')
assert.equal(state.activities[0].actorId,sessionFor(state).accountId)
assert.deepEqual(state.activities[0].target,{kind:'schedule',id:loadedDraft.id})
assert.equal(state.activities[0].at,state.weeklyDrafts[0].updatedAt)
assert.ok(retainedDraftSave({...draft,id:'officer-draft',start:'2026-12-07',end:'2026-12-12'}),'An Officer can create a shared draft')
assert.deepEqual({...state,weeklyDrafts:beforeDraft.weeklyDrafts,activities:beforeDraft.activities},beforeDraft,'Draft creation preserves deployment and legacy records')
const afterOfficerDraft=state
assert.equal(retainedDraftSave({...editedDraft,id:'officer-duplicate'}),false)
assert.equal(state,afterOfficerDraft)
assertDeniedVisit(()=>retainedVisitor(visitInput),'Officer check-in denied')
assertDeniedVisit(()=>commands.checkOutVisitor({visitId:state.visitor.visits[0].id,gate:'Gate 1 (Main)',departed:true,idReturned:false}),'Officer checkout denied')
commands.logout()
commands.signIn('00-00001','012345')
assertDeniedWrites('retained Head commands use the current Guard session')
assert.ok(canAccessPath(sessionFor(state),'/my-incidents'))
const retainedSubmit=commands.submitInitialIncident
assert.ok(retainedSubmit({...incidentPatch,reporter:'Fake reporter',personnel:'SEC-006',status:'Resolved',reportStatus:'Forwarded',
  initialSubmission:{authorPersonId:'SEC-006'},photo:'data:image/png;base64,AA=='}))
const guardIncident=state.incidents[0]
assert.equal(guardIncident.initialSubmission.authorPersonId,'SEC-001')
assert.equal(guardIncident.reporter,sessionFor(state).name)
assert.equal(guardIncident.personnel,'')
assert.equal(guardIncident.status,'Open')
assert.equal(guardIncident.reportStatus,'Draft')
assert.ok(Number.isFinite(Date.parse(guardIncident.initialSubmission.submittedAt)))
assert.deepEqual(ownIncidentReports(sessionFor(state),state.incidents).map(row=>row.id),[guardIncident.id])
assert.ok(!commands.saveIncident(incidentPatch,guardIncident.id))
assertDeniedVisit(()=>retainedVisitor(visitInput),'Legacy manual access grants neither gate, including for a retained command')
state={...state,people:state.people.map(person=>person.id==='SEC-001'?{...person,status:'Inactive'}:person)}
assert.equal(sessionFor(state),null)
assertDeniedWrites('inactive personnel denied with a retained session ID')
assertDeniedVisit(()=>retainedVisitor(visitInput),'inactive Guard check-in denied')
commands.signIn('00-00990',headPassword)
assert.equal(sessionFor(state).accountId,head.accountId,'invalidated session does not prevent an eligible sign-in')
const beforeExpired=state
assert.equal(headScreen.confirmItemRelease(release),false,'Re-signing in as the same Head does not revive old handlers')
assert.equal(officerScreen.confirmItemRelease(release),false,'An expired Officer screen cannot use the new Head permission')
assert.equal(state,beforeExpired)
assert.ok(retainedRelease(release))
assert.equal(state.items.find(item=>item.id===found.id).status,'Returned')
assert.equal(state.items.find(item=>item.id===lost.id).status,'Recovered')
assert.equal(state.itemDocuments.filter(row=>row.template==='turnover').length,1)
const officerItems=visibleLostFoundItems(officer,state.items)
assert.equal(officerItems.find(row=>row.id===lost.id).status,'Recovered')
assert.equal(officerItems.find(row=>row.id===lost.id).recovery,undefined,'Recovery that was recorded as part of release hides the release stamp')
assert.ok(officerItems.find(row=>row.id==='LF-OFFICER-RECOVERY').recovery,'Independent recovery retains its history')
assert.equal(officerItems.find(row=>row.id===found.id).release,undefined)
assert.ok(!retainedRelease(release))
assert.ok(retainedRelease({...release,itemId:officerFound,recipient:'Verified officer case',recoverLinked:false}))
assert.ok(commands.saveIncident({...incidentPatch,personnel:'',status:'Resolved',description:'Head-only notes'},guardIncident.id))
assert.ok(commands.changePersonnel({kind:'status',id:'SEC-001',status:'Active'}))
assert.ok(commands.manageAccount({kind:'create',role:'Security Guard',personId:'SEC-004',credential:'012399',gates:[]}))
commands.logout()
commands.signIn('00-00004','012399')
assert.deepEqual(sessionFor(state).gates,[])
assert.deepEqual(ownIncidentReports(sessionFor(state),state.incidents),[])
assert.ok(retainedSubmit(incidentPatch),'Gate authorization does not control initial reporting')
commands.logout()
assert.ok(!retainedSubmit(incidentPatch))
commands.signIn('00-00001','012345')
const personalReports=ownIncidentReports(sessionFor(state),state.incidents)
assert.deepEqual(personalReports.map(row=>row.id),[guardIncident.id])
assert.equal(personalReports[0].status,'Resolved')
assert.deepEqual(personalReports[0].facts,guardIncident.initialSubmission.facts)
assert.ok(!('personnel' in personalReports[0])&&!('reportStatus' in personalReports[0]))
commands.logout()
commands.signIn(officerProfile.uncId,'OfficerFixture!')
assert.ok(commands.changeItem({kind:'recover',id:officerLost,confirmed:true}))
assert.equal(state.items.find(row=>row.id===officerFound).status,'Returned')
assert.equal(state.itemDocuments.filter(row=>row.itemId===officerFound&&row.template==='turnover').length,1)
const screen=commands.forSession(sessionKeyFor(state))
const canonicalInput={...draft,id:'canonical-test',start:'2027-04-05',end:'2027-04-10',duties:weeklyDuties.map(row=>({...row}))}
canonicalInput.duties[0]={...canonicalInput.duties[0],start:'01:00',personnel:{id:'SEC-001',name:'Caller label',contact:'Private value'}}
assert.ok(screen.saveWeeklyDraft(canonicalInput))
const canonicalSaved=state.weeklyDrafts.find(row=>row.id===canonicalInput.id)
assert.equal(canonicalSaved.duties[0].start,weeklyDuties[0].start)
assert.equal(canonicalSaved.duties[0].personnel.name,state.people.find(person=>person.id==='SEC-001').name)
assert.ok(!('contact' in canonicalSaved.duties[0].personnel))
canonicalInput.duties[0].personnel.name='Changed caller label'
assert.notEqual(canonicalSaved.duties[0].personnel.name,canonicalInput.duties[0].personnel.name)
const beforeMalformed=state
assert.ok(!screen.saveWeeklyDraft({...canonicalInput,expectedRevision:canonicalSaved.revision,duties:canonicalInput.duties.slice(1)}))
assert.ok(!screen.saveWeeklyDraft({...canonicalInput,expectedRevision:canonicalSaved.revision,duties:[...canonicalInput.duties.slice(1),canonicalInput.duties[1]]}))
assert.equal(state,beforeMalformed)
commands.logout()
commands.signIn('00-00990',headPassword)
assert.ok(commands.changePersonnel({kind:'status',id:'SEC-001',status:'Inactive'}))
commands.logout()
commands.signIn(officerProfile.uncId,'OfficerFixture!')
const currentScreen=commands.forSession(sessionKeyFor(state))
assert.ok(currentScreen.saveWeeklyDraft({...canonicalInput,expectedRevision:canonicalSaved.revision}),'An unchanged inactive selection stays on the draft')
assert.deepEqual(state.weeklyDrafts.find(row=>row.id===canonicalInput.id).duties[0].personnel,canonicalSaved.duties[0].personnel)
const moved=structuredClone(canonicalInput)
delete moved.duties[0].personnel
moved.duties[1].personnel=canonicalSaved.duties[0].personnel
assert.equal(currentScreen.saveWeeklyDraft({...moved,expectedRevision:canonicalSaved.revision+1}),false,'An inactive person cannot be added to another duty')
const late=Promise.resolve().then(()=>currentScreen.createItemRecord('LF-LATE',intake))
commands.logout()
commands.signIn('00-00990',headPassword)
const beforeLate=state
assert.equal(await late,false)
assert.equal(state,beforeLate,'A pending callback from an earlier login cannot use the new session')
const changePin={currentCredential:'012345',credential:'043210',confirmation:'043210'}
assert.equal(commands.forSession(sessionKeyFor(state)).changePin(changePin)!=='',true)
assert.ok(state.auth.result.errors.form)
const headAccount=state.auth.accounts.find(account=>account.role==='Security Head')
assert.equal(headAccount.credential,headPassword)
commands.changePersonnel({kind:'status',id:'SEC-001',status:'Active'})
commands.logout()
commands.signIn('00-00001','012345')
const guard=sessionFor(state)
assert.ok(guard)
for(const path of ['/my-duty','/my-activity','/my-account']){
  assert.ok(canAccessPath(guard,path))
  assert.ok(!canAccessPath({...guard,role:'Detachment Officer'},path))
  assert.ok(!canAccessPath({...guard,role:'Security Head'},path))
}
const events=projectOperationalActivity({...guard,gates:['Gate 1 (Main)']},{...state,activities:[],incidentCases:{},
  incidents:[{id:'INC-own',initialSubmission:{authorPersonId:guard.personId,submittedAt:'2026-11-29T02:00:00Z'}}],visits:[
  {id:'in-scope',gate:'Gate 1 (Main)',outcome:'Entered',entryGuardId:guard.personId,entryAt:'2026-11-29T01:00:00Z',exitActorId:guard.accountId,exitAt:'2026-11-30T01:00:00Z',exitGate:'Gate 2 (Side)'},
  {id:'out-of-scope',gate:'Gate 2 (Side)',outcome:'Entered',entryActorId:guard.accountId,entryAt:'2026-11-29T01:00:00Z'},
  {id:'another-user',gate:'Gate 1 (Main)',outcome:'Entered',entryActorId:'another',entryGuardId:guard.personId,entryAt:'2026-11-29T01:00:00Z'},
  {id:'unattributed',gate:'Gate 1 (Main)',outcome:'Entered',entryAt:'2026-11-30T03:00:00Z'},
]})
assert.deepEqual(events.map(event=>event.id),['exit:in-scope','initial:INC-own','entry:in-scope','entry:out-of-scope'])
assert.equal(events.find(row=>row.reference==='out-of-scope').href,undefined)
const guardScreen=commands.forSession(sessionKeyFor(state)),beforePin=state
guardScreen.changePin({...changePin,credential:'1234',confirmation:'1234'})
assert.ok(state.auth.result.errors.credential)
assert.equal(state.auth.accounts,beforePin.auth.accounts)
assert.equal(state.auth.activities,beforePin.auth.activities)
guardScreen.changePin(changePin)
assert.equal(sessionFor(state),null)
assert.equal(state.auth.activities[0].event,'Account PIN changed')
assert.ok(!JSON.stringify(state.auth.activities[0]).includes(changePin.credential))
commands.signIn('00-00001','043210')
assert.equal(sessionFor(state)?.accountId,guard.accountId)
const afterPin=state
assert.equal(guardScreen.changePin(changePin),'')
assert.equal(state,afterPin)
console.log('PASS: Guard personal activity across shifts, Guard-only routes, and session-bound PIN changes.')
console.log('PASS: session-bound callbacks, unchanged historical selections, canonical duty snapshots, and release data isolation.')
console.log('PASS: Officer item corrections and recovery, protected release snapshots, Guard-only initial reports, and preserved author snapshots.')
console.log('PASS: centralized role and route policy, guarded store commands, live sessions, denial with no operational changes, and protected release.')

let lifecycle=initialStoreState({...initialRecords,accounts:[...initialRecords.accounts,
  {id:'LIFECYCLE-OFFICER',role:'Detachment Officer',personId:'SEC-002',credential:'OfficerFixture!',enabled:true,gates:[],prepareFormalReport:false}]})
const lifecycleCommands=createStoreCommands(()=>lifecycle,next=>{lifecycle=next})
function lifecycleLogin(id,credential){
  lifecycleCommands.logout()
  lifecycleCommands.signIn(id,credential)
  return lifecycleCommands.forSession(sessionKeyFor(lifecycle))
}
const weeklyRecord=id=>lifecycle.weeklyDrafts.find(row=>row.id===id)
const candidate=id=>({...weeklyRecord(id),expectedRevision:weeklyRecord(id).revision})
const rosterWith=number=>weeklyDuties.map(duty=>duty.number===number?{...duty,personnel:{id:'SEC-001'}}:duty)
const officerSchedule=lifecycleLogin('00-00002','OfficerFixture!')
assert.ok(officerSchedule.saveWeeklyDraft({id:'night',start:'2027-07-01',end:'2027-07-02',duties:rosterWith(22)}))
assert.ok(officerSchedule.saveWeeklyDraft({id:'morning',start:'2027-07-03',end:'2027-07-03',duties:rosterWith(3)}))
assert.ok(officerSchedule.saveWeeklyDraft({id:'overlap',start:'2027-07-02',end:'2027-07-03',duties:weeklyDuties}))
const editable=candidate('night')
assert.ok(officerSchedule.finalizeWeeklySchedule({...editable,expectedRevision:0}))
assert.equal(officerSchedule.finalizeWeeklySchedule(editable),null)
const finalized=structuredClone(weeklyRecord('night'))
assert.equal(finalized.status,'Finalized')
assert.equal(finalized.finalization.actor.accountId,'LIFECYCLE-OFFICER')
assert.equal(finalized.finalization.snapshot.controlNumber,'UNC-FM-SO-09')
assert.equal(officerSchedule.saveWeeklyDraft(candidate('night')),false)
assert.ok(officerSchedule.finalizeWeeklySchedule(candidate('night')))
const headSchedule=lifecycleLogin('00-00990',headPassword)
assert.ok(officerSchedule.finalizeWeeklySchedule(candidate('morning')))
const beforeConflicts=lifecycle
assert.ok(headSchedule.finalizeWeeklySchedule(candidate('morning')),'Adjacent overnight assignment blocks finalization')
assert.ok(headSchedule.finalizeWeeklySchedule(candidate('overlap')),'Finalized coverage overlap blocks finalization')
assert.equal(lifecycle,beforeConflicts)
const person=lifecycle.people.find(person=>person.id==='SEC-001')
assert.ok(headSchedule.changePersonnel({kind:'edit',id:person.id,profile:{...person,name:'Corrected after finalization'}}))
assert.deepEqual(weeklyRecord('night'),finalized)
assert.equal(previousWeeklyDraft(lifecycle.weeklyDrafts,'2027-07-03').status,'Finalized')
assert.equal(copyWeeklySelections(finalized,new Map(lifecycle.people.map(person=>[person.id,person]))).selections[22].name,'Corrected after finalization')
assert.equal(headSchedule.finalizeWeeklySchedule({id:'direct',start:'2027-07-04',end:'2027-07-04',duties:weeklyDuties}),null)
const guardSchedule=lifecycleLogin('00-00001','012345')
const beforeGuard=lifecycle
assert.ok(guardSchedule.finalizeWeeklySchedule(candidate('morning')))
assert.equal(lifecycle,beforeGuard)
console.log('PASS: role-scoped finalization, stale revisions, vacancy warnings, overnight and coverage blockers, immutable rosters, and copying.')

{
  const [gate1,gate2]=['Gate 1 (Main)','Gate 2 (Side)']
  assert.deepEqual(weeklyDuties.map(duty=>[duty.number,rfidEntranceGate(duty)]).filter(([,gate])=>gate),
    [[3,gate1],[4,gate1],[10,gate2],[11,gate2]])
  assert.equal(rfidEntranceGate({...weeklyDuties[2],start:'05:00'}),undefined)
  const date='2026-11-15'
  const person=initialRecords.people.find(row=>row.id==='SEC-001')
  const schedule=demoGateSchedule(date,person,{accountId:'ACCOUNT-HEAD',personId:'PERSON-HEAD',name:'Head'})
  const returning={id:'VP-OTHER-GATE',firstName:'Fictional',lastName:'Visitor',idType:'UMID'}
  let store=initialStoreState({...initialRecords,weeklyDrafts:[schedule],visitorProfiles:[...initialRecords.visitorProfiles,returning],
    visits:[{...initialRecords.visits[0],profileId:returning.id,gate:gate2,status:'Exited'}]})
  const actions=createStoreCommands(()=>store,next=>{store=next})
  const RealDate=globalThis.Date
  let now=RealDate.parse(date+'T05:59:59+08:00')
  const time=(clock,day=date)=>{now=RealDate.parse(day+'T'+clock+'+08:00')}
  globalThis.Date=class extends RealDate{
    constructor(...args){super(...(args.length?args:[now]))}
    static now(){return now}
  }
  try{
    actions.signIn('00-00001','012345')
    const guard=actions.forSession(sessionKeyFor(store))
    const scope=(at,records=store)=>operationalSession(records,{date,time:at}).actor
    assert.ok(!canAccessPath(scope('05:59'),'/visitors'))
    assert.deepEqual(scope('06:00').gates,[gate1])
    assert.deepEqual(scope('13:59').gates,[gate1])
    assert.deepEqual(scope('14:00').gates,[gate2])
    assert.deepEqual(scope('22:00').gates,[])
    const vacant=structuredClone(schedule)
    delete vacant.finalization.snapshot.duties[2].personnel
    for(const weeklyDrafts of [[{...schedule,status:'Draft'}],
      [{...schedule,finalization:undefined}],[vacant],[schedule,{...schedule,id:'overlap'}],[]])
      assert.deepEqual(scope('06:00',{...store,weeklyDrafts}).gates,[])
    assert.equal(scope('06:00',{...store,people:store.people.map(row=>row.id===person.id?{...row,status:'Inactive'}:row)}),null)
    assert.equal(guard.lookupReturningVisitor('Fictional Visitor').name,undefined)
    time('08:00:00')
    assert.equal(guard.lookupReturningVisitor('Fictional').name,undefined)
    assert.match(guard.lookupReturningVisitor('Maria Santos').message,/Security Head/)
    const matched=guard.lookupReturningVisitor('  FICTIONAL   VISITOR ')
    assert.equal(matched.name,'Fictional Visitor')
    assert.deepEqual(Object.keys(matched).sort(),['name','token'])
    const checkIn={...visitInput,gate:undefined,fullName:'Fictional Visitor'}
    const before=store.visitor
    guard.checkInVisitor({...checkIn,profileId:returning.id})
    assert.equal(store.visitor.result.ok,false,'A supplied profile ID alone grants no access')
    guard.checkInVisitor({...checkIn,lookupToken:matched.token,fullName:'Different Visitor'})
    assert.equal(store.visitor.result.ok,false,'A token cannot be used with a changed name')
    guard.checkInVisitor({...checkIn,lookupToken:matched.token,identityVerified:false})
    assert.equal(store.visitor.result.ok,false)
    assert.equal(store.visitor.visits,before.visits)
    guard.checkInVisitor({...checkIn,lookupToken:matched.token})
    assert.equal(store.visitor.result.ok,true)
    const entry=store.visitor.visits[0]
    assert.equal(entry.gate,gate1)
    assert.equal(entry.profileId,returning.id)
    assert.equal(entry.entryAttribution.duty.number,3)
    assert.equal(entry.entryAttribution.duty.scheduleId,schedule.id)
    assert.equal(entry.entryAttribution.duty.post,gate1)
    assert.equal(entry.entryAttribution.personId,person.id)
    assert.equal(store.visitor.profiles,before.profiles,'Returning lookup reuses the canonical identity')
    guard.checkInVisitor({...visitInput,gate:undefined,fullName:'Same Gate Visitor'})
    const sameGateVisit=store.visitor.visits[0]
    time('09:00:00')
    guard.checkOutVisitor({visitId:sameGateVisit.id,gate:gate1,departed:true,idReturned:false})
    assert.equal(store.visitor.result.ok,true)
    assert.equal(store.visitor.visits[0].exitAttribution.duty.number,3)
    assert.equal(store.visitor.visits[0].exitAttribution.at,'2026-11-15T01:00:00.000Z')
    const completed=store.visitor.visits
    guard.checkOutVisitor({visitId:sameGateVisit.id,gate:gate1,departed:true,idReturned:false})
    assert.equal(store.visitor.result.ok,false)
    assert.equal(store.visitor.visits,completed)
    const stale=guard.lookupReturningVisitor('Fictional Visitor')
    time('14:00:00')
    guard.checkInVisitor({...checkIn,gate:gate2,lookupToken:stale.token})
    assert.equal(store.visitor.result.ok,false,'A returning selection expires at handoff')
    const checkout={visitId:entry.id,gate:gate2,departed:true,idReturned:false}
    guard.checkOutVisitor(checkout)
    assert.match(store.visitor.result.errors.form,/Contact the Security Head/)
    assert.equal(store.visitor.visits.find(row=>row.id===entry.id),entry)
    assert.equal(guard.isCurrentSession(),true)
    time('22:00:00')
    assert.equal(guard.submitInitialIncident(incidentPatch),true)
    assert.equal(store.incidents[0].initialSubmission.attribution.duty,undefined)
    assert.equal(store.incidents[0].initialSubmission.attribution.accountId,'ACCOUNT-MAIN')
    const night=structuredClone(schedule)
    night.finalization.snapshot.duties[21].personnel={id:person.id,name:person.name}
    store={...store,weeklyDrafts:[night]}
    time('00:01:00','2026-11-16')
    assert.equal(guard.submitInitialIncident(incidentPatch),true)
    const incidentDuty=store.incidents[0].initialSubmission.attribution.duty
    assert.equal(incidentDuty.number,22)
    assert.equal(incidentDuty.date,date)
    assert.equal(incidentDuty.endDate,'2026-11-16')
    assert.equal(store.incidents[0].location,incidentPatch.location)
    const events=projectOperationalActivity(scope('22:00'),{...store,visits:store.visitor.visits})
    assert.ok(events.some(row=>row.reference===entry.id))
    assert.ok(!JSON.stringify(events).includes(returning.firstName))
    guard.logout()
    assert.equal(guard.lookupReturningVisitor('Fictional Visitor').name,undefined)
    actions.signIn('00-00990',headPassword)
    actions.checkOutVisitor(checkout)
    assert.equal(store.visitor.result.ok,false,'Head cannot override the original gate')
    assert.equal(store.visitor.visits.find(row=>row.id===entry.id),entry)
    actions.checkOutVisitor({...checkout,gate:gate1})
    assert.equal(store.visitor.result.ok,true)
    const exited=store.visitor.visits.find(row=>row.id===entry.id)
    assert.equal(exited.exitAttribution.accountId,'ACCOUNT-HEAD')
    assert.equal(exited.exitGate,gate1)
    assert.equal(exited.entryAttribution,entry.entryAttribution)
    const snapshot=JSON.stringify(exited.entryAttribution)
    actions.changePersonnel({kind:'edit',id:person.id,profile:{...person,name:'Renamed after check-in'}})
    assert.equal(JSON.stringify(store.visitor.visits.find(row=>row.id===entry.id).entryAttribution),snapshot)
  }finally{
    globalThis.Date=RealDate
  }
}
console.log('PASS: effective RFID authorization, live handoff, bounded identity lookup, Head referral, and immutable visitor/overnight incident attribution.')

{
  const date='2026-11-15', nextDate='2026-11-16'
  const [gate1,gate2]=['Gate 1 (Main)','Gate 2 (Side)']
  const guard=initialRecords.people.find(row=>row.id==='SEC-001')
  const relief=initialRecords.people.find(row=>row.id==='SEC-002')
  const officer={id:'TEST-OFFICER',personId:'SEC-003',role:'Detachment Officer',credential:'OfficerFixture!',enabled:true,gates:[],prepareFormalReport:false}
  const secondGuard={...officer,id:'TEST-RELIEF',personId:relief.id,role:'Security Guard',credential:'345678'}
  const finalized=demoGateSchedule(date,guard,{accountId:'ACCOUNT-HEAD',personId:'PERSON-HEAD',name:'Head'})
  const snapshot=finalized.finalization.snapshot
  snapshot.duties[9].personnel={id:relief.id,name:relief.name}
  delete snapshot.duties[10].personnel
  snapshot.duties[21].personnel={id:guard.id,name:guard.name}
  const original=structuredClone(finalized)
  let store=initialStoreState({...initialRecords,accounts:[...initialRecords.accounts,officer,secondGuard],
    people:initialRecords.people.map(person=>person.id===relief.id?{...person,status:'Inactive'}:person),weeklyDrafts:[finalized]})
  const actions=createStoreCommands(()=>store,next=>{store=next})
  const realDate=Date
  const at=(time,day=date)=>realDate.parse(day+'T'+time+'+08:00')
  let now=at('07:00:00')
  globalThis.Date=class extends realDate{
    constructor(...args){super(...(args.length?args:[now]))}
  }
  const screen=()=>actions.forSession(sessionKeyFor(store))
  const enter=(role,credential)=>{
    actions.logout()
    actions.signIn(role,credential)
    assert.ok(sessionFor(store))
    return screen()
  }
  const dutyId=number=>finalized.id+':'+date+':'+number
  const request={kind:'request',date,sourceId:dutyId(3),destinationId:dutyId(10),startAt:at('08:00:00'),endAt:at('10:00:00'),reason:'Cover Gate 2'}
  const approve=(id,acknowledgeVacancy=true)=>({kind:'approve',id,acknowledgeVacancy})
  const current=()=>operationalSession(store,now)
  const coverage=(instant,personId)=>effectiveDutyWindows(finalizedDutySchedules(store.weeklyDrafts).schedules,
    store.reassignments,date,instant>=at('00:00:00',nextDate)?nextDate:date,{at:instant,personId})
  try{
    assert.match(screen().changeReassignment(request),/session/)
    const officerScreen=enter('00-00003','OfficerFixture!')
    assert.match(officerScreen.changeReassignment({...request,endAt:Number.MAX_SAFE_INTEGER}),/valid start and end/)
    assert.match(officerScreen.changeReassignment({...request,endAt:at('14:01:00')}),/fit within both/)
    assert.equal(officerScreen.changeReassignment({...request,startAt:at('07:00:00'),endAt:at('07:30:00')}),null)
    const expired=store.reassignments[0].id
    assert.equal(officerScreen.changeReassignment(request),null)
    const id=store.reassignments[0].id
    assert.match(officerScreen.changeReassignment(request),/already pending/)
    assert.match(officerScreen.changeReassignment(approve(id)),/account/)
    const overlapping={...request,startAt:at('09:00:00'),endAt:at('10:30:00')}
    assert.equal(officerScreen.changeReassignment(overlapping),null)
    const competing=store.reassignments[0].id
    const night={...request,sourceId:dutyId(22),destinationId:dutyId(25),startAt:at('23:00:00'),endAt:at('02:00:00',nextDate)}
    assert.equal(officerScreen.changeReassignment(night),null)
    const overnight=store.reassignments[0].id
    assert.equal(officerScreen.changeReassignment({...night,startAt:at('20:00:00'),endAt:at('21:00:00')}),null)
    const future=store.reassignments[0].id
    now=at('08:30:05.125')
    const head=enter('00-00990',headPassword)
    assert.match(officerScreen.changeReassignment(request),/session/)
    let before=store
    assert.match(head.changeReassignment(approve(expired)),/expired/)
    assert.match(head.changeReassignment(approve(id,false)),/acknowledge/i)
    assert.equal(store,before)
    assert.ok(head.changePersonnel({kind:'status',id:relief.id,status:'Active'}))
    assert.match(head.changeReassignment(approve(id)),/active assignee/)
    assert.ok(head.changePersonnel({kind:'status',id:relief.id,status:'Inactive'}))
    assert.equal(head.changeReassignment(approve(id)),null)
    const started=now
    assert.match(head.changeReassignment(approve(competing)),/already uses/)
    assert.match(head.changeReassignment({kind:'reject',id:competing,reason:'  '}),/reason/)
    assert.equal(head.changeReassignment({kind:'reject',id:competing,reason:'Use first request'}),null)
    assert.equal(head.changeReassignment(approve(overnight)),null)
    assert.equal(head.changeReassignment(approve(future)),null)
    assert.equal(head.changeReassignment({kind:'cancel',id:future,reason:'Cover no longer needed'}),null)
    assert.equal(coverage(at('20:30:00'),guard.id)[0].duty.number,22,'Future cancellation creates no effective interval')
    assert.ok(head.changePersonnel({kind:'status',id:relief.id,status:'Active'}))
    assert.equal(coverage(started-1,guard.id)[0].duty.number,3)
    assert.equal(coverage(started,guard.id)[0].duty.number,10)
    assert.equal(coverage(started).find(row=>row.duty.number===3).personnel,undefined)
    assert.deepEqual(coverage(started,relief.id),[])
    const reliefScreen=enter('00-00002','345678')
    assert.deepEqual(current().actor.gates,[])
    assert.deepEqual(reliefScreen.getEffectiveDuties(date,date,{personId:guard.id,at:now}),[])
    const guardScreen=enter('00-00001','012345')
    assert.deepEqual(current().actor.gates,[gate2])
    const own=guardScreen.getEffectiveDuties(date,date,{at:now})
    assert.equal(own[0].duty.personnel.id,guard.id,'The prior destination assignee is excluded from the Guard projection')
    assert.equal(own[0].reassignment.id,id)
    guardScreen.checkInVisitor({...visitInput,gate:gate2})
    const entry=store.visitor.visits[0]
    assert.equal(entry.entryAttribution.duty.reassignmentId,id)
    assert.equal(entry.entryAttribution.duty.number,10)
    assert.equal(guardScreen.submitInitialIncident(incidentPatch),true)
    assert.equal(store.incidents[0].initialSubmission.attribution.duty.reassignmentId,id)
    assert.equal(coverage(at('10:00:00'),guard.id)[0].duty.number,3,'The override stops at its exclusive end')
    const headAgain=enter('00-00990',headPassword)
    now=at('09:12:20.123')
    assert.match(headAgain.changeReassignment({kind:'cancel',id,reason:''}),/reason/)
    assert.equal(headAgain.changeReassignment({kind:'cancel',id,reason:'Regular coverage restored'}),null)
    assert.equal(coverage(now-1,guard.id)[0].endAt,now)
    assert.equal(rfidEntranceGate(coverage(now,guard.id)[0].duty),gate1)
    assert.equal(coverage(now,relief.id)[0].duty.number,10)
    assert.deepEqual(store.visitor.visits[0],entry)
    assert.deepEqual(store.weeklyDrafts[0],original)
    assert.equal(reassignmentStatus(store.reassignments.find(row=>row.id===id),now),'Cancelled')
    now=at('00:01:00',nextDate)
    enter('00-00001','012345')
    assert.equal(current().duty.duty.number,25)
    assert.deepEqual(current().actor.gates,[],'An overnight pedestrian reassignment confers no gate access')
    assert.equal(coverage(at('02:00:00',nextDate),guard.id)[0].duty.number,22)
  }finally{
    globalThis.Date=realDate
  }
}
console.log('PASS: protected temporary moves, stale and expired decisions, source vacancy, gate override and restore, reactivation, and immutable history.')

{
  const officer={id:'CASE-OFFICER',personId:'SEC-003',role:'Detachment Officer',credential:'OfficerFixture!',enabled:true,
    prepareFormalReport:true,gates:[]}
  let store=initialStoreState({...initialRecords,accounts:[...initialRecords.accounts,officer]})
  const commands=createStoreCommands(()=>store,next=>{store=next})
  const screen=()=>commands.forSession(sessionKeyFor(store))
  const enter=(id,password)=>{commands.logout();commands.signIn(id,password);assert.ok(sessionFor(store));return screen()}
  const guard=enter('00-00001','012345')
  assert.ok(!canAccessPath(sessionFor(store),'/incident-reports'))
  assert.ok(guard.submitInitialIncident({...incidentPatch,photo:'data:image/png;base64,AA=='}))
  const incidentId=store.incidents[0].id
  const initial=structuredClone(store.incidents[0].initialSubmission)
  const entry=(kind,fields={})=>({kind,incidentId,...fields})
  const fields={description:'Formal narrative',observations:'Original observations',actions:'Recorded response',evidence:'Evidence held'}
  const packet=()=>reportPacket(sessionFor(store),store.incidents[0],store.incidentCases[incidentId])
  assert.equal(guard.changeIncidentCase(entry('supplement',{text:'A witness supplied more information.',photo:'data:image/png;base64,AQ=='})),null)
  assert.equal(guard.changeIncidentCase(entry('supplement',{incidentId:store.incidents[1].id,text:'Do not append'})),'This incident is unavailable.')
  assert.match(guard.changeIncidentCase(entry('note',{text:'No Head access',shared:true})),/Head/)
  const head=enter('00-00990',headPassword)
  assert.ok(packet(),'Head has inherent preparation permission without a case assignment')
  assert.equal(packet().source.facts.description,initial.facts.description)
  assert.equal(head.changeIncidentCase(entry('note',{text:'Private follow-up',shared:false})),null)
  assert.equal(head.changeIncidentCase(entry('note',{text:'Shared follow-up',shared:true})),null)
  const handoffAt='2026-01-02T08:00:00.000Z'
  assert.match(head.changeIncidentCase(entry('refer',{office:'Test office',reason:'Early handoff',handoffAt,linkReport:true})),/Finalize/)
  assert.equal(head.changeIncidentCase(entry('refer',{office:'Test office',reason:'Early handoff',handoffAt,linkReport:false})),null)
  assert.match(head.changeIncidentCase(entry('assign',{accountId:'ACCOUNT-MAIN'})),/preparation permission/)
  assert.equal(head.changeIncidentCase(entry('assign',{accountId:officer.id})),null)
  const preparer=enter('00-00003','OfficerFixture!')
  const scoped=packet()
  assert.deepEqual(scoped.sharedNotes.map(note=>note.text),['Shared follow-up'])
  assert.ok(!JSON.stringify(scoped).includes('Private follow-up')&&!JSON.stringify(scoped).includes('Test office'))
  assert.equal(scoped.source.facts.photo,initial.facts.photo)
  assert.equal(preparer.changeIncidentCase(entry('save',{fields,revision:0})),null)
  assert.equal(packet().status,'Draft')
  const officerActions=()=>projectOperationalActivity(sessionFor(store),{...store,visits:store.visitor.visits})
  assert.deepEqual(officerActions().map(row=>row.event),['Formal report draft saved'])
  assert.ok(!JSON.stringify(officerActions()).includes(fields.description))
  const revoke=store.auth.accounts.map(account=>account.id===officer.id?{...account,prepareFormalReport:false}:account)
  const originalAccounts=store.auth.accounts
  store={...store,auth:{...store.auth,accounts:revoke}}
  const revoked=store
  assert.equal(packet(),undefined)
  assert.deepEqual(officerActions(),[])
  assert.ok(!canAccessPath(sessionFor(store),'/incident-reports'))
  assert.match(preparer.changeIncidentCase(entry('submit',{fields,revision:1})),/no longer/)
  assert.equal(store,revoked)
  store={...store,auth:{...store.auth,accounts:originalAccounts}}
  assert.equal(preparer.changeIncidentCase(entry('submit',{fields,revision:1})),null)
  assert.match(preparer.changeIncidentCase(entry('save',{fields,revision:2})),/locked/)
  assert.match(preparer.changeIncidentCase(entry('finalize',{revision:2})),/Only the Head/)
  const reviewer=enter('00-00990',headPassword)
  assert.match(reviewer.changeIncidentCase(entry('return',{revision:2,reason:' '})),/reason/)
  assert.equal(reviewer.changeIncidentCase(entry('return',{revision:2,reason:'Clarify the response'})),null)
  reviewer.manageAccount({kind:'formalReport',accountId:'ACCOUNT-MAIN',granted:true})
  assert.equal(reviewer.changeIncidentCase(entry('assign',{accountId:'ACCOUNT-MAIN'})),null)
  assert.equal(packet().revision,4)
  const former=enter('00-00003','OfficerFixture!')
  assert.equal(packet(),undefined)
  assert.deepEqual(officerActions(),[])
  assert.match(former.changeIncidentCase(entry('submit',{fields,revision:4})),/no longer/)
  const guardPreparer=enter('00-00001','012345')
  assert.equal(packet().returnReason,'Clarify the response')
  assert.equal(guardPreparer.changeIncidentCase(entry('submit',{fields:{...fields,actions:'Clarified response'},revision:4})),null)
  const finalizer=enter('00-00990',headPassword)
  assert.equal(finalizer.changeIncidentCase(entry('finalize',{revision:5})),null)
  const report=structuredClone(store.incidentCases[incidentId].report)
  assert.equal(report.fields.actions,'Clarified response')
  assert.equal(report.history[0].snapshot.fields.actions,'Recorded response')
  assert.equal(store.incidents[0].status,'Open')
  assert.equal(finalizer.mayPrintIncident(incidentId,report.revision),true)
  assert.match(finalizer.changeIncidentCase(entry('save',{fields,revision:report.revision})),/locked/)
  assert.ok(finalizer.saveIncident({...store.incidents[0],status:'Resolved',description:'Updated case only'},incidentId))
  assert.equal(finalizer.changeIncidentCase(entry('refer',{office:'Test office',reason:'Final handoff',handoffAt,linkReport:true})),null)
  assert.equal(store.incidentCases[incidentId].entries.at(-1).reportEventId,report.history.at(-1).id)
  assert.deepEqual(store.incidentCases[incidentId].report,report)
  assert.deepEqual(store.incidents[0].initialSubmission,initial)
  assert.equal(ownIncidentReports(sessionFor(store),store.incidents).length,0)
  const owner=enter('00-00001','012345')
  assert.equal(packet(),undefined)
  assert.equal(owner.mayPrintIncident(incidentId,report.revision),false)
  assert.equal(ownIncidentReports(sessionFor(store),store.incidents)[0].status,'Resolved')
  assert.deepEqual(ownIncidentReports(sessionFor(store),store.incidents)[0].facts,initial.facts)
}
console.log('PASS: incident supplements, case-specific report grants, revocation, reassignment, confidential projections, revisions, finalization, and referral history.')
