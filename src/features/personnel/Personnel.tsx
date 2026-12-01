import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { SortHeading, RecordPagination, RecordEmpty } from '../../shared/ui/RecordTableTools'
import { useRecordPage, compareLogbookRecords } from '../../shared/hooks/useRecordPage'
import { useSummaryHref } from '../../shared/hooks/useSummaryHref'
import { useCampusMinute } from '../../shared/hooks/useCampusDate'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarClock, CircleCheck } from 'lucide-react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import type { FormEvent, ReactNode } from 'react'
import { useDemo } from '../../app/store'
import { editableProfileKeys as editableKeys, personnelPositions as positions } from '../../app/store-commands'
import { dateLabel, personnelDesignations, personnelResponsibilities, TODAY } from '../../data/data'
import type { Person } from '../../data/data'
import { Badge, Field, Footer, Heading, Modal, Panel, SearchBox, Segments, Select, Stats, Tabs } from '../../shared/ui/ui'
import { dailyAssignmentsPath, personnelAssignmentsPath, personnelTabs } from '../../app/navigation'
import './personnel-directory.css'
import { useLogbookFilters } from '../../shared/hooks/useLogbookFilters'
import { DashboardContext } from '../dashboard/DashboardContext'
import { isReportDate } from '../reporting/reporting'
import PersonnelActivityHistory from './PersonnelActivityHistory'
import { newWeeklySchedulePath, weeklyDraftPath, weeklySchedulePath, WeeklyDutyRecords, WeeklyDutyWorkspace, WeeklyScheduleReview } from './WeeklyDutySchedule'
import { weeklyEditable } from './weekly-draft'
import { personnelActivity } from './personnel-activity'
import { dashboardShift } from '../dashboard/dashboard-data'
import { canAccessPath, canDeactivatePersonnel, hasPermission, resolveSession } from '../auth/auth-data'
import PersonnelAssignments from './PersonnelAssignments'
import { ownPublishedDutySchedules, publishedDuties, publishedDutyCounts } from './deployment'
import { coverageInstant, effectiveDutyTour, effectiveDutyWindows } from './reassignment'
import { campusDateTime } from '../visitors/visitor-data'
import { formatDutyTour } from './weekly-duty-template'
type Stage='register'|'profile'|null
function requestedSchedule(params:URLSearchParams){
  const date=params.get('date')||TODAY,start=params.get('start')||dashboardShift.start,end=params.get('end')||dashboardShift.end
  const validTime=(time:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
  const validShift=validTime(start)&&validTime(end)&&start<end
  return {date:isReportDate(date)?date:TODAY,start:validShift?start:dashboardShift.start,end:validShift?end:dashboardShift.end}
}
const profileTabs=['Profile','Assignments','Activity'] as const
const directoryDefaults={search:'',status:'All Status',designation:'All Designations',sort:'Name A-Z',display:'Table',page:'1',pageSize:'10'}
const directorySorts=['Name A-Z','Name Z-A','Position A-Z','Position Z-A','UNC ID Number A-Z','UNC ID Number Z-A']
const directoryColumns:Record<string,[string,string]>={Personnel:['Name A-Z','Name Z-A'],'Position / Designation':['Position A-Z','Position Z-A']}
const designationLabel=(person:Person)=>person.designation||'Not specified'
const responsibilityLabel=(person:Person)=>person.organizationalResponsibility||'None'
const normalizedName=(name:string)=>name.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()

function readProfile(data:FormData){
  const name=String(data.get('name')??'').trim(),contact=String(data.get('contact')??'').trim()
  const position=positions.find(value=>value===data.get('position'))
  const designation=personnelDesignations.find(value=>value===data.get('designation'))
  const organizationalResponsibility=personnelResponsibilities.find(value=>value===data.get('organizationalResponsibility'))
  if(!name||!position||(data.get('designation')&&!designation)||(data.get('organizationalResponsibility')&&!organizationalResponsibility))return null
  return {uncId:String(data.get('uncId')??'').trim(),name,contact,position,designation,organizationalResponsibility}
}

function PersonnelFields({profile,people,photo,uncIdError,clearUncIdError}:{profile?:Person;people:Person[];photo?:ReactNode;uncIdError?:string;clearUncIdError:()=>void}){
  const [name,setName]=useState(profile?.name??'')
  const matches=normalizedName(name)?people.filter(person=>person.id!==profile?.id&&normalizedName(person.name)===normalizedName(name)):[]
  return <>
    <section className="personnel-dialog-section"><h3>{profile?'Personnel Information':'Personal Information'}</h3>
      {photo}
      <Field label="UNC ID Number *">
        <input name="uncId" type="text" required pattern=".*\S.*" placeholder="e.g. 23-44332" defaultValue={profile?.uncId}
          aria-invalid={!!uncIdError} aria-describedby={uncIdError?'personnel-unc-id-error':undefined} onInput={clearUncIdError}/>
        {uncIdError&&<small id="personnel-unc-id-error" role="alert" className="error-text">{uncIdError}</small>}
      </Field>
      <Field label="Full name *"><input name="name" required pattern=".*\S.*" defaultValue={profile?.name} onInput={event=>setName(event.currentTarget.value)} placeholder="Enter full name" aria-describedby={matches.length?'personnel-name-warning':undefined}/></Field>
      {!!matches.length&&<p id="personnel-name-warning" className="callout amber" role="status">Possible duplicate name. Matching personnel: {matches.map(person=>person.uncId).join(', ')}. You can still save.</p>}
      <Field label="Contact number (optional)"><input name="contact" type="tel" autoComplete="tel" defaultValue={profile?.contact}/></Field>
    </section>
    <section className="personnel-dialog-section"><h3>Employment Information</h3>
      <div className="form-grid">
        <Field label="Position *"><select name="position" required defaultValue={profile?.position??positions[0]}>{positions.map(position=><option key={position}>{position}</option>)}</select></Field>
        <Field label="Personnel designation"><select name="designation" defaultValue={profile?.designation??''}><option value="">Not specified</option>{personnelDesignations.map(value=><option key={value}>{value}</option>)}</select></Field>
      </div>
      <Field label="Organizational responsibility"><select name="organizationalResponsibility" defaultValue={profile?.organizationalResponsibility??''}><option value="">None</option>{personnelResponsibilities.map(value=><option key={value}>{value}</option>)}</select></Field>
      {!profile&&<fieldset className="personnel-status-choice"><legend>Personnel status *</legend><div>
        <label><input type="radio" name="status" value="Active" defaultChecked required/> Active</label>
        <label><input type="radio" name="status" value="Inactive" required/> Inactive</label>
      </div></fieldset>}
    </section>
  </>
}
export default function Personnel(){
  const summaryHref=useSummaryHref()
  const db=useDemo(),navigate=useNavigate(),path=useLocation().pathname
  const [params]=useSearchParams()
  const {date,start,end}=requestedSchedule(params)
  const canEditPersonnel=hasPermission(db.currentUser,'personnel.write')
  const canReadPrivate=hasPermission(db.currentUser,'personnel.private.read')
  const canReadDeployment=hasPermission(db.currentUser,'deployment.read')
  const canReadActivity=hasPermission(db.currentUser,'personnel.activity.read')
  const visibleProfileTabs=profileTabs.filter(tab=>tab==='Profile'||(tab==='Assignments'?canReadDeployment:canReadActivity))
  const mode=path.split('/')[2]||'personnel'
  const {filters:directoryFilters,setFilter:directoryFilter}=useLogbookFilters(directoryDefaults,{},{status:['All Status','Active','Inactive'],designation:['All Designations',...personnelDesignations,'Not specified'],sort:directorySorts,display:['Table','Grid'],pageSize:['10','25','50']},{resetPageOnChange:['search','status','designation','sort','pageSize']})
  const view=directoryFilters.display,setView=(value:string)=>directoryFilter('display',value)
  const clearDirectory=()=>{const next=new URLSearchParams(params);for(const key of ['search','status','designation','page'])next.delete(key);navigate({search:next.toString()},{replace:true})}
  const {search,status,designation}=directoryFilters
  const directoryFiltered=!!search||status!=='All Status'||designation!=='All Designations'
  const setSearch=(value:string)=>directoryFilter('search',value),setStatus=(value:string)=>directoryFilter('status',value)
  const [stage,setStage]=useState<Stage>(null),[person,setPerson]=useState<Person>(),[error,setError]=useState(''),[photo,setPhoto]=useState<string>()
  const [uncIdError,setUncIdError]=useState('')
  const clearUncIdError=()=>setUncIdError('')
  const [profileTab,setProfileTab]=useState<(typeof profileTabs)[number]>('Profile')
  const [profileEditing,setProfileEditing]=useState(false)
  const [confirmation,setConfirmation]=useState<'discard'|'deactivate'|'reactivate'|null>(null)
  const [notice,setNotice]=useState('')
  const profileForm=useRef<HTMLFormElement>(null),editProfileButton=useRef<HTMLButtonElement>(null)
  const safeAction=useRef<HTMLButtonElement>(null),draftFocus=useRef<HTMLElement|null>(null)
  const mutationPending=useRef(false)
  const [photoMode,setPhotoMode]=useState<'edit'|'full'|null>(null)
  const [photoLoading,setPhotoLoading]=useState(false),[photoError,setPhotoError]=useState(''),[failedPhoto,setFailedPhoto]=useState('')
  const photoRead=useRef(0)
  const photoHeading=useRef<HTMLHeadingElement>(null),profileHeading=useRef<HTMLHeadingElement>(null)
  const editButton=useRef<HTMLButtonElement>(null),viewPhotoButton=useRef<HTMLButtonElement>(null)
  const previousPhotoMode=useRef(photoMode)
  useLayoutEffect(()=>{if(profileEditing)profileForm.current?.querySelector<HTMLInputElement>('[name=name]')?.focus()},[profileEditing])
  useLayoutEffect(()=>{if(confirmation)safeAction.current?.focus()},[confirmation])
  useEffect(()=>{
    if(stage==='profile'){
      if(photoMode)photoHeading.current?.focus()
      else if(previousPhotoMode.current){
        const trigger=previousPhotoMode.current==='edit'?editButton.current:viewPhotoButton.current
        const target=trigger||profileHeading.current
        target?.focus()
      }
    }
    previousPhotoMode.current=photoMode
  },[stage,photoMode])
  useEffect(()=>()=>{photoRead.current++},[])
  const {date:campusToday,time:campusTime}=useCampusMinute()
  const selectedDate=params.get('assignmentDate')||campusToday
  const profileDate=isReportDate(selectedDate)?selectedDate:campusToday
  const wantedTime=params.get('assignmentTime')||''
  const profileAt=coverageInstant(profileDate,wantedTime,params.get('assignmentAt'))
  const profileTime=Number.isFinite(profileAt)?wantedTime:''
  const originalProfile=params.get('assignmentSource')==='scheduled'
  const current=canReadDeployment?db.getEffectiveDuties(campusToday,campusToday):[]
  const coverage=publishedDutyCounts(current,db.people)
  const personnelSchedules=canReadDeployment&&person?ownPublishedDutySchedules(db.publishedSchedules,person.id):[]
  const profileOptions={personId:person?.id,at:profileTime?profileAt:undefined}
  const profileAssignments=stage==='profile'&&profileTab==='Assignments'&&canReadDeployment&&person?
    originalProfile?effectiveDutyWindows(personnelSchedules,[],profileDate,profileDate,profileOptions):
      db.getEffectiveDuties(profileDate,profileDate,profileOptions):[]
  const effectiveDutyLabel=(id:string)=>[...new Set(current.filter(row=>row.personnel?.id===id).map(row=>row.duty.name))].join(', ')||'Not scheduled'
  const otherAssignments=canReadDeployment&&stage==='profile'&&profileTab==='Assignments'
    ?db.assignments.filter(assignment=>assignment.personId===person?.id)
      .sort((a,b)=>(b.date+b.start).localeCompare(a.date+a.start))
    :[]
  const profileActivity=canReadActivity&&stage==='profile'&&profileTab==='Activity'&&person
    ?personnelActivity(person.id,db.visits,db.incidents)
    :[]
  const route=path.replace(/\/$/,'')
  const weeklyRecords=route===weeklySchedulePath
  const weeklyWorkspace=route===newWeeklySchedulePath
  const draftRoute=route.startsWith(weeklyDraftPath)
  const weeklyDraft=draftRoute?db.weeklyDrafts.find(row=>weeklyDraftPath+row.id===route):undefined
  const rows=db.people.filter(p=>(status==='All Status'||p.status===status)&&(designation==='All Designations'||designationLabel(p)===designation)&&`${p.uncId} ${p.name} ${p.position} ${designationLabel(p)} ${responsibilityLabel(p)}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>compareLogbookRecords(a,b,directoryFilters.sort,r=>directoryFilters.sort.startsWith('Position')?r.position:directoryFilters.sort.startsWith('UNC ID Number')?r.uncId:r.name))
  const directoryPage=useRecordPage(rows,directoryFilters.page,directoryFilters.pageSize,directoryFilter,mode==='personnel')
  const close=()=>{
    setStage(null);setError('');clearUncIdError();resetPhoto();setFailedPhoto('');setPhotoMode(null);setProfileTab('Profile');setProfileEditing(false);setConfirmation(null)
    if(mode==='personnel'&&params.has('profile')){
      const next=new URLSearchParams(params)
      for(const key of ['profile','assignmentDate','assignmentTime','assignmentAt','assignmentSource'])next.delete(key)
      navigate({search:next.toString()},{replace:true})
    }
  }
  const openProfile=(person:Person)=>{setNotice('');setPerson(person);setStage('profile')}
  const profileRequest=mode==='personnel'?params.get('profile'):null
  const [handledProfile,setHandledProfile]=useState<string|null>(null)
  if(profileRequest!==handledProfile){
    setHandledProfile(profileRequest)
    const requested=db.people.find(item=>item.id===profileRequest)
    if(requested)openProfile(requested)
    else if(profileRequest!==null||handledProfile){
      setStage(null)
      setPerson(undefined)
      setConfirmation(null)
      setProfileEditing(false)
      setPhotoMode(null)
    }
  }
  const linkedAccount=db.accounts.find(account=>!!person&&account.personId===person.id)
  const linkedAccess=linkedAccount&&resolveSession(db.accounts,linkedAccount.id,db.people)
  const canDeactivate=!!person&&canDeactivatePersonnel(db.accounts,person.id)
  const retainedUpcoming=confirmation==='deactivate'?publishedDuties(personnelSchedules,campusToday,'9999-12-31','',46)
    .filter(row=>row.endDate+'T'+row.duty.end>campusToday+'T'+campusTime):[]
  function resetPhoto(value?:string){
    photoRead.current++
    setPhoto(value)
    setPhotoLoading(false)
    setPhotoError('')
  }
  function selectPersonnelPhoto(file:File){
    const request=++photoRead.current
    setPhotoLoading(false)
    setPhotoError('')
    if(!file.type.startsWith('image/')||file.size>5_000_000){
      setPhotoError('Choose an image no larger than 5 MB.')
      return
    }
    setPhotoLoading(true)
    const fail=()=>{
      if(request!==photoRead.current||!db.isCurrentSession())return
      setPhotoError('This image could not be opened. Choose another photo.')
      setPhotoLoading(false)
    }
    const reader=new FileReader()
    reader.onerror=fail
    reader.onload=()=>{
      if(request!==photoRead.current||!db.isCurrentSession())return
      const source=String(reader.result),image=new Image()
      image.src=source
      image.decode().then(()=>{
        if(request!==photoRead.current||!db.isCurrentSession())return
        setPhoto(source)
        setPhotoLoading(false)
      },fail)
    }
    reader.readAsDataURL(file)
  }
  function validateUncId(uncId:string,form:HTMLFormElement,personId?:string){
    const message=!uncId?'Enter a UNC ID Number.':
      db.people.some(record=>record.id!==personId&&record.uncId===uncId)?'This UNC ID Number is already in use.':''
    setUncIdError(message)
    if(message)form.querySelector<HTMLInputElement>('[name=uncId]')?.focus()
    return !message
  }
  function register(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(photoLoading||mutationPending.current||!canEditPersonnel)return
    const data=new FormData(e.currentTarget),profile=readProfile(data),status=data.get('status')
    if(!profile||(status!=='Active'&&status!=='Inactive')){setError('Enter a full name and select valid employment information.');return}
    if(!validateUncId(profile.uncId,e.currentTarget))return
    if(!db.changePersonnel({kind:'register',profile,status,photo}))return
    mutationPending.current=true
    setNotice(`Personnel registered · ${profile.uncId}`)
    close()
  }
  function finishProfileEdit(){
    setProfileEditing(false)
    setError('')
    clearUncIdError()
    requestAnimationFrame(()=>editProfileButton.current?.focus())
  }
  function requestProfileDismiss(){
    if(confirmation||!person||!profileForm.current)return
    const data=new FormData(profileForm.current)
    if(!editableKeys.some(key=>String(data.get(key)??'').trim()!==(person[key]??''))){finishProfileEdit();return}
    const active=document.activeElement
    draftFocus.current=active instanceof HTMLElement&&profileForm.current.closest('dialog')?.contains(active)?active:profileForm.current.querySelector<HTMLInputElement>('[name=name]')
    setConfirmation('discard')
  }
  function keepProfile(){
    setConfirmation(null)
    if(confirmation==='discard')requestAnimationFrame(()=>draftFocus.current?.focus({preventScroll:true}))
  }
  function saveProfile(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!person||confirmation||mutationPending.current||!canEditPersonnel)return
    const profile=readProfile(new FormData(event.currentTarget))
    if(!profile){setError('Enter a full name and select valid employment information.');return}
    if(!validateUncId(profile.uncId,event.currentTarget,person.id))return
    const changed=editableKeys.filter(key=>profile[key]!==person[key])
    if(changed.length){
      const saved=db.changePersonnel({kind:'edit',id:person.id,profile})
      if(!saved)return
      mutationPending.current=true
      setPerson(saved)
      setNotice(`Personnel profile updated · ${profile.uncId}`)
    }
    finishProfileEdit()
  }
  function confirmStatus(){
    if(!person||(confirmation!=='deactivate'&&confirmation!=='reactivate')||mutationPending.current||!canEditPersonnel)return
    const status=confirmation==='deactivate'?'Inactive':'Active'
    if(person.status===status||(status==='Inactive'&&!canDeactivate))return
    const saved=db.changePersonnel({kind:'status',id:person.id,status})
    if(!saved)return
    mutationPending.current=true
    setPerson(saved)
    const eventName=status==='Inactive'?'Personnel deactivated':'Personnel reactivated'
    setNotice(`${eventName} · ${person.uncId}`)
    setConfirmation(null)
    requestAnimationFrame(()=>profileHeading.current?.focus())
  }
  const photoControls=<PhotoAttachment compact label="Personnel Photo" loading={photoLoading} error={photoError} isCurrentSession={db.isCurrentSession} onSelect={selectPersonnelPhoto} photo={photo===failedPhoto?undefined:photo} onRemove={()=>resetPhoto()} onPreviewError={()=>setFailedPhoto(photo??'')} previewClass="personnel-photo-preview"/>
  const hasPortrait=!!person?.photo&&person.photo!==failedPhoto
  if(route===dailyAssignmentsPath||(canReadDeployment&&weeklyRecords&&['date','start','end'].some(key=>params.has(key)))){
    const next=new URLSearchParams(params)
    next.set('source','legacy')
    next.set('date',date)
    next.set('start',start)
    next.set('end',end)
    return <Navigate replace to={{pathname:personnelAssignmentsPath,search:next.toString()}}/>
  }
  if(route==='/personnel/campus-posts')return <Navigate replace to={{pathname:personnelAssignmentsPath,search:params.toString()}}/>
  if(route===personnelAssignmentsPath)return <><DashboardContext/><Tabs rows={personnelTabs.filter(tab=>canAccessPath(db.currentUser,tab.to))} className="personnel-tabs"/><PersonnelAssignments/></>
  if(draftRoute&&!weeklyDraft)return <Navigate to={weeklySchedulePath} replace state={{missingDraft:true}}/>
  if(weeklyRecords||weeklyWorkspace||weeklyDraft)return <>
    <Tabs rows={personnelTabs.filter(tab=>canAccessPath(db.currentUser,tab.to))} className="personnel-tabs"/>
    {weeklyDraft&&!weeklyEditable(weeklyDraft)?<WeeklyScheduleReview key={weeklyDraft.id+':'+weeklyDraft.revision} draft={weeklyDraft}/>:
      weeklyWorkspace||weeklyDraft?<WeeklyDutyWorkspace key={weeklyDraft?weeklyDraft.id+':'+weeklyDraft.revision:'new'} people={db.people} draft={weeklyDraft}/>:<WeeklyDutyRecords/>}
  </>
  if(route!=='/personnel'&&route!=='/personnel/activity-history')return <Navigate to="/dashboard" replace/>
  return <><DashboardContext/><Heading title="Security Personnel" subtitle={canEditPersonnel?'Manage personnel, scheduled shifts, campus posts and assignment history.':'View the personnel directory and work profiles.'} action={canEditPersonnel&&<button className="primary" onClick={()=>{mutationPending.current=false;setNotice('');setStage('register')}}>＋ Add Personnel</button>}/>
  {notice&&stage!=='profile'&&<p className="callout green" role="status">{notice}</p>}
  <Stats title="Personnel overview" metadata={canReadDeployment&&<>{dateLabel(campusToday)} &middot; Asia/Manila</>} context={canReadDeployment?'Published duty windows describe planned coverage. Attendance is unverified.':undefined} rows={[
...(canReadDeployment?[{label:'Scheduled Today',value:coverage.staff,note:'Eligible personnel across today’s published duty windows',action:'View duty roster',href:summaryHref(personnelAssignmentsPath,{date:campusToday})}]:[]),
{label:'Active Personnel',value:db.people.filter(p=>p.status==='Active').length,note:'Active profiles across the directory',action:'View active personnel',href:summaryHref('/personnel',{status:'Active'})},
...(canReadDeployment?[{label:'Published Duties Today',value:current.length,note:`${coverage.vacant} vacant · ${coverage.unavailable} unavailable`,action:'View personnel assignments',href:summaryHref(personnelAssignmentsPath,{date:campusToday})}]:[])]}/><Tabs rows={personnelTabs.filter(tab=>canAccessPath(db.currentUser,tab.to))} className="personnel-tabs"/>
  {mode==='personnel'&&<Panel title="Personnel Directory" className="personnel-directory" action={<small className="muted" aria-live="polite">{rows.length} of {db.people.length} personnel</small>}>
    <div className="filter-row directory-filters">
      <SearchBox value={search} change={setSearch} placeholder="Search UNC ID, name or position..."/>
      <Select label="Personnel status" value={status} change={setStatus} options={['All Status','Active','Inactive']}/>
      <Select label="Personnel designation" value={designation} change={value=>directoryFilter('designation',value)} options={['All Designations',...personnelDesignations,'Not specified']}/>
      <Select label="Sort personnel" value={directoryFilters.sort} change={value=>directoryFilter('sort',value)} options={directorySorts}/><Segments responsiveTableLabel label="Display mode" options={['Table','Grid']} value={view} change={v=>setView(v as 'Table'|'Grid')}/>
      {directoryFiltered&&<button className="text-button directory-reset" onClick={clearDirectory}>Clear filters</button>}
    </div>
    {view==='Table'?<ResponsiveRecords label="Personnel directory" records={directoryPage.rows.map(p=>({id:p.id,title:p.name,badges:<Badge value={p.status}/>,metadata:[{label:'Position',value:p.position+' · '+designationLabel(p)},...(p.organizationalResponsibility?[{label:'Responsibility',value:p.organizationalResponsibility}]:[]),{label:'UNC ID Number',value:p.uncId},...(canReadDeployment?[{label:'Effective duties today',value:effectiveDutyLabel(p.id)}]:[])],actions:<button className="outline" onClick={()=>openProfile(p)} aria-label={`View profile for ${p.name}`}>View profile</button>}))} empty={<RecordEmpty total={db.people.length} active={directoryFiltered} noun="personnel" clear={clearDirectory}/>}><div className="table-scroll" tabIndex={0} role="region" aria-label="Personnel directory table"><table className="directory-table"><colgroup>{(canReadDeployment?[25,20,17,15,10,13]:[32,23,20,10,15]).map((width,index)=><col key={index} style={{width:width+'%'}}/>)}</colgroup><thead><tr>{['Personnel','Position / Designation','Organizational responsibility',...(canReadDeployment?['Effective duties today']:[]),'Status','Actions'].map(h=><SortHeading key={h} label={h} pair={directoryColumns[h]} value={directoryFilters.sort} change={value=>directoryFilter('sort',value)}/>)}</tr></thead><tbody>{rows.length?directoryPage.rows.map(p=><tr key={p.id} data-record-id={p.id}>
      <td><div className="directory-person"><span className="directory-avatar" aria-hidden="true">{p.photo?<img src={p.photo} alt=""/>:p.name.split(' ').filter(Boolean).map(n=>n[0]).filter((_,i,a)=>i===0||i===a.length-1).join('')}</span><div><button className="text-button directory-name" onClick={()=>openProfile(p)}>{p.name}</button><small className="directory-id">{p.uncId}</small></div></div></td>
      <td>{p.position}<small className="muted block">{designationLabel(p)}</small></td><td>{responsibilityLabel(p)}</td>{canReadDeployment&&<td>{effectiveDutyLabel(p.id)}</td>}<td><Badge value={p.status}/></td><td><button className="text-button directory-view" aria-label={`View profile for ${p.name}`} onClick={()=>openProfile(p)}>View profile <span aria-hidden="true">→</span></button></td>
    </tr>):<tr><td colSpan={canReadDeployment?6:5} className="empty"><RecordEmpty total={db.people.length} active={directoryFiltered} noun="personnel" clear={clearDirectory}/></td></tr>}</tbody></table></div></ResponsiveRecords>:<div className="item-grid">{directoryPage.rows.map(p=><article className="item-card personnel-card" key={p.id}><div className="item-photo">{p.photo?<img src={p.photo} alt={`${p.name} personnel photo`}/>:<span aria-label="No photo">No photo</span>}</div><div className="item-info"><div className="module-heading"><h3>{p.name}</h3><Badge value={p.status}/></div><p>{p.position} · {designationLabel(p)}</p>{p.organizationalResponsibility&&<p>{p.organizationalResponsibility}</p>}<small className="muted block">{p.uncId}</small><button className="outline" onClick={()=>openProfile(p)}>View Profile</button></div></article>)}{!rows.length&&<div className="directory-empty empty"><RecordEmpty total={db.people.length} active={directoryFiltered} noun="personnel" clear={clearDirectory}/></div>}</div>}
  <RecordPagination {...directoryPage} total={rows.length} change={directoryFilter}/></Panel>}
  {mode==='activity-history'&&<PersonnelActivityHistory/>}
  {stage&&<Modal key={stage} title={stage==='register'?'Register Personnel':profileEditing?'Edit Personnel Profile':'Personnel Profile'} close={close} onDismissRequest={profileEditing?requestProfileDismiss:undefined} subtitle={stage==='register'?'Add a new member to the security personnel directory.':undefined}>{dismiss=><>
  {stage==='register'&&canEditPersonnel&&<form className="personnel-register personnel-register-new" onSubmit={register}>
    <PersonnelFields people={db.people} photo={photoControls} uncIdError={uncIdError} clearUncIdError={clearUncIdError}/>
    {error&&<p role="alert" className="error-text">{error}</p>}
    <footer className="personnel-register-actions">
      <button type="button" className="outline" onClick={dismiss}>Cancel</button>
      <button type="submit" className="primary" disabled={photoLoading}>Save Personnel</button>
    </footer>
  </form>}
  {stage==='profile'&&person&&(canEditPersonnel&&profileEditing?<form ref={profileForm} className="personnel-register" onSubmit={saveProfile}>
    <PersonnelFields profile={person} people={db.people} uncIdError={uncIdError} clearUncIdError={clearUncIdError}/>
    {error&&<p role="alert" className="error-text">{error}</p>}
    <Footer close={dismiss}><button type="submit" className="primary">Save Changes</button></Footer>
  </form>:canEditPersonnel&&photoMode==='edit'?<form onSubmit={event=>{
    event.preventDefault()
    if(photoLoading)return
    const saved=db.changePersonnel({kind:'photo',id:person.id,photo})
    if(!saved)return
    setPerson(saved);setFailedPhoto('');resetPhoto();setPhotoMode(null)
  }}>
    <h3 ref={photoHeading} tabIndex={-1}>Update personnel photo</h3>
    {photoControls}
    <Footer close={()=>{resetPhoto();setPhotoMode(null)}}><button type="submit" className="primary" disabled={photoLoading}>Save Photo</button></Footer>
  </form>:photoMode==='full'?<>
    <h3 ref={photoHeading} tabIndex={-1}>{person.name}</h3>
    <div className="personnel-full-photo">{hasPortrait?<img src={person.photo} alt={person.name} onError={()=>setFailedPhoto(person.photo||'')}/>:<p className="muted">Photo unavailable</p>}</div>
    <footer><button type="button" className="outline" onClick={()=>setPhotoMode(null)}>Back to profile</button><button type="button" className="outline" onClick={dismiss}>Close</button></footer>
  </>:<div className="personnel-profile">
    <div className="personnel-profile-identity">
      <span className="directory-avatar" aria-hidden="true">{hasPortrait?<img src={person.photo} alt="" onError={()=>setFailedPhoto(person.photo||'')}/>:person.name.trim().split(/\s+/).map(part=>part[0]).filter((_,index,parts)=>index===0||index===parts.length-1).join('')}</span>
      <div><h3 ref={profileHeading} tabIndex={-1}>{person.name}</h3><p className="muted">{person.uncId} &middot; {person.position}</p></div>
      <Badge value={person.status}/>
    </div>
    <div className="personnel-profile-tabs" role="tablist" aria-label="Personnel profile sections" onKeyDown={event=>{
      const index=visibleProfileTabs.indexOf(profileTab)
      const next=event.key==='Home'?0:event.key==='End'?visibleProfileTabs.length-1:event.key==='ArrowRight'?(index+1)%visibleProfileTabs.length:event.key==='ArrowLeft'?(index+visibleProfileTabs.length-1)%visibleProfileTabs.length:-1
      if(next<0)return
      event.preventDefault()
      setProfileTab(visibleProfileTabs[next])
      event.currentTarget.querySelectorAll('button')[next]?.focus()
    }}>
      {visibleProfileTabs.map(tab=><button key={tab} type="button" id={'personnel-tab-'+tab} role="tab" aria-selected={profileTab===tab} aria-controls={'personnel-panel-'+tab} tabIndex={profileTab===tab?0:-1} onClick={()=>setProfileTab(tab)}>{tab}</button>)}
    </div>
    <section className="personnel-profile-panel" id="personnel-panel-Profile" role="tabpanel" aria-labelledby="personnel-tab-Profile" hidden={profileTab!=='Profile'}>
      {notice&&<p className="callout green" role="status">{notice}</p>}
      <div className="personnel-profile-tools"><h3>Personnel information</h3>{canEditPersonnel&&<button ref={editProfileButton} type="button" className="outline" onClick={()=>{mutationPending.current=false;setNotice('');setProfileEditing(true)}}>Edit Profile</button>}</div>
      <dl className="details-grid personnel-profile-facts">
        <div><dt>UNC ID Number</dt><dd>{person.uncId}</dd></div>
        <div><dt>Full name</dt><dd>{person.name}</dd></div>
        <div><dt>Position</dt><dd>{person.position}</dd></div>
        <div><dt>Designation</dt><dd>{designationLabel(person)}</dd></div>
        <div><dt>Organizational responsibility</dt><dd>{responsibilityLabel(person)}</dd></div>
        {canReadPrivate&&<div className="personnel-profile-contact"><dt>Contact Number</dt><dd>{person.contact||'Not provided'}</dd></div>}
        <div><dt>Personnel status</dt><dd>{person.status}</dd></div>
        {canReadPrivate&&<><div><dt>Linked account</dt><dd>{linkedAccount?`${linkedAccount.role} · ${linkedAccount.enabled?'Enabled':'Disabled'}`:'No linked account'}</dd></div>
        {linkedAccount&&<div><dt>Effective account access</dt><dd>{linkedAccess?'Eligible to sign in':person.status==='Inactive'?'Unavailable · inactive personnel':linkedAccount.enabled?'Unavailable · account eligibility requirements not met':'Unavailable · account disabled'}</dd></div>}</>}
      </dl>
      <div className="personnel-photo-actions">
        {hasPortrait&&<button type="button" className="outline" ref={viewPhotoButton} onClick={()=>setPhotoMode('full')}>View full photo</button>}
        {canEditPersonnel&&<><button type="button" className="outline" ref={editButton} onClick={()=>{resetPhoto(person.photo);setPhotoMode('edit')}}>{person.photo?'Update Photo':'Add Photo'}</button>
        {!canDeactivate&&<p className="muted">The bootstrap Security Head profile stays active.</p>}
        <button type="button" disabled={person.status==='Active'&&!canDeactivate} className={person.status==='Active'?'danger':'outline'} onClick={()=>{mutationPending.current=false;setConfirmation(person.status==='Active'?'deactivate':'reactivate')}}>{person.status==='Active'?'Deactivate Personnel':'Reactivate Personnel'}</button></>}
      </div>
    </section>
    {canReadDeployment&&<section className="personnel-profile-panel" id="personnel-panel-Assignments" role="tabpanel" aria-labelledby="personnel-tab-Assignments" hidden={profileTab!=='Assignments'} tabIndex={0}>
      <h3>{originalProfile?'Original Published assignments':'Effective assignments'}</h3>
      <p className="personnel-assignment-line"><CalendarClock size={16} aria-hidden="true"/><span>{dateLabel(profileDate)}{profileTime&&` · ${profileTime}`} · Asia/Manila</span></p>
      {profileAssignments.length?<ul className="personnel-profile-assignments">{profileAssignments.map(row=><li key={row.id}>
        <strong>{row.duty.name}</strong><span>{dateLabel(campusDateTime(new Date(row.startAt)).date)} · {effectiveDutyTour(row)}
          {campusDateTime(new Date(row.startAt)).date!==campusDateTime(new Date(row.endAt)).date?' · Ends next day':''}</span>
        {row.reassignment&&<Badge value="Temporary reassignment"/>}
      </li>)}</ul>:<p>No published assignments for this period.</p>}
      {profileAssignments.length>0&&profileDate>=campusToday&&person.status!=='Active'&&<p className="callout amber">Personnel unavailable for effective coverage.</p>}
      <p className="muted">Attendance is unverified.</p>
      {otherAssignments.length>0&&<details><summary>Legacy assignment history</summary><ul className="personnel-profile-assignments">{otherAssignments.map(assignment=><li key={assignment.id}><strong>{assignment.location}</strong><span>{dateLabel(assignment.date)} · {assignment.start} to {assignment.end}</span></li>)}</ul></details>}
    </section>}
    {canReadActivity&&<section className="personnel-profile-panel" id="personnel-panel-Activity" role="tabpanel" aria-labelledby="personnel-tab-Activity" hidden={profileTab!=='Activity'} tabIndex={0}>
      <p className="muted">Visitor transactions and incident assignments linked to this person.</p>
      {profileActivity.length?<ol className="personnel-profile-timeline">{profileActivity.map(entry=><li key={entry.kind+entry.id}>
        <CircleCheck size={17} aria-hidden="true"/><div><strong>{entry.kind}</strong><p>{dateLabel(entry.date)} &middot; {entry.time} &middot; {entry.location}</p><small>{entry.id}</small></div>
      </li>)}</ol>:<p className="personnel-profile-empty">No linked activity recorded for this person.</p>}
    </section>}
    <footer><button type="button" className="outline" onClick={dismiss}>Close</button>{canReadDeployment&&profileTab==='Assignments'&&<button type="button" className="primary" onClick={()=>{
      const next=new URLSearchParams({person:person.id})
      for(const [source,target] of [['assignmentDate','date'],['assignmentTime','time'],['assignmentAt','at'],['assignmentSource','source']]){const value=params.get(source);if(value)next.set(target,value)}
      close();navigate({pathname:personnelAssignmentsPath,search:next.toString()})
    }}>View Assignments</button>}</footer>
  </div>)}
  </>}</Modal>}
  {canEditPersonnel&&confirmation&&person&&<Modal title={confirmation==='discard'?'Discard profile changes?':confirmation==='deactivate'?'Deactivate Personnel':'Reactivate Personnel'} close={keepProfile}>{dismiss=><>
    {confirmation==='discard'?<p>Your unsaved profile changes will be lost.</p>:<>
      <p><strong>{person.name} · {person.uncId}</strong></p>
      {confirmation==='deactivate'?<>
        <p>This person will be unavailable for new assignments. Existing schedules and operational records will be retained.</p>
        {linkedAccount&&<p>The linked account will lose access while the profile is inactive. Its enabled setting will stay as recorded.</p>}
        <h3>Current and upcoming assignments</h3>
        {retainedUpcoming.length?<><ul className="personnel-profile-assignments">{retainedUpcoming.slice(0,20).map(row=><li key={row.id}><strong>{row.duty.name}</strong><span>{dateLabel(row.date)} · {formatDutyTour(row.duty)}{row.date!==row.endDate?' · Ends next day':''}</span></li>)}</ul>
          {retainedUpcoming.length>20&&<p>More upcoming published duties are recorded.</p>}</>:<p>No current or upcoming published assignments.</p>}
      </>:<p>This restores eligibility for new assignments. Any disabled Guard account stays disabled, and affected rosters need to be checked again.</p>}
    </>}
    <footer>
      <button ref={safeAction} className="outline" type="button" onClick={dismiss}>{confirmation==='discard'?'Keep editing':'Cancel'}</button>
      {confirmation==='discard'?<button className="danger" type="button" onClick={()=>{setConfirmation(null);finishProfileEdit()}}>Discard changes</button>:
        <button className={confirmation==='deactivate'?'danger':'primary'} type="button" onClick={confirmStatus}>{confirmation==='deactivate'?'Confirm Deactivation':'Confirm Reactivation'}</button>}
    </footer>
  </>}</Modal>}
  </>
}



