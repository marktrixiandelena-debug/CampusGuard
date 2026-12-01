import { changeItemRecords, matchReasons, itemMatchState } from '../src/features/lost-found/item-matching.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projectOperationalActivity } from '../src/features/dashboard/operational-activity.ts'
import { dutyPeriodSummary, operationalPeriod } from '../src/features/reporting/operational-summary.ts'
import { upcomingDutyPeriod, weeklyDuties } from '../src/features/personnel/weekly-duty-template.ts'
import { ownFinalizedDutySchedules, finalizedCoverage, finalizedDuties, finalizedDutyCounts, finalizedDutySchedules } from '../src/features/personnel/deployment.ts'
import { copyWeeklySelections, previousWeeklyDraft, migrateWeeklyDraft, weeklyAssignmentConflicts } from '../src/features/personnel/weekly-draft.ts'
import { dutyResponsibility, weeklyDutyGroups } from '../src/features/personnel/weekly-duty-groups.ts'
import { campusDateTime } from '../src/features/visitors/visitor-data.ts'
import { itemDocumentPrefill, itemDocumentTemplate, recordItemRelease } from '../src/features/lost-found/item-documents.ts'
import { buildItemRecord } from '../src/features/lost-found/item-intake.ts'
import { assignments, incidents, items, overlaps, people, periodMatches, TODAY, visits } from './fixtures/sample-records.ts'
import './verify-rbac-commands.mjs'

const weeklyDay={start:'2026-11-30',end:'2026-11-30'}
const assignedSlot=number=>({...weeklyDuties[number-1],personnel:{id:'weekly-person',name:'Historical name'}})
const checkWeekly=(duties,period=weeklyDay,drafts=[])=>weeklyAssignmentConflicts(period,duties,drafts)
assert.equal(checkWeekly([assignedSlot(3),assignedSlot(4)]).internal.length,0,'Touching duty times do not conflict')
assert.equal(checkWeekly([assignedSlot(1),assignedSlot(3)]).internal.length,1)
assert.equal(checkWeekly([assignedSlot(1),assignedSlot(22)]).internal.length,0)
assert.equal(checkWeekly([assignedSlot(3),assignedSlot(22)]).internal.length,0,'One covered day has no following morning duty')
assert.equal(checkWeekly([assignedSlot(3),assignedSlot(22)],{...weeklyDay,end:'2026-12-01'}).internal.length,1,'Night duty overlaps the next covered morning')
const sourceSchedule={...weeklyDay,id:'source',updatedAt:'2026-11-30T01:00:00Z',duties:[assignedSlot(22)]}
const nextWeeklyDay={start:'2026-12-01',end:'2026-12-01'}
assert.equal(checkWeekly([assignedSlot(3)],nextWeeklyDay,[sourceSchedule]).between.length,1,'A separate draft can conflict across midnight')
assert.equal(checkWeekly([assignedSlot(4)],nextWeeklyDay,[sourceSchedule]).between.length,0)
assert.equal(weeklyAssignmentConflicts(weeklyDay,[assignedSlot(22)],[sourceSchedule],'source').between.length,0,'Editing excludes the same draft')
assert.equal(previousWeeklyDraft([sourceSchedule],weeklyDay.start),undefined)
assert.equal(previousWeeklyDraft([{...sourceSchedule,id:'older',end:'2026-11-29'},sourceSchedule],nextWeeklyDay.start),sourceSchedule)
const currentPerson={id:'weekly-person',name:'Current name',status:'Active'}
assert.deepEqual(copyWeeklySelections(sourceSchedule,new Map([[currentPerson.id,currentPerson]])).selections[22].name,'Current name')
assert.deepEqual(copyWeeklySelections(sourceSchedule,new Map([[currentPerson.id,{...currentPerson,status:'Inactive'}]])),{selections:{},skipped:{22:'Historical name'}})
assert.equal(sourceSchedule.duties[0].personnel.name,'Historical name')

