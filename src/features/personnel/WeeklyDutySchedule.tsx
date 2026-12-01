import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ChevronDown, FileText, ListFilter, Moon, PanelRight, Plus, Search, Sun, Undo2, X } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useDemo } from '../../app/store'
import type { Person } from '../../data/data'
import { Badge, Field, Footer, Heading, Modal, Panel, Segments, Select } from '../../shared/ui/ui'
import { hasPermission } from '../auth/auth-data'
import { campusDateTime } from '../visitors/visitor-data'
import { formatReportDate } from '../reporting/reporting'
import { formatDutyTour, upcomingDutyPeriod, weeklyDuties } from './weekly-duty-template'
import { copyWeeklySelections, overlappingDrafts, previousWeeklyDraft, validWeeklyPeriod, weeklyApprovalIssues, weeklyAssignmentConflicts, weeklyDocumentCode, weeklyEditable, weeklyStatus } from './weekly-draft'
import type { DutySelection, WeeklyDraft, WeeklyDraftDuty, WeeklyPeriod, WeeklySnapshot, WeeklyStatus, WeeklyTransition } from './weekly-draft'
import { dutyResponsibility, weeklyDutyGroups } from './weekly-duty-groups'
import TemporaryReassignments from './TemporaryReassignments'
import './weekly-duty-schedule.css'

export const weeklySchedulePath='/personnel/duty-schedule'
export const newWeeklySchedulePath=weeklySchedulePath+'/new'
export const weeklyDraftPath=weeklySchedulePath+'/draft/'

