import assert from 'node:assert/strict'
import { createStoreCommands, initialStoreState, sessionFor, sessionKeyFor } from '../src/app/store-commands.ts'
import { visibleLostFoundItems } from '../src/features/lost-found/item-matching.ts'
import { canAccessPath, hasPermission } from '../src/features/auth/auth-data.ts'
import { ownIncidentReports } from '../src/features/incidents/incident-data.ts'
import { weeklyDuties } from '../src/features/personnel/weekly-duty-template.ts'
import { initialRecords } from './fixtures/sample-records.ts'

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
  ()=>commands.changeCampusMap({kind:'add',name:'Out of scope'}),
  ()=>commands.changeCampusMap({kind:'rename',id:'post-1',name:'Out of scope'}),
  ()=>commands.changeCampusMap({kind:'photo'}),
  ()=>commands.changeCampusMap({kind:'pin',id:'post-1',pin:{x:30,y:30}}),
  ()=>commands.changeCampusMap({kind:'links',id:'post-1',duties:[1]}),
  ()=>commands.changeCampusMap({kind:'remove',id:'post-1'}),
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
const visitInput={firstName:'RBAC',middleName:'',lastName:'Test',idType:'National ID',purpose:'Admissions',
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
assert.ok(hasPermission(head,'schedule.approve'))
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
const post=commands.changeCampusMap({kind:'add',name:'Test map post'})
assert.ok(post?.id)
assert.ok(commands.changeCampusMap({kind:'pin',id:post.id,pin:{x:50,y:50}}))
assert.ok(commands.changeCampusMap({kind:'links',id:post.id,duties:[1]}))
assert.ok(!commands.changeCampusMap({kind:'remove',id:post.id}))
assert.ok(commands.saveIncident({...incidentPatch,reportStatus:'Forwarded'},incidentId))
assert.equal(state.incidents.find(row=>row.id===incidentId).reportStatus,reportStatus)
assert.ok(commands.saveIncident({...incidentPatch,reportStatus:'Forwarded'}))
assert.equal(state.incidents[0].reportStatus,'Draft')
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
assert.ok(!hasPermission(officer,'schedule.approve'))
assert.ok(!hasPermission(officer,'visitors.identity.lookup'))
assertDeniedWrites('Officer with report preparation grant',{allowWeeklyDraft:true,allowItemWrites:true})
assert.ok(!commands.submitInitialIncident(incidentPatch))
const officerFound='LF-OFFICER-FOUND',officerLost='LF-OFFICER-LOST'
const officerDoc={...document,id:'OFFICER-FOUND-DOC',itemId:officerFound}
assert.ok(commands.createItemRecord(officerFound,intake,officerDoc))
assert.ok(commands.createItemRecord(officerLost,{...intake,type:'Lost'}))
assert.ok(commands.changeItem({kind:'match',id:officerLost,candidateId:officerFound}))
assert.ok(commands.editItemRecord(officerFound,{...intake,name:'Corrected umbrella',date:'1999-01-01',status:'Returned',matchedId:'forged'}))
const editedItem=state.items.find(row=>row.id===officerFound)
assert.equal(editedItem.name,'Corrected umbrella')
assert.equal(editedItem.date,intake.date)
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
const editedDraft={...loadedDraft,end:'2026-12-06',updatedAt:'1900-01-01T00:00:00Z'}
assert.ok(officerScreen.saveWeeklyDraft(editedDraft),'An Officer can edit a shared draft created by the Head')
assert.deepEqual({...state.weeklyDrafts[0],updatedAt:editedDraft.updatedAt},editedDraft)
assert.ok(Date.parse(state.weeklyDrafts[0].updatedAt)>Date.parse(editedDraft.updatedAt))
assert.deepEqual({...state,weeklyDrafts:beforeDraft.weeklyDrafts},beforeDraft,'An Officer draft save only changes drafts')
assert.ok(retainedDraftSave({...draft,id:'officer-draft',start:'2026-12-07',end:'2026-12-12'}),'An Officer can create a shared draft')
assert.deepEqual({...state,weeklyDrafts:beforeDraft.weeklyDrafts},beforeDraft,'Draft creation preserves deployment and legacy records')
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
assertDeniedVisit(()=>retainedVisitor({...visitInput,gate:'Gate 2 (Side)'}),'Guard outside manual gate denied')
retainedVisitor(visitInput)
assert.ok(state.visitor.result.ok)
assert.equal(state.visitor.visits[0].entryGuardId,'SEC-001','transaction attributes the live Guard')
assertDeniedVisit(()=>commands.checkOutVisitor({visitId:state.visitor.visits[0].id,gate:'Gate 2 (Side)',departed:true,idReturned:false}),'Guard checkout outside manual gate denied')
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
assert.ok(!screen.saveWeeklyDraft({...canonicalInput,duties:canonicalInput.duties.slice(1)}))
assert.ok(!screen.saveWeeklyDraft({...canonicalInput,duties:[...canonicalInput.duties.slice(1),canonicalInput.duties[1]]}))
assert.equal(state,beforeMalformed)
commands.logout()
commands.signIn('00-00990',headPassword)
assert.ok(commands.changePersonnel({kind:'status',id:'SEC-001',status:'Inactive'}))
commands.logout()
commands.signIn(officerProfile.uncId,'OfficerFixture!')
const currentScreen=commands.forSession(sessionKeyFor(state))
assert.ok(currentScreen.saveWeeklyDraft(canonicalInput),'An unchanged inactive selection stays on the draft')
assert.deepEqual(state.weeklyDrafts.find(row=>row.id===canonicalInput.id).duties[0].personnel,canonicalSaved.duties[0].personnel)
const moved=structuredClone(canonicalInput)
delete moved.duties[0].personnel
moved.duties[1].personnel=canonicalSaved.duties[0].personnel
assert.equal(currentScreen.saveWeeklyDraft(moved),false,'An inactive person cannot be added to another duty')
const late=Promise.resolve().then(()=>currentScreen.createItemRecord('LF-LATE',intake))
commands.logout()
commands.signIn('00-00990',headPassword)
const beforeLate=state
assert.equal(await late,false)
assert.equal(state,beforeLate,'A pending callback from an earlier login cannot use the new session')
console.log('PASS: session-bound callbacks, unchanged historical selections, canonical duty snapshots, and release data isolation.')
console.log('PASS: Officer item corrections and recovery, protected release snapshots, Guard-only initial reports, and preserved author snapshots.')
console.log('PASS: centralized role and route policy, guarded store commands, live sessions, denial with no operational changes, manual gates, and protected release.')