assert.ok(people.every(person=>typeof person.uncId==='string'&&person.uncId.startsWith('00-')))
assert.equal(new Set(people.map(person=>person.uncId)).size,people.length)
assert.equal(visits.filter(v=>v.date===TODAY&&v.outcome==='Entered').length,19)
assert.equal(items.filter(i=>i.type==='Found'&&i.status!=='Returned').length,5)
const lostFormItem=items.find(item=>item.id==='LF-010')
const foundFormItem=items.find(item=>item.id==='LF-001')
assert.equal(itemDocumentTemplate(lostFormItem),'lost')
assert.equal(itemDocumentTemplate(foundFormItem),'found')
assert.deepEqual(itemDocumentPrefill(lostFormItem),{
  referenceNumber:lostFormItem.id,itemName:lostFormItem.name,itemDescription:lostFormItem.description,
  reportedAt:lostFormItem.date+'T'+lostFormItem.time,lastKnownLocation:lostFormItem.location,reporterName:lostFormItem.reporter,contact:lostFormItem.contact,
})
const foundFields=itemDocumentPrefill(foundFormItem)
const actors={role:'Security Head',accountId:'HEAD',name:'Test officer',personId:'PERSON-HEAD',gates:[],prepareFormalReport:false}
const actionAt='2026-11-28T01:00:00.000Z'
const candidates=[{...lostFormItem,name:'Umbrella',brand:'Demo',model:'U1',color:'Blue'},{...foundFormItem,name:'Umbrella',brand:'Demo',model:'U1',color:'Blue'}]
assert.ok(matchReasons(...candidates).includes('Same color'))
const matchChange={id:candidates[0].id,candidateId:candidates[1].id}
const dismissed=changeItemRecords(candidates,{...matchChange,kind:'dismiss'},actors,actionAt)
assert.equal(itemMatchState(dismissed,dismissed[0]),'')
const confirmed=changeItemRecords(candidates,{...matchChange,kind:'match'},actors,actionAt)
assert.equal(itemMatchState(confirmed,confirmed[0]),'Confirmed Match')
assert.deepEqual(confirmed.map(item=>item.status),['Unresolved','In Custody'])
assert.ok(!confirmed[1].ownershipVerified)
assert.equal(changeItemRecords(confirmed,{kind:'recover',id:confirmed[0].id,confirmed:true},actors,actionAt),confirmed)
assert.equal(changeItemRecords(candidates,{kind:'recover',id:candidates[0].id,confirmed:false},actors,actionAt),candidates)
assert.equal(changeItemRecords(candidates,{kind:'recover',id:candidates[0].id,confirmed:true},actors,actionAt)[0].status,'Recovered')
const oneSided=[candidates[0],{...candidates[1],matchedId:candidates[0].id}]
assert.equal(changeItemRecords(oneSided,{kind:'recover',id:candidates[0].id,confirmed:true},actors,actionAt),oneSided)
const historicalReturn=[confirmed[0],{...confirmed[1],status:'Returned'}]
const historicalRecovery=changeItemRecords(historicalReturn,{kind:'recover',id:confirmed[0].id,confirmed:true},actors,actionAt)
assert.equal(historicalRecovery[0].status,'Recovered')
assert.equal(historicalRecovery[1],historicalReturn[1])
assert.deepEqual(matchReasons({...candidates[0],status:'Recovered'},candidates[1]),[])
const releaseAt='2026-11-28T01:00:00.000Z'
const releaseActor={role:'Security Head',accountId:'HEAD',name:'Test officer'}
const releaseInput={itemId:foundFormItem.id,recipient:'Test claimant',location:'Security Office',remarks:'Fixture',confirmed:true,recoverLinked:false}
const releaseFixture={items:[{...foundFormItem,matchedId:lostFormItem.id,claimant:'Test claimant',ownershipVerified:true,
  verification:{idType:'Student ID',actorId:'HEAD',actorName:'Test officer',at:releaseAt}},
{...lostFormItem,category:foundFormItem.category,matchedId:foundFormItem.id}],itemDocuments:[]}
const handover=(state,input=releaseInput,actor=releaseActor)=>recordItemRelease(state,input,actor,releaseAt,'2026-11-28T09:00')
assert.equal(handover(releaseFixture,{...releaseInput,confirmed:false}),releaseFixture)
assert.equal(handover(releaseFixture,releaseInput,{...releaseActor,role:'Guard'}),releaseFixture)
const released=handover(releaseFixture)
assert.equal(released.items[0].status,'Returned')
assert.equal(released.items[1].status,lostFormItem.status)
assert.equal(released.itemDocuments[0].itemId,foundFormItem.id)
assert.equal(released.itemDocuments[0].revision,1)
assert.equal(released.itemDocuments[0].fields.itemLocation,foundFormItem.location)
assert.equal(handover(released),released)
assert.equal(handover(releaseFixture,{...releaseInput,recoverLinked:true}).items[1].status,'Recovered')
assert.equal(foundFields.foundLocation,foundFormItem.location)
assert.equal(foundFields.finderName,foundFormItem.reporter)
assert.equal(foundFields.contact,foundFormItem.contact)
assert.equal(foundFields.foundAt,undefined)
assert.equal(itemDocumentPrefill({...foundFormItem,date:'2026-02-31',time:'25:00'}).reportedAt,undefined)
const fromForm={
  type:'Found',name:' Umbrella ',description:' Blue fabric ',location:' Library ',date:TODAY,time:'14:20',
  category:'Personal Items',reporterType:'Guard',reporter:'Security staff',contact:'',photo:undefined,
}
const formItem=buildItemRecord('LF-check',fromForm,TODAY)
assert.equal(formItem.reporter,'Security staff')
assert.equal(formItem.name,'Umbrella')
assert.equal(formItem.status,'In Custody')
assert.equal(formItem.time,'14:20')
assert.deepEqual(buildItemRecord('LF-check',{
  type:'Found',name:'Umbrella',description:'Blue fabric',location:'Library',date:TODAY,time:'14:20',
  category:'Personal Items',reporterType:'Guard',reporter:'Security staff',contact:'',photo:undefined,
},TODAY),formItem)
assert.equal(buildItemRecord('LF-check',{...fromForm,date:'2999-01-01'},TODAY),undefined)
assert.equal(buildItemRecord('LF-check',{...fromForm,reporter:''},TODAY),undefined)
assert.equal(incidents.filter(i=>i.status==='Open').length,2)
assert.equal(assignments.filter(a=>a.date===TODAY).length,6)
assert.equal(overlaps(assignments),false)
const base={id:'test',personId:'SEC-001',location:'Library',date:TODAY,start:'06:00',end:'14:00'}
assert.equal(overlaps([base,{...base,id:'other',personId:'SEC-002'}]),false,'A group can contain several guards')
assert.equal(overlaps([base,{...base,id:'other',start:'14:00',end:'18:00'}]),false,'Adjacent shifts are allowed')
assert.equal(overlaps([base,{...base,id:'other',location:'Gate',start:'13:00',end:'18:00'}]),true,'The same guard cannot overlap shifts')
assert.equal(overlaps([base,{...base,id:'other',date:'2026-10-20'}]),false,'Dates have separate rosters')
assert.equal(periodMatches('2026-10-19','Today'),true)
assert.equal(periodMatches('2026-09-19','Today'),false)
assert.equal(periodMatches('2026-10-25','Week'),true)
assert.equal(periodMatches('2026-10-26','Week'),false)
assert.equal(new Set(items.map(i=>i.id)).size,items.length)
assert.equal(new Set(incidents.map(i=>i.id)).size,incidents.length)