export function WeeklyDutyRecords(){
  const {weeklyDrafts,currentUser}=useDemo()
  const {state}=useLocation()
  const [pendingOnly,setPendingOnly]=useState(false)
  const canApprove=hasPermission(currentUser,'schedule.approve')
  const records=weeklyDrafts.filter(row=>!pendingOnly||weeklyStatus(row)==='Pending Approval').sort((a,b)=>b.start.localeCompare(a.start)||b.updatedAt.localeCompare(a.updatedAt))
  return <section className="weekly-duty">
    <Heading title="Duty Schedule" subtitle="Prepare weekly duty assignments." action={
      <div className="weekly-page-actions">
        <Link className="primary" to={newWeeklySchedulePath}><Plus size={16} aria-hidden="true"/>Create Schedule</Link>
      </div>
    }/>
    {state?.savedDraft&&<p role="status" className="callout green">Weekly schedule draft saved.</p>}
    {state?.missingDraft&&<p role="status" className="callout amber">This draft is unavailable. Saved drafts reset when you refresh.</p>}
    <Panel title="Weekly Schedule Records" className="weekly-records" action={<div className="weekly-lifecycle-actions">
      {canApprove&&<Select label="Filter schedule records" value={pendingOnly?'Pending Approval':'All schedules'} options={['All schedules','Pending Approval']} change={value=>setPendingOnly(value==='Pending Approval')}/>}
      <small className="muted">{records.length} {records.length===1?'record':'records'}</small>
    </div>}>
      <table className="weekly-record-table">
        <thead><tr>{['Coverage period','Assigned duties','Status','Last updated','Actions'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{records.length?records.map(draft=>{
          const period=`${formatReportDate(draft.start)} – ${formatReportDate(draft.end)}`
          return <tr key={draft.id} className="weekly-record-row">
            <th scope="row">{period}</th>
            <td>{draft.duties.filter(duty=>duty.personnel).length} / {draft.duties.length}<span className="weekly-record-mobile"> assigned</span></td>
            <td><Badge value={weeklyStatus(draft)}/></td>
            <td><span className="weekly-record-mobile">Updated </span>{formatReportDate(campusDateTime(new Date(draft.updatedAt)).date)}</td>
            <td><Link className="text-button" to={weeklyDraftPath+draft.id} aria-label={`Open ${weeklyStatus(draft).toLowerCase()} schedule for ${period}`}>
              {weeklyEditable(draft)?'Open Draft':weeklyStatus(draft)==='Pending Approval'&&canApprove?'Review Schedule':'View Schedule'}
            </Link></td>
          </tr>
        }):<tr><td colSpan={5} className="empty">
          <strong>{pendingOnly?'No schedules pending approval':'No weekly schedules yet'}</strong>
          {!pendingOnly&&<p>Choose Create Schedule to start preparing a roster.</p>}
        </td></tr>}</tbody>
      </table>
    </Panel>
    <TemporaryReassignments/>
  </section>
}


type HistoricalPreview={snapshot:WeeklySnapshot;status:WeeklyStatus}
function WeeklySchedulePreview({period,duties,selections,status='Draft',controlNumber=weeklyDocumentCode,close}:{period:WeeklyPeriod;duties:readonly WeeklyDraftDuty[];selections:Record<number,DutySelection>;status?:WeeklyStatus;controlNumber?:string;close:()=>void}){
  const {isCurrentSession}=useDemo()
  const [printing,setPrinting]=useState(false)
  const printed=useRef(false)
  useEffect(()=>{
    if(!printing)return
    const afterPrint=()=>{printed.current=false;setPrinting(false)}
    window.addEventListener('afterprint',afterPrint)
    const frame=requestAnimationFrame(()=>{
      if(!printed.current&&isCurrentSession()){printed.current=true;window.print()}
    })
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('afterprint',afterPrint)}
  },[printing,isCurrentSession])
  const coverage=validWeeklyPeriod(period)
    ?`${formatReportDate(period.start)} – ${formatReportDate(period.end)}`
    :!period.start||!period.end?'Coverage dates are incomplete.':'Coverage dates are invalid.'
  const sheet=<article className="weekly-preview-sheet" aria-label="Weekly Duty Details">
      <header className="weekly-preview-heading">
        <div><p>University of Nueva Caceres · Security Office</p><h3>Weekly Duty Details</h3></div>
        <div><span>{controlNumber}</span><Badge value={status==='Draft'?'DRAFT':status}/></div>
      </header>
      <p className="weekly-preview-coverage"><strong>Coverage period</strong> {coverage}</p>
      {(['Day','Night'] as const).map(shift=><section key={shift} aria-label={shift+' Shift'}>
        <h4>{shift} Shift</h4>
        <table className="weekly-preview-table" aria-label={shift+' Shift duties'}>
          <thead><tr>{['No.','Post description','Tour of duty','Personnel'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{duties.filter(duty=>duty.shift===shift).map(duty=><tr key={duty.number} data-preview-duty={duty.number}>
            <td>{duty.number}</td>
            <th scope="row">{duty.description}</th>
            <td className="weekly-duty-hours">{formatDutyTour(duty)}{duty.end<duty.start&&<small>Ends next day</small>}</td>
            <td>{selections[duty.number]?.name}</td>
          </tr>)}</tbody>
        </table>
      </section>)}
    </article>
  return <Modal title="Preview Schedule" className="weekly-preview" wide close={close}>{dismiss=><>
    {sheet}
    <footer><button type="button" className="outline" onClick={dismiss}>Close</button>
      <button type="button" className="primary" disabled={printing} onClick={()=>setPrinting(true)}>Print / Save as PDF</button></footer>
    {printing&&createPortal(<div className="weekly-print-root">{sheet}</div>,document.body)}
  </>}</Modal>
}

type WeeklySelections={selections:Record<number,DutySelection>;skipped:Record<number,string>}
type AssignmentChange=WeeklySelections&{number?:number}
const groupSlotOrder=weeklyDutyGroups.flatMap(group=>group.slots)
const dutyLabel=(duty:WeeklyDraftDuty)=>`Duty ${duty.number} · ${duty.name} · ${formatDutyTour(duty)}`
const selectionsFrom=(duties:readonly WeeklyDraftDuty[]):Record<number,DutySelection>=>
  Object.fromEntries(duties.flatMap(duty=>duty.personnel?[[duty.number,duty.personnel]]:[]))
const formatPeriod=({start,end}:WeeklyPeriod)=>`${formatReportDate(start)} – ${formatReportDate(end)}`

function WeeklyHistory({draft,onPreview}:{draft:WeeklyDraft;onPreview:(preview:HistoricalPreview)=>void}){
  if(!draft.history?.length)return null
  return <details className="weekly-issues">
    <summary>Schedule history</summary>
    <ol className="weekly-history-list">{[...draft.history].reverse().map(entry=>{
      const {date,seconds}=campusDateTime(new Date(entry.at))
      return <li key={entry.revision}>
        <strong>{entry.status}</strong> · {entry.actor.name} · <time dateTime={entry.at}>{formatReportDate(date)} {seconds} (Manila)</time>
        {entry.status==='Returned for Revision'?<p>{entry.reason}</p>:<div>
          <button type="button" className="text-button" onClick={()=>onPreview({snapshot:entry.snapshot,status:entry.status})}>Preview version {entry.revision}</button>
          {entry.status==='Published'&&entry.acknowledgedVacancies.length>0&&<p>Acknowledged vacant duties: {entry.acknowledgedVacancies.join(', ')}.</p>}
        </div>}
      </li>
    })}</ol>
  </details>
}

function HistoricalSchedulePreview({preview,close}:{preview:HistoricalPreview;close:()=>void}){
  return <WeeklySchedulePreview period={preview.snapshot} duties={preview.snapshot.duties} selections={selectionsFrom(preview.snapshot.duties)}
    status={preview.status} controlNumber={preview.snapshot.controlNumber} close={close}/>
}

function ApprovalBlockers({issues,period}:{issues:ReturnType<typeof weeklyApprovalIssues>;period:WeeklyPeriod}){
  if(!issues.blocked)return null
  return <div className="callout amber weekly-blockers">
    <strong>Resolve before approval</strong>
    <ul>
      {!validWeeklyPeriod(period)&&<li>Enter valid coverage dates.</li>}
      {issues.unavailable.map(duty=><li key={duty.number}>{duty.personnel?.name} is unavailable · {dutyLabel(duty)}</li>)}
      {issues.conflicts.internal.map(({first,second})=><li key={`${first.number}-${second.number}`}>{first.personnel?.name} has overlapping duties {first.number} and {second.number}.</li>)}
      {issues.coverageOverlaps.map(row=><li key={row.id}>Coverage overlaps the published schedule for {formatPeriod(row)}.</li>)}
      {issues.conflicts.between.map(({first,second,draft})=><li key={`${draft.id}-${first.number}-${second.number}`}>
        {first.personnel?.name} has overlapping duty {first.number} and published duty {second.number} for {formatPeriod(draft)}.
      </li>)}
    </ul>
  </div>
}

function WeeklyLifecycleControls({draft,dirty=false}:{draft:WeeklyDraft;dirty?:boolean}){
  const {currentUser,people,weeklyDrafts,transitionWeeklySchedule}=useDemo()
  const [action,setAction]=useState<WeeklyTransition['kind']>()
  const [reason,setReason]=useState('')
  const [acknowledgeVacancies,setAcknowledge]=useState(false)
  const [error,setError]=useState('')
  const issues=weeklyApprovalIssues(draft,draft.id,weeklyDrafts,people)
  const canSubmit=weeklyEditable(draft)&&hasPermission(currentUser,'schedule.submit')
  const canReview=weeklyStatus(draft)==='Pending Approval'&&hasPermission(currentUser,'schedule.approve')
  if(!canSubmit&&!canReview)return null
  const labels={submit:'Submit for Approval',return:'Return for Revision',publish:'Approve & Publish'}
  function open(kind:WeeklyTransition['kind']){
    setReason('');setAcknowledge(false);setError('');setAction(kind)
  }
  return <>
    <div className="weekly-lifecycle-actions">
      {canSubmit&&<button type="button" className="outline" disabled={dirty} onClick={()=>open('submit')}>{labels.submit}</button>}
      {canSubmit&&dirty&&<small className="muted">Save changes before submitting.</small>}
      {canReview&&<><button type="button" className="outline" onClick={()=>open('return')}>{labels.return}</button>
        <button type="button" className="primary" onClick={()=>open('publish')}>{labels.publish}</button></>}
    </div>
    {action&&<Modal title={labels[action]} close={()=>setAction(undefined)}>{dismiss=><form onSubmit={event=>{
      event.preventDefault()
      const base={id:draft.id,expectedRevision:draft.revision??0}
      const failure=transitionWeeklySchedule(action==='return'?{...base,kind:action,reason}:
        action==='publish'?{...base,kind:action,acknowledgeVacancies}:{...base,kind:action})
      if(failure)setError(failure)
      else setAction(undefined)
    }}>
      <p><strong>{formatPeriod(draft)}</strong> · {draft.duties.length-issues.vacancies.length} assigned · {issues.vacancies.length} vacant</p>
      {action==='return'?<Field label="Reason for revision (required)"><textarea required value={reason} onChange={event=>setReason(event.target.value)}/></Field>:<>
        <ApprovalBlockers issues={issues} period={draft}/>
        <p>{action==='submit'?'Submitting locks this saved version for Head review.':'Publishing preserves this reviewed version as a read-only schedule.'}</p>
        {action==='publish'&&issues.vacancies.length>0&&<>
          <details className="weekly-issues"><summary>View {issues.vacancies.length} vacant duties</summary>
            <ul className="weekly-history-list">{issues.vacancies.map(duty=><li key={duty.number}>{dutyLabel(duty)}</li>)}</ul>
          </details>
          <label className="weekly-vacancy-ack"><input type="checkbox" checked={acknowledgeVacancies} onChange={event=>setAcknowledge(event.target.checked)}/>
            I acknowledge these vacant duties under the provisional staffing policy.</label>
        </>}
      </>}
      {error&&<p className="error-text" role="alert">{error}</p>}
      <Footer close={dismiss}><button type="submit" className="primary" disabled={action==='return'?!reason.trim():
        issues.blocked||(action==='publish'&&!!issues.vacancies.length&&!acknowledgeVacancies)}>{labels[action]}</button></Footer>
    </form>}</Modal>}
  </>
}

export function WeeklyScheduleReview({draft}:{draft:WeeklyDraft}){
  const {people,weeklyDrafts}=useDemo()
  const [preview,setPreview]=useState<HistoricalPreview>()
  const heading=useRef<HTMLHeadingElement>(null)
  const status=weeklyStatus(draft)
  const latest=draft.history?.at(-1)
  const current=latest&&'snapshot' in latest?latest.snapshot:undefined
  const issues=weeklyApprovalIssues(draft,draft.id,weeklyDrafts,people)
  useEffect(()=>{heading.current?.focus()},[])
  return <section className="weekly-duty">
    <Link className="weekly-back text-button" to={weeklySchedulePath}><ArrowLeft size={16} aria-hidden="true"/>Back to Duty Schedule</Link>
    <div className="page-heading"><div><h1 ref={heading} tabIndex={-1}>Weekly Duty Schedule</h1><p>{formatPeriod(draft)}</p></div><Badge value={status}/></div>
    <Panel title="Schedule summary">
      <div className="weekly-review-body">
        <p>{draft.duties.length-issues.vacancies.length} of {draft.duties.length} duties assigned · {issues.vacancies.length} vacant</p>
        {status==='Pending Approval'&&<ApprovalBlockers issues={issues} period={draft}/>}
        <div className="weekly-lifecycle-actions">
          {current&&<button type="button" className="outline" onClick={()=>setPreview({snapshot:current,status})}>Preview Schedule</button>}
          <WeeklyLifecycleControls draft={draft}/>
        </div>
        <WeeklyHistory draft={draft} onPreview={setPreview}/>
      </div>
    </Panel>
    {preview&&<HistoricalSchedulePreview preview={preview} close={()=>setPreview(undefined)}/>}
  </section>
}

export function WeeklyDutyWorkspace({people,draft}:{people:readonly Person[];draft?:WeeklyDraft}){
  const {weeklyDrafts,saveWeeklyDraft}=useDemo()
  const navigate=useNavigate()
  const saving=useRef(false)
  const workspace=useRef<HTMLElement>(null)
  const dutyList=useRef<HTMLDivElement>(null)
  const heading=useRef<HTMLHeadingElement>(null)
  const personnelSearch=useRef<HTMLInputElement>(null)
  const personnelToggle=useRef<HTMLButtonElement>(null)
  const duties:readonly WeeklyDraftDuty[]=draft?.duties??weeklyDuties
  const [period,setPeriod]=useState(()=>draft?{start:draft.start,end:draft.end}:upcomingDutyPeriod(campusDateTime().date))
  const [assignments,setAssignments]=useState<WeeklySelections&{undo:AssignmentChange[]}>(()=>({
    selections:selectionsFrom(draft?.duties??[]),skipped:{},undo:[],
  }))
  const [showSaveError,setShowSaveError]=useState<false|'period'|'selection'>(false)
  const [showPreview,setShowPreview]=useState(false)
  const [historyPreview,setHistoryPreview]=useState<HistoricalPreview>()
  const [showCopy,setShowCopy]=useState(false)
  const [transfer,setTransfer]=useState<{from:number;to?:number}>()
  const [filter,setFilter]=useState('All duties')
  const [expandedGroups,setExpandedGroups]=useState(()=>new Set(weeklyDutyGroups.map(group=>group.id)))
  const [personFilter,setPersonFilter]=useState('All')
  const [search,setSearch]=useState('')
  const [wide,setWide]=useState(false)
  const [sidebarOpen,setSidebarOpen]=useState(true)
  const [drawerOpen,setDrawerOpen]=useState(false)
  const [personId,setPersonId]=useState('')
  const [target,setTarget]=useState<number>()
  const [announcement,setAnnouncement]=useState('')
  const {selections}=assignments
  const status=draft?weeklyStatus(draft):'Draft'
  const dirty=!!draft&&(period.start!==draft.start||period.end!==draft.end||duties.some(duty=>selections[duty.number]?.id!==duty.personnel?.id))
  const lastReturn=draft?.history?.at(-1)
  const assigned=Object.keys(selections).length
  const unassigned=duties.length-assigned
  const overlaps=overlappingDrafts(weeklyDrafts,period,draft?.id)
  const duplicate=overlaps.find(row=>row.start===period.start&&row.end===period.end)
  const active=people.filter(person=>person.status==='Active')
  const peopleById=new Map(people.map(person=>[person.id,person]))
  const unavailableSelections=duties.filter(duty=>selections[duty.number]&&peopleById.get(selections[duty.number].id)?.status!=='Active')
  const previousDraft=previousWeeklyDraft(weeklyDrafts,period.start,draft?.id)
  const conflicts=useMemo(()=>weeklyAssignmentConflicts(period,duties.map(duty=>({...duty,personnel:selections[duty.number]})),weeklyDrafts,draft?.id),[period,duties,selections,weeklyDrafts,draft?.id])
  const publishedConflicts=conflicts.between.filter(conflict=>weeklyStatus(conflict.draft)==='Published')
  const unpublishedConflicts=conflicts.between.filter(conflict=>weeklyStatus(conflict.draft)!=='Published')
  const destination=transfer?.to===undefined?undefined:selections[transfer.to]
  const transferable=(number:number)=>!!selections[number]&&peopleById.get(selections[number].id)?.status==='Active'
  const transferTargets=transfer?duties.filter(duty=>duty.number!==transfer.from&&
    (!selections[duty.number]||(transferable(duty.number)&&selections[duty.number].id!==selections[transfer.from]?.id))):[]
  const transferSource=transfer&&duties.find(duty=>duty.number===transfer.from)
  const transferPerson=transfer&&selections[transfer.from]
  const transferTarget=transferTargets.find(duty=>duty.number===transfer?.to)
  const issueCount=conflicts.internal.length+conflicts.between.length+overlaps.length+unavailableSelections.length+Object.keys(assignments.skipped).length
  const selectedPerson=active.find(person=>person.id===personId)
  const selectedDuty=duties.find(duty=>duty.number===target)
  const selectedGroup=weeklyDutyGroups.find(group=>group.slots.some(number=>number===target))
  const dutyById=new Map(duties.map(duty=>[duty.number,duty]))
  function matchesFilter(duty:WeeklyDraftDuty,value=filter){
    if(value==='Unassigned duties')return !selections[duty.number]
    return value==='All duties'||value===duty.shift+' shift'
  }
  const displayedGroups=weeklyDutyGroups.flatMap(group=>{
    const rows=group.slots.flatMap(number=>{
      const duty=dutyById.get(number)
      return duty?[duty]:[]
    })
    const visible=rows.filter(duty=>matchesFilter(duty))
    return visible.length?[{...group,rows,visible}]:[]
  })
  const peopleWithDuties=active.map(person=>({
    person,duties:duties.filter(duty=>selections[duty.number]?.id===person.id),
  })).sort((a,b)=>Number(!!a.duties.length)-Number(!!b.duties.length)||a.person.name.localeCompare(b.person.name))
  const visiblePeople=peopleWithDuties.filter(({person,duties})=>
    (personFilter==='All'||(personFilter==='Assigned')===!!duties.length)&&
    search.trim().toLowerCase().split(/\s+/).every(term=>
      `${person.name} ${person.uncId} ${person.designation??''}`.toLowerCase().includes(term)))
  const assignedPeople=peopleWithDuties.filter(({duties})=>!!duties.length).length

  useEffect(()=>{
    heading.current?.focus()
    const section=workspace.current
    if(!section)return
    const resize=new ResizeObserver(([entry])=>{
      const hasRoom=entry.contentRect.width>=880
      setWide(hasRoom)
      if(hasRoom)setDrawerOpen(false)
    })
    resize.observe(section)
    return ()=>resize.disconnect()
  },[])
  function focusDuty(number?:number,mode:'exact'|'next'|'restored'='exact'){
    requestAnimationFrame(()=>{
      const buttons=Array.from(workspace.current?.querySelectorAll<HTMLButtonElement>('.weekly-assign-button')??[])
      const group=weeklyDutyGroups.find(row=>row.slots.some(slot=>slot===number))
      const groupButton=group?document.getElementById('weekly-group-'+group.id):null
      const after=number===undefined?-1:groupSlotOrder.indexOf(number)
      const button=mode==='restored'?workspace.current?.querySelector<HTMLButtonElement>(`.weekly-remove-button[data-duty="${number}"]`):
        mode==='next'?buttons.find(row=>groupSlotOrder.indexOf(Number(row.dataset.duty))>after)??buttons[0]:
        number===undefined?buttons[0]:buttons.find(row=>Number(row.dataset.duty)===number)
      const next=button??groupButton??workspace.current?.querySelector<HTMLSelectElement>('[aria-label="Filter duty assignments"]')
      next?.focus({preventScroll:true})
      if(!next||!dutyList.current?.contains(next))return
      const target=next.getBoundingClientRect()
      if(!draft){
        const toolbar=workspace.current?.querySelector('.weekly-toolbar')?.getBoundingClientRect()
        const footer=workspace.current?.querySelector('.weekly-footer')?.getBoundingClientRect()
        if(target.top<Math.max(0,toolbar?.bottom??0)||target.bottom>Math.min(window.innerHeight,footer?.top??window.innerHeight)){
          next.scrollIntoView({block:'center'})
        }
        return
      }
      const area=dutyList.current.getBoundingClientRect()
      const header=next.closest('.weekly-operational-group')?.querySelector<HTMLElement>('.weekly-group-heading')
      const top=area.top+(header&&!header.contains(next)?header.offsetHeight:0)+8
      if(target.top<top)dutyList.current.scrollTop+=target.top-top
      else if(target.bottom>area.bottom-8)dutyList.current.scrollTop+=target.bottom-area.bottom+8
      const visible=next.getBoundingClientRect()
      const toolbar=workspace.current?.querySelector('.weekly-toolbar')?.getBoundingClientRect()
      const footer=workspace.current?.querySelector('.weekly-footer')?.getBoundingClientRect()
      if(visible.top<Math.max(0,toolbar?.bottom??0)||visible.bottom>Math.min(window.innerHeight,footer?.top??window.innerHeight)){
        next.scrollIntoView({block:'center'})
      }
    })
  }
  function toggleGroup(id:string){
    const expanded=expandedGroups.has(id)
    setExpandedGroups(previous=>{
      const next=new Set(previous)
      if(expanded)next.delete(id)
      else next.add(id)
      return next
    })
    if(expanded&&selectedGroup?.id===id)setTarget(undefined)
  }
  function openPersonnel(){
    if(wide)setSidebarOpen(true)
    else setDrawerOpen(true)
    requestAnimationFrame(()=>personnelSearch.current?.focus())
  }
  function clearChoice(){
    setTarget(undefined)
    setPersonId('')
  }
  function cancelAssignment(){
    clearChoice()
    setDrawerOpen(false)
    if(target!==undefined)focusDuty(target)
    else requestAnimationFrame(()=>{
      const person=workspace.current?.querySelector<HTMLButtonElement>(`.weekly-personnel-list [data-person-id="${CSS.escape(personId)}"]`)
      const origin=person??personnelToggle.current
      origin?.focus()
    })
  }
  function assign(number:number,person:Person){
    const duty=duties.find(row=>row.number===number)
    if(!duty||selections[number]||person.status!=='Active')return
    setAssignments(previous=>{
      if(previous.selections[number])return previous
      const skipped={...previous.skipped}
      delete skipped[number]
      return {skipped,selections:{...previous.selections,[number]:{id:person.id,name:person.name,designation:person.designation}},
        undo:[...previous.undo,{selections:previous.selections,skipped:previous.skipped,number}]}
    })
    clearChoice()
    setDrawerOpen(false)
    setAnnouncement(`${person.name} assigned to duty ${number}, ${duty.name}.`)
    focusDuty(number,'next')
  }
  function chooseDuty(number:number){
    if(selectedPerson){assign(number,selectedPerson);return}
    setTarget(number)
    openPersonnel()
  }
  function choosePerson(person:Person){
    if(target!==undefined){assign(target,person);return}
    setPersonId(personId===person.id?'':person.id)
    setDrawerOpen(false)
    focusDuty()
  }
  function remove(number:number){
    if(!selections[number])return
    setAssignments(previous=>{
      const removed=previous.selections[number]
      if(!removed)return previous
      const selections={...previous.selections}
      delete selections[number]
      return {...previous,selections,undo:[...previous.undo,{selections:previous.selections,skipped:previous.skipped,number}]}
    })
    clearChoice()
    setAnnouncement(`Assignment removed from duty ${number}.`)
    focusDuty(number)
  }
  function undo(){
    const change=assignments.undo.at(-1)
    if(!change)return
    const {number,selections,skipped}=change
    setAssignments(previous=>({selections,skipped,undo:previous.undo.slice(0,-1)}))
    clearChoice()
    setAnnouncement('Assignment change undone.')
    if(number!==undefined)focusDuty(number,selections[number]?'restored':'exact')
  }

  function revealDuty(number:number){
    const group=weeklyDutyGroups.find(row=>row.slots.some(slot=>slot===number))
    if(group)setExpandedGroups(previous=>new Set([...previous,group.id]))
    setFilter('All duties')
    clearChoice()
    focusDuty(number,selections[number]?'restored':'exact')
  }
  function copyPrevious(){
    if(!previousDraft)return
    const copied=copyWeeklySelections(previousDraft,peopleById)
    setAssignments(previous=>({...copied,undo:[...previous.undo,{selections:previous.selections,skipped:previous.skipped}]}))
    clearChoice()
    setAnnouncement(`${Object.keys(copied.selections).length} assignments copied. ${Object.keys(copied.skipped).length} unavailable personnel skipped.`)
  }
  function applyTransfer(){
    if(!transfer||transfer.to===undefined)return
    const {from,to}=transfer
    if(!transferTarget||!transferable(from))return
    setAssignments(previous=>{
      const selections={...previous.selections,[to]:previous.selections[from]}
      if(previous.selections[to])selections[from]=previous.selections[to]
      else delete selections[from]
      const skipped={...previous.skipped}
      delete skipped[to]
      return {selections,skipped,undo:[...previous.undo,{selections:previous.selections,skipped:previous.skipped,number:from}]}
    })
    clearChoice()
    setAnnouncement(destination?'Personnel assignments swapped.':'Personnel assignment moved.')
    focusDuty(from,destination?'restored':'exact')
  }

  function save(){
    if(saving.current)return
    if(!validWeeklyPeriod(period)||duplicate){
      setShowSaveError('period')
      requestAnimationFrame(()=>workspace.current?.querySelector<HTMLElement>('.weekly-save-feedback')?.focus())
      return
    }
    if(!saveWeeklyDraft({...period,id:draft?.id??crypto.randomUUID(),expectedRevision:draft?draft.revision??0:undefined,
      duties:duties.map(duty=>({...duty,personnel:selections[duty.number]}))})){
      setShowSaveError('selection')
      return
    }
    saving.current=true
    navigate(weeklySchedulePath,{replace:true,state:{savedDraft:true}})
  }

  const personnelPanel=<>
    <div className="weekly-personnel-tools">
      {selectedDuty&&selectedGroup&&<div className="weekly-target-note" aria-live="polite">
        <span>Assigning to</span>
        <strong>{selectedGroup.name}</strong>
        <span>{dutyResponsibility(selectedDuty)} · {selectedDuty.shift} Shift</span>
        <span className="weekly-duty-hours">{formatDutyTour(selectedDuty)}{selectedDuty.end<selectedDuty.start?' · Ends next day':''}</span>
      </div>}
      <label className="search-box"><Search size={16} aria-hidden="true"/><input ref={personnelSearch} type="search" value={search}
        aria-label="Search personnel" placeholder="Search name, UNC ID or designation" onChange={event=>setSearch(event.target.value)}/></label>
      <Segments label="Filter personnel" options={['All','Unassigned','Assigned']} value={personFilter} change={setPersonFilter}/>
      <p className="muted">{active.length-assignedPeople} unassigned in this roster</p>
    </div>
    <div className="weekly-personnel-list" role="region" aria-label="Personnel results" tabIndex={0}>
      {visiblePeople.length?<ul>{visiblePeople.map(({person,duties})=><li key={person.id}>
        <button type="button" data-person-id={person.id} aria-pressed={personId===person.id}
          onClick={()=>choosePerson(person)}>
          <strong>{person.name}</strong>
          <small>{person.uncId}{person.designation?` · ${person.designation}`:''}</small>
          {duties.length?duties.map(duty=><span className="weekly-person-duty" key={duty.number}>
            {duty.name} · {formatDutyTour(duty)}{duty.end<duty.start?' · Ends next day':''}
          </span>):<span className="weekly-person-unassigned">Unassigned in this roster</span>}
        </button>
      </li>)}</ul>:<p className="weekly-no-duties muted">No active personnel match.</p>}
    </div>
  </>

  return <section className="weekly-duty" ref={workspace}>
    <Link className="weekly-back text-button" to={weeklySchedulePath}><ArrowLeft size={16} aria-hidden="true"/>Back to Duty Schedule</Link>
    <div className="page-heading">
      <div><h1 ref={heading} tabIndex={-1}>{draft?'Edit':'Create'} Weekly Duty Schedule</h1><p>Prepare personnel assignments for the selected coverage period.</p></div>
      <Badge value={status}/>
    </div>
    {lastReturn?.status==='Returned for Revision'&&<p className="callout amber"><strong>Reason for revision</strong> · {lastReturn.reason}</p>}
    <div className={draft?'panel weekly-workspace':'panel weekly-workspace weekly-workspace-create'}>
      <div className="weekly-coverage">
        <Field label="Period start"><input type="date" value={period.start} onChange={event=>{setShowSaveError(false);setPeriod({...period,start:event.target.value})}}/></Field>
        <Field label="Period end"><input type="date" value={period.end} onChange={event=>{setShowSaveError(false);setPeriod({...period,end:event.target.value})}}/></Field>
      </div>
      <div className="weekly-copy-action">
        <button type="button" className="outline" disabled={!previousDraft} onClick={()=>setShowCopy(true)}>Copy Previous Schedule</button>
        {!previousDraft&&<small>No saved schedule ends before the selected start date.</small>}
        {draft&&<WeeklyLifecycleControls draft={draft} dirty={dirty}/>}
      </div>
      {draft&&<WeeklyHistory draft={draft} onPreview={setHistoryPreview}/>}
      <div className="weekly-toolbar">
        <button type="button" className="outline" disabled={!assignments.undo.length} onClick={undo}><Undo2 size={15} aria-hidden="true"/>Undo</button>
        <button ref={personnelToggle} type="button" className="outline" aria-expanded={wide?sidebarOpen:drawerOpen} aria-haspopup={wide?undefined:'dialog'}
          aria-controls={wide&&sidebarOpen?'weekly-personnel':undefined}
          onClick={()=>{if(wide&&sidebarOpen){setSidebarOpen(false);clearChoice()}else openPersonnel()}}>
          <PanelRight size={15} aria-hidden="true"/>{wide&&sidebarOpen?'Hide Personnel':'Show Personnel'}
        </button>
        <div className="weekly-progress">
          <span><strong>{assigned} of {duties.length}</strong> assigned</span>
          <progress value={assigned} max={duties.length} aria-label="Duty assignment progress"/>
          <span>{unassigned} vacant</span>
        </div>
      </div>
      <span className="sr-only" role="status">{announcement}</span>
      {showSaveError&&<p className="error-text weekly-save-feedback" role="alert" tabIndex={-1}>
        {showSaveError==='selection'?'The draft could not be saved. Check your personnel selections or reopen the latest version.':
          duplicate?<>A draft already covers these dates. <Link to={weeklyDraftPath+duplicate.id}>Open existing draft</Link></>:'Enter valid coverage dates with the end on or after the start.'}
      </p>}
      <details className="weekly-issues">
        <summary>Draft review · {issueCount} {issueCount===1?'issue':'issues'} · {unassigned} vacant</summary>
        <div className="weekly-issue-body">
          {unassigned>0&&<button type="button" className="text-button" onClick={()=>revealDuty(duties.find(duty=>!selections[duty.number])!.number)}>Review first vacant duty</button>}
          {conflicts.internal.length>0&&<section aria-label="Conflicts within this draft"><h3>Conflicts within this draft</h3><ul>
            {conflicts.internal.map(({first,second})=><li key={`${first.number}-${second.number}`}>
              <strong>{first.personnel?.name}</strong>
              <button type="button" className="text-button" onClick={()=>revealDuty(first.number)}>{dutyLabel(first)}</button>
              <button type="button" className="text-button" onClick={()=>revealDuty(second.number)}>{dutyLabel(second)}</button>
            </li>)}
          </ul></section>}
          {([
            ['Conflicts with published schedules',publishedConflicts],['Conflicts with other drafts',unpublishedConflicts],
          ] as const).map(([label,rows])=>rows.length>0&&<section key={label} aria-label={label}><h3>{label}</h3><ul>
            {rows.map(({first,second,draft:other})=><li key={`${other.id}-${first.number}-${second.number}`}>
              <strong>{first.personnel?.name}</strong>
              <button type="button" className="text-button" onClick={()=>revealDuty(first.number)}>{dutyLabel(first)}</button>
              <span>{dutyLabel(second)} · {formatPeriod(other)} · {weeklyStatus(other)}</span>
            </li>)}
          </ul></section>)}
          {overlaps.length>0&&<section aria-label="Coverage period overlaps"><h3>Coverage period overlaps</h3>
            <p className="weekly-save-feedback" role="status">This period overlaps {duplicate?'an existing schedule with the same dates.':'another schedule. You can still save it.'}</p>
            <ul>{overlaps.map(other=><li key={other.id}>{formatPeriod(other)} · {weeklyStatus(other)}</li>)}</ul>
          </section>}
          {unavailableSelections.length>0&&<section aria-label="Unavailable personnel"><h3>Unavailable personnel</h3>
            <p role="status">This draft retains inactive or unavailable personnel assignments. Review them before using the schedule.</p>
            <ul>{unavailableSelections.map(duty=><li key={duty.number}><button type="button" className="text-button" onClick={()=>revealDuty(duty.number)}>{dutyLabel(duty)} · {selections[duty.number].name}</button></li>)}</ul>
          </section>}
          {Object.keys(assignments.skipped).length>0&&<section aria-label="Skipped during copy"><h3>Skipped during copy</h3>
            <ul>{duties.filter(duty=>assignments.skipped[duty.number]).map(duty=><li key={duty.number}>
              <button type="button" className="text-button" onClick={()=>revealDuty(duty.number)}>{dutyLabel(duty)} · {assignments.skipped[duty.number]} unavailable</button>
            </li>)}</ul>
          </section>}
          <p>{duplicate?'Change the coverage dates or open the matching draft.':
            !validWeeklyPeriod(period)?'Enter valid coverage dates before saving.':
            issueCount||unassigned?'Review warnings before using the draft. You can save with warnings.':'No assignment warnings.'}</p>
        </div>
      </details>
      <div className={wide&&sidebarOpen?'weekly-layout with-personnel':'weekly-layout'}>
        <div className="weekly-roster">
          <div className="weekly-assignment-heading">
            <div><h2 id="weekly-duties-heading">Duty Assignments</h2>
              {selectedPerson||selectedDuty?<p className="weekly-choice">
                <span>{selectedPerson?`Assign ${selectedPerson.name} to a vacant duty.`:'Choose personnel for the highlighted slot.'}</span>
                {selectedPerson&&<button type="button" className="text-button weekly-cancel-assignment" onClick={cancelAssignment}>Cancel assignment</button>}
              </p>:<p className="muted">Select a vacant duty or choose personnel first.</p>}
            </div>
            <label className="weekly-duty-filter">
              <span><ListFilter size={14} aria-hidden="true"/>Filter duties</span>
              <Select label="Filter duty assignments" value={filter} options={['All duties','Unassigned duties','Day shift','Night shift']}
                change={value=>{
                  setFilter(value)
                  if(selectedDuty&&!matchesFilter(selectedDuty,value))setTarget(undefined)
                }}/>
            </label>
          </div>
          <div className="weekly-group-actions">
            <button type="button" className="text-button" disabled={expandedGroups.size===weeklyDutyGroups.length}
              onClick={()=>setExpandedGroups(new Set(weeklyDutyGroups.map(group=>group.id)))}>Expand All</button>
            <button type="button" className="text-button" disabled={!expandedGroups.size}
              onClick={()=>{setExpandedGroups(new Set());setTarget(undefined)}}>Collapse All</button>
          </div>
          <div className="weekly-duty-list" ref={dutyList}
            role="region" aria-labelledby="weekly-duties-heading" tabIndex={draft?0:undefined}>
          {!displayedGroups.length&&<p className="weekly-no-duties muted">No duties match this filter.</p>}
          {displayedGroups.map(group=>{
            const expanded=expandedGroups.has(group.id)
            const filled=group.rows.filter(duty=>selections[duty.number]).length
            const vacant=group.rows.length-filled
            const groupButtonId='weekly-group-'+group.id
            const groupPanelId=groupButtonId+'-panel'
            return <section className="weekly-operational-group" key={group.id} data-duty-group={group.id} aria-labelledby={groupButtonId}>
              <h3 className="weekly-group-heading"><button id={groupButtonId} type="button" aria-expanded={expanded}
                aria-controls={groupPanelId} onClick={()=>toggleGroup(group.id)}>
                <ChevronDown size={16} aria-hidden="true"/><span>{group.name}</span>
                <small>{filled}/{group.rows.length} assigned{vacant>0&&` · ${vacant} vacant`}</small>
              </button></h3>
              <div id={groupPanelId} hidden={!expanded}>
              {expanded&&(['Day','Night'] as const).map(shift=>{
                const visible=group.visible.filter(duty=>duty.shift===shift)
                if(!visible.length)return null
                const shiftId=`${groupButtonId}-${shift}`
                const ShiftIcon=shift==='Day'?Sun:Moon
                return <section className="weekly-shift" key={shift} aria-labelledby={shiftId}>
                <h4 id={shiftId}><ShiftIcon size={14} aria-hidden="true"/>{shift} Shift</h4>
                <table className="weekly-duty-table" role="table" aria-labelledby={`${groupButtonId} ${shiftId}`}>
                <thead role="rowgroup"><tr role="row"><th scope="col">Responsibility</th><th scope="col">Tour of Duty</th><th scope="col">Personnel</th></tr></thead>
                <tbody role="rowgroup">{visible.map((duty,index)=>{
                  const previous=visible[index-1]
                  const responsibility=dutyResponsibility(duty)
                  const repeats=!!previous&&dutyResponsibility(previous)===responsibility&&previous.designation===duty.designation&&previous.details===duty.details
                  const slotLabel=`${group.name}, ${shift} Shift, ${responsibility}, ${formatDutyTour(duty)}${duty.end<duty.start?', ends next day':''}`
                  return <tr role="row" key={duty.number} data-duty-number={duty.number} data-repeat={repeats}
                  data-target={target===duty.number} data-available={!!selectedPerson&&!selections[duty.number]}>
                  <th role="rowheader" scope="row" className="weekly-duty-description">
                    <div className="weekly-responsibility-label"><span>{responsibility}</span>
                    {(duty.designation||duty.details)&&<small>{[duty.designation,duty.details].filter(Boolean).join(' · ')}</small>}</div>
                  </th>
                  <td role="cell" className="weekly-duty-hours">{formatDutyTour(duty)}
                    {duty.end<duty.start&&<small className="muted">Ends next day</small>}
                  </td>
                  <td role="cell" className="weekly-duty-personnel">{selections[duty.number]?<div className="weekly-assigned-person">
                    <div><span className="weekly-assigned-name">{selections[duty.number].name}</span>
                      {peopleById.get(selections[duty.number].id)?.status!=='Active'&&<small className="muted block">
                        {peopleById.has(selections[duty.number].id)?'Inactive personnel':'Personnel unavailable'}
                      </small>}</div>
                    <div className="weekly-row-actions">
                      {transferable(duty.number)&&<button type="button" className="text-button" aria-haspopup="dialog" aria-label={`Move or swap: ${slotLabel}`}
                        onClick={()=>setTransfer({from:duty.number})}>Move / Swap</button>}
                      <button type="button" className="weekly-remove-button" data-duty={duty.number} title="Remove assignment"
                        aria-label={`Remove assignment: ${slotLabel}`} onClick={()=>remove(duty.number)}><X size={16} aria-hidden="true"/></button>
                    </div>
                    </div>:target===duty.number?
                    <button type="button" className="outline weekly-cancel-assignment" onClick={cancelAssignment}>Cancel assignment</button>:
                    <button type="button" className="outline weekly-assign-button" data-duty={duty.number}
                      aria-label={`Assign: ${slotLabel}`} onClick={()=>chooseDuty(duty.number)}>
                      <Plus size={14} aria-hidden="true"/>Assign
                    </button>}</td>
                </tr>})}</tbody>
                </table></section>
              })}
              </div>
            </section>
          })}
          </div>
        </div>
        {wide&&sidebarOpen&&<aside id="weekly-personnel" className="weekly-personnel" aria-label="Personnel">
          <h2>Personnel</h2>
          {personnelPanel}
        </aside>}
      </div>
      <div className="weekly-footer">
        <p className="muted">Saved drafts reset on refresh.</p>
        <div className="weekly-footer-actions">
          <button type="button" className="outline" onClick={()=>setShowPreview(true)}><FileText size={15} aria-hidden="true"/>Preview Schedule</button>
          <Link className="outline" to={weeklySchedulePath}>Cancel</Link>
          <button type="button" className="primary weekly-save-button" onClick={save}>Save Draft</button>
        </div>
      </div>
    </div>
    {!wide&&drawerOpen&&<Modal title="Personnel" className="weekly-personnel-dialog" close={cancelAssignment}>
      {dismiss=><div className="weekly-drawer-content" onKeyDown={event=>{
        if(event.key==='Escape'){
          event.preventDefault()
          dismiss()
        }
      }}>{personnelPanel}{selectedDuty&&<footer>
        <button type="button" className="outline weekly-cancel-assignment" onClick={dismiss}>Cancel assignment</button>
      </footer>}</div>}
    </Modal>}
    {showCopy&&previousDraft&&<Modal title="Copy Previous Schedule" close={()=>setShowCopy(false)}>{dismiss=><>
      <p>Copy personnel from {formatPeriod(previousDraft)} · {weeklyStatus(previousDraft)}.</p>
      <p>{assigned>0?'This replaces the current personnel selections. ':'Your roster is empty. '}Coverage dates and duty hours stay as entered. Unavailable personnel will be skipped.</p>
      <Footer close={dismiss}><button type="button" className="primary" onClick={()=>{copyPrevious();dismiss()}}>Copy Assignments</button></Footer>
    </>}</Modal>}
    {transfer&&transferSource&&transferPerson&&<Modal title="Move or Swap Assignment" close={()=>setTransfer(undefined)}>{dismiss=><>
      <p><strong>{transferPerson.name}</strong> · {dutyLabel(transferSource)}</p>
      <Field label="Destination duty">
        <select value={transfer.to??''} onChange={event=>setTransfer({...transfer,to:event.target.value?Number(event.target.value):undefined})}>
          <option value="">Choose a duty</option>
          {transferTargets.map(duty=><option key={duty.number} value={duty.number}>{dutyLabel(duty)} · {selections[duty.number]?.name??'Vacant'}</option>)}
        </select>
      </Field>
      {transferTarget&&<p>{destination
        ?`Swap ${transferPerson.name} with ${destination.name}. ${destination.name} moves to duty ${transfer.from}.`
        :`Move ${transferPerson.name} to duty ${transferTarget.number}. Duty ${transfer.from} becomes vacant.`}</p>}
      <Footer close={dismiss}><button type="button" className="primary" disabled={!transferTarget||!transferable(transfer.from)}
        onClick={()=>{applyTransfer();setTransfer(undefined)}}>{destination?'Swap Assignments':'Move Assignment'}</button></Footer>
    </>}</Modal>}
    {showPreview&&<WeeklySchedulePreview period={period} duties={duties} selections={selections} status={status} close={()=>setShowPreview(false)}/>}
    {historyPreview&&<HistoricalSchedulePreview preview={historyPreview} close={()=>setHistoryPreview(undefined)}/>}
  </section>
}
