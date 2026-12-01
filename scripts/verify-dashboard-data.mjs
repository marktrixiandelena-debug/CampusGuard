import { itemMatchState } from '../src/features/lost-found/item-matching.ts'
import assert from 'node:assert/strict'
import * as seed from './fixtures/sample-records.ts'
import { dashboardHref, dashboardShift, getDashboardSummary, incidentPresets, itemPresets, matchesIncidentStatus, matchesItemStatus, recentLogbookEntries, visitorPresets } from '../src/features/dashboard/dashboard-data.ts'
import { getOfficerDashboard } from '../src/features/dashboard/officer-dashboard-data.ts'

const summary=getDashboardSummary(seed)
assert.deepEqual(summary,{visitors:19,unresolved:4,awaitingReturn:5,open:2,monitored:2,lostUnresolved:14,possibleMatch:11})
const visitorPreset=visitorPresets['today-entries']
assert.equal(seed.visits.filter(v=>seed.periodMatches(v.date,visitorPreset.period)&&v.outcome===visitorPreset.outcome).length,summary.visitors)
assert.equal(seed.incidents.filter(i=>matchesIncidentStatus(i,incidentPresets.unresolved.status)).length,summary.unresolved)
for(const [preset,count] of [['awaiting-return',summary.awaitingReturn],['unresolved-lost',summary.lostUnresolved],['possible-match',summary.possibleMatch]]){
  const filter=itemPresets[preset]
  assert.equal(seed.items.filter(i=>(!filter.type||i.type===filter.type)&&matchesItemStatus(i,filter.status??'All')&&(!filter.match||itemMatchState(seed.items,i)===filter.match)).length,count,`${preset} source records match the dashboard`)
}

const open=seed.incidents.find(i=>i.status==='Open')
const held=seed.items.find(i=>matchesItemStatus(i,'Awaiting Return'))
const changed={...seed,incidents:seed.incidents.map(i=>i.id===open.id?{...i,status:'Resolved'}:i),items:seed.items.map(i=>i.id===held.id?{...i,status:'Returned'}:i)}
assert.equal(getDashboardSummary(changed).unresolved,3)
assert.equal(getDashboardSummary(changed).awaitingReturn,4)
assert.equal(getDashboardSummary({...seed,incidents:[...seed.incidents,{...open,id:'older-open',date:'2025-01-01'}]}).unresolved,5,'Outstanding incidents include earlier dates')
assert.equal(summary.possibleMatch,11,'Possible matches count reports, not confirmed pairs')

const empty={visits:[],incidents:[],items:[],assignments:[]}
assert.deepEqual(Object.values(getDashboardSummary(empty)),Array(7).fill(0))
for(const logbook of ['incidents','visitors','items']){
  assert.deepEqual(recentLogbookEntries(empty,logbook),[])
  const recent=recentLogbookEntries(seed,logbook)
  assert.equal(recent.length,5)
  for(let i=1;i<recent.length;i++)assert.ok(`${recent[i-1].date}T${recent[i-1].time}`>=`${recent[i].date}T${recent[i].time}`)
}
const first=seed.incidents[0]
const ties={...empty,incidents:[{...first,id:'A'},{...first,id:'C'},{...first,id:'B'}]}
assert.deepEqual(recentLogbookEntries(ties,'incidents').map(i=>i.id),['C','B','A'])
const url=new URL(dashboardHref('/personnel/duty-schedule',{date:seed.TODAY,...dashboardShift}),'http://localhost')
assert.equal(url.searchParams.get('from'),'dashboard')
assert.equal(url.searchParams.get('date'),seed.TODAY)
assert.equal(url.searchParams.get('start'),'06:00')
console.log('PASS: dashboard counts and matching source presets, all-date follow-ups, record/return/schedule changes, distinct guards, recent ordering and limits, empty states, and dashboard links.')

const sameMinuteVisits=[{...seed.visits[0],id:'Z-earlier',entryAt:'2026-11-16T03:00:00.000Z'},{...seed.visits[0],id:'A-later',entryAt:'2026-11-16T03:00:00.001Z'}]
assert.deepEqual(recentLogbookEntries({...empty,visits:sameMinuteVisits},'visitors').map(v=>v.id),['A-later','Z-earlier'],'Recent visits use confirmed timestamps, not random ID order')
assert.equal(getDashboardSummary(seed,'2026-11-16').visitors,0,'Visitor Today uses the selected campus date')

const officerRecords={monitoredVisits:[],items:[],people:[],weeklyDrafts:[]}
const campusToday='2026-11-30'
const officerEmpty=getOfficerDashboard(officerRecords,campusToday)
assert.equal(officerEmpty.draft,undefined)
assert.deepEqual(officerEmpty.recent,[])
assert.deepEqual(officerEmpty.gates.map(gate=>gate.inside),[0,0])
const inactiveDuty={personnel:{id:'inactive',name:'Historical selection'}}
const draft={id:'current',start:'2026-11-28',end:campusToday,updatedAt:'2026-11-29T10:00:00Z',duties:[inactiveDuty,{}]}
const upcoming={...draft,id:'nearest',start:'2026-12-01',end:'2026-12-05',updatedAt:'2026-11-30T10:00:00Z'}
const later={...upcoming,id:'later',start:'2026-12-07',end:'2026-12-12'}
const inCustody={...held,date:campusToday,time:'08:00',ownershipVerified:false,verification:undefined,release:undefined}
const officerPopulated=getOfficerDashboard({
  monitoredVisits:[
    {id:'older-inside',date:'2026-11-29',time:'06:00',gate:'Gate 1 (Main)',status:'Inside',outcome:'Entered'},
    {id:'entered',date:campusToday,time:'08:00',entryAt:'2026-11-30T00:00:00.001Z',gate:'Gate 2 (Side)',status:'Exited',outcome:'Entered'},
    {id:'denied',date:campusToday,time:'06:00',gate:'Gate 2 (Side)',outcome:'Denied'},
  ],
  items:[inCustody,{...inCustody,id:'verified',time:'07:30',ownershipVerified:true}],
  people:[{id:'inactive',status:'Inactive'},{id:'active',status:'Active'}],
  weeklyDrafts:[upcoming,later,draft,{...draft,id:'older-current',updatedAt:'2026-11-28T10:00:00Z'}],
},campusToday)
assert.deepEqual(officerPopulated.draft,{record:draft,current:true,assigned:1,vacant:1,unavailable:1})
assert.deepEqual(officerPopulated.gates.map(({inside,entries,denied})=>[inside,entries,denied]),[[1,0,0],[0,1,1]])
assert.deepEqual([officerPopulated.custody,officerPopulated.pending,officerPopulated.active,officerPopulated.totalPeople],[2,1,1,2])
assert.deepEqual(officerPopulated.recent.map(row=>row.id),['entered',inCustody.id,'verified','denied','older-inside'])
assert.equal(getOfficerDashboard({...officerRecords,weeklyDrafts:[later,upcoming]},campusToday).draft.record.id,'nearest')
assert.equal(getOfficerDashboard({...officerRecords,weeklyDrafts:[draft]},'2026-12-01').draft,undefined)
console.log('PASS: Officer dashboard scopes, empty states, current and next draft selection, historical coverage warnings, and merged recent activity.')