const attributedVisit={...visits[0],id:'VIS-TEST',date:'2026-10-19',time:'18:00',entryAt:'2026-10-19',outcome:'Entered',entryGuardId:undefined,entryActorId:'ACCOUNT-HEAD',exitGuardId:'SEC-002',exitAt:'2026-10-19T16:05:00Z',exitGate:'Gate 2 (Side)'}
const assignedIncident={...incidents[0],id:'INC-TEST',date:'2026-10-18',personnel:'SEC-001'}
const legacyActivity={id:'legacy-roster',date:'2026-10-19',event:'Roster created',detail:'Sample roster',actor:'Security Head'}
const head={role:'Security Head',accountId:'ACCOUNT-HEAD',personId:'PERSON-HEAD',gates:[]}
const history=projectOperationalActivity(head,{activities:[legacyActivity],visits:[attributedVisit],incidents:[assignedIncident],
  incidentCases:{},items:[],itemDocuments:[],weeklyDrafts:[]})
assert.deepEqual(history.map(row=>[row.event,row.date,row.time,row.actorKey]),[
  ['Visitor Check-Out','2026-10-20','00:05:00','SEC-002'],
  ['Visitor Check-In','2026-10-19','18:00','ACCOUNT-HEAD'],
  ['Roster created','2026-10-19',undefined,'Security Head'],
])
assert.equal(history[1].actor,'Name not recorded')
assert.equal(history[1].at,undefined)
const slot={scheduleId:'schedule',date:'2026-10-19',duty:weeklyDuties[2],personnel:{id:'person'},startAt:Date.parse('2026-10-18T22:00:00Z'),endAt:Date.parse('2026-10-19T02:00:00Z')}
const vacantWindow={...slot,personnel:undefined,startAt:slot.endAt,endAt:Date.parse('2026-10-19T03:00:00Z')}
const restoredWindow={...slot,startAt:vacantWindow.endAt,endAt:Date.parse('2026-10-19T06:00:00Z')}
const coverage=dutyPeriodSummary([slot,slot,vacantWindow,restoredWindow])
assert.deepEqual([coverage.slots,coverage.assigned,coverage.vacant,coverage.personnel],[1,2,1,1])
assert.equal(coverage.byGroup.find(group=>group.name==='Gate 1 Operations').value,2)
const manilaVisit={...attributedVisit,entryAt:'2026-10-19T16:05:00Z'}
const period=operationalPeriod({visits:[manilaVisit,manilaVisit],incidents:[],items:[]},{from:'2026-10-20',to:'2026-10-20'},[])
assert.deepEqual(period.visits.map(row=>[row.id,row.date]),[['VIS-TEST','2026-10-20']])
const unclassified={...incidents[0],date:'',time:'',type:'',
  initialSubmission:{submittedAt:'2026-10-19T16:05:00Z'}}
assert.deepEqual(operationalPeriod({visits:[],incidents:[unclassified],items:[]},
  {from:'2026-10-20',to:'2026-10-20'},[]).incidents,[unclassified])
console.log('PASS: shared fixture totals, unique record IDs, date boundaries, group assignments, and shift-overlap rules.')

const reference=readFileSync(new URL('../references/UNC_WEEKLY_DUTY_DETAILS_REFERENCE.md',import.meta.url),'utf8')
const dutyRows=reference.split(/\r?\n/).filter(row=>/^\| \d+ \|/.test(row))
  .map(row=>row.split('|').slice(1,-1).map(field=>field.trim()))
assert.equal(dutyRows.length,25)
assert.deepEqual(weeklyDuties.map(duty=>[String(duty.number),duty.description,duty.start,duty.end,duty.shift,duty.designation||'—']),dutyRows)
assert.equal(weeklyDuties.filter(duty=>duty.shift==='Day').length,21)
assert.equal(weeklyDuties.filter(duty=>duty.end<duty.start).length,4)
assert.deepEqual(weeklyDutyGroups.flatMap(group=>group.slots).sort((a,b)=>a-b),weeklyDuties.map(duty=>duty.number))
assert.deepEqual(weeklyDutyGroups.map(group=>[
  group.slots.filter(number=>weeklyDuties[number-1].shift==='Day').length,
  group.slots.filter(number=>weeklyDuties[number-1].shift==='Night').length,
]),[[1,1],[8,1],[3,1],[3,1],[2,0],[2,0],[2,0]])
const tours=Object.groupBy(weeklyDuties,duty=>duty.start+'–'+duty.end)
assert.deepEqual(Object.fromEntries(Object.entries(tours).map(([time,rows])=>[time,rows.length])),{
  '06:00–14:00':4,'06:00–18:00':5,'07:00–19:00':6,'08:00–20:00':2,'14:00–22:00':4,'18:00–06:00':2,'19:00–07:00':2,
})
assert.notEqual(dutyResponsibility(weeklyDuties[9]),dutyResponsibility(weeklyDuties[10]))
assert.deepEqual(upcomingDutyPeriod('2026-11-27'),{start:'2026-11-30',end:'2026-12-05'})
assert.deepEqual(upcomingDutyPeriod(campusDateTime(new Date('2026-11-29T17:00:00Z')).date),{start:'2026-11-30',end:'2026-12-05'})
assert.deepEqual(upcomingDutyPeriod('2026-12-29'),{start:'2027-01-04',end:'2027-01-09'})
console.log('PASS: all 25 institutional duty rows and Monday–Saturday campus coverage defaults.')

const roster={id:'week-1',start:'2026-10-19',end:'2026-10-24',updatedAt:'2026-10-18T00:00:00Z',duties:weeklyDuties}
const asFinalized=(draft,duties=draft.duties)=>({...draft,status:'Finalized',finalization:{
  snapshot:{controlNumber:'UNC-FM-SO-09',start:draft.start,end:draft.end,duties}}})
const {schedules}=finalizedDutySchedules([asFinalized(roster),...['Draft','Pending Approval','Returned for Revision'].map(status=>migrateWeeklyDraft({...roster,status}))])
assert.equal(schedules.length,1)
assert.deepEqual(finalizedDutySchedules([{...roster,status:'Finalized'}]),{schedules:[],unavailable:true})
const legacyEvent={...asFinalized(roster).finalization,status:'Published',actor:{accountId:'head'},at:'2026-10-18T00:00:00Z',revision:2}
const migrated=migrateWeeklyDraft({...roster,status:'Published',history:[legacyEvent]})
assert.equal(migrated.status,'Finalized')
assert.equal(migrated.finalization.snapshot,legacyEvent.snapshot)
assert.equal(migrated.finalization.at,legacyEvent.at)
assert.deepEqual(migrated.history,[legacyEvent])
for(const status of ['Pending Approval','Returned for Revision'])assert.equal(migrateWeeklyDraft({...roster,status}).status,'Draft')
assert.equal(finalizedDutySchedules([migrateWeeklyDraft({...roster,status:'Published'})]).unavailable,true)
const project=(date,time='')=>finalizedDuties(schedules,date,date,time)
assert.equal(project('2026-10-19').length,25)
assert.equal(project('2026-10-20').length,29)
assert.deepEqual(project('2026-10-25','06:00').map(({duty,date})=>[duty.number,date]),[[22,'2026-10-24'],[23,'2026-10-24']])
assert.deepEqual(project('2026-10-25','07:00'),[])
const manila=campusDateTime(new Date('2026-10-24T22:59:00Z'))
assert.equal(project(manila.date,manila.time).length,2)
assert.ok(project('2026-10-19','14:00').some(({duty})=>duty.number===4))
assert.ok(!project('2026-10-19','14:00').some(({duty})=>duty.number===3))
const frozenDutyRows=weeklyDuties.map(duty=>[1,22].includes(duty.number)?{...duty,personnel:{id:'own',name:'Recorded name'}}:
  duty.number===3?{...duty,personnel:{id:'inactive',name:'Inactive person'}}:
  duty.number===4?{...duty,personnel:{id:'missing',name:'Missing person'}}:duty)
const attached=finalizedDutySchedules([asFinalized(roster,frozenDutyRows)]).schedules
const staff=[{id:'own',name:'Renamed person',status:'Active'},{id:'inactive',status:'Inactive'}]
const expectedCoverage=finalizedCoverage(attached,'2026-10-19','06:00',staff)
assert.deepEqual(expectedCoverage.today,{staff:1,assigned:4,vacant:21,unavailable:2},'Count each eligible person once and separate unavailable assignments from vacancies')
assert.equal(expectedCoverage.now.staff,0)
const ownSchedules=ownFinalizedDutySchedules(attached,'own')
assert.deepEqual(ownSchedules[0].duties.map(duty=>duty.personnel.name),['Recorded name','Recorded name'])
assert.equal(ownFinalizedDutySchedules(attached,'other').length,0)
const carry=finalizedDuties(ownSchedules,'2026-10-24','2026-10-25')
assert.equal(carry.length,3,'Overnight duty occurs once across a date range')
assert.equal(finalizedDutyCounts(finalizedDuties(attached,'2026-10-19','2026-10-19'),staff,true).staff,3)
const adjacent=finalizedDutySchedules([asFinalized(roster),asFinalized({...roster,id:'week-2',start:'2026-10-25',end:'2026-10-26'})]).schedules
assert.deepEqual(finalizedDuties(adjacent,'2026-10-25','2026-10-25','06:00').map(row=>row.scheduleId),['week-1','week-1','week-2','week-2','week-2','week-2','week-2','week-2','week-2','week-2','week-2'])
console.log('PASS: Finalized snapshot scope, legacy exclusion, eligibility, historical personnel labels, exact Manila duty windows and overnight carryover.')

const palette=Object.fromEntries([...readFileSync(new URL('../src/styles/index.css',import.meta.url),'utf8').matchAll(/--([\w-]+):\s*(#[\da-f]{3,6})\b/gi)].map(([,name,color])=>[name,color]))
function luminance(color){
  assert.ok(color,'The tested palette token must exist')
  const hex=color.length===4?color.slice(1).split('').map(c=>c+c).join(''):color.slice(1)
  return [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4).reduce((total,c,i)=>total+c*[0.2126,0.7152,0.0722][i],0)
}
for(const [foreground,background,minimum] of [
  ['text','surface',4.5],['text-secondary','page-bg',4.5],['text-muted','surface-subtle',4.5],
  ['surface','navy-soft',4.5],['surface','sidebar-active',4.5],
  ['selection-text','selection-bg',4.5],['selection-text','selection-hover',4.5],
  ['info','info-bg',4.5],['success','success-bg',4.5],['warning','warning-bg',4.5],['danger','danger-bg',4.5],
  ['control-border','surface',3],['control-border','selection-bg',3],
  ['focus','surface',3],['focus','page-bg',3],['selection-border','selection-bg',3],
]){
  const values=[luminance(palette[foreground]),luminance(palette[background])].sort((a,b)=>b-a)
  assert.ok((values[0]+0.05)/(values[1]+0.05)>=minimum,`${foreground} on ${background} must meet ${minimum}:1 contrast`)
}
console.log('PASS: shared text, selection, status, control-border, and keyboard-focus color contrast.')
