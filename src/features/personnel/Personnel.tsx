import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { SortHeading, RecordPagination, RecordEmpty } from '../../shared/ui/RecordTableTools'
import { useRecordPage, compareLogbookRecords } from '../../shared/hooks/useRecordPage'
import { useCampusMinute } from '../../shared/hooks/useCampusDate'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarClock, CircleCheck } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import type { FormEvent, ReactNode } from 'react'
import { useDemo } from '../../app/store'
import { editableProfileKeys as editableKeys } from '../../app/store-commands'
import { dateLabel, personnelDesignations, personnelResponsibilities } from '../../data/data'
import type { Person } from '../../data/data'
import { Badge, Field, Footer, Heading, Modal, Panel, SearchBox, Select, Tabs } from '../../shared/ui/ui'
import { personnelTabs } from '../../app/navigation'
import './personnel-directory.css'
import { useLogbookFilters } from '../../shared/hooks/useLogbookFilters'
import { DashboardContext } from '../dashboard/DashboardContext'
import { isReportDate } from '../reporting/reporting'
import PersonnelActivityHistory from './PersonnelActivityHistory'
import { newWeeklySchedulePath, weeklyDraftPath, weeklySchedulePath, WeeklyDutyRecords, WeeklyDutyWorkspace, WeeklyScheduleReview } from './WeeklyDutySchedule'
import { weeklyEditable } from './weekly-draft'
import { canAccessPath, canDeactivatePersonnel, hasPermission, resolveSession } from '../auth/auth-data'
import { ownFinalizedDutySchedules, finalizedDuties } from './deployment'
import { coverageInstant, effectiveDutyTour, effectiveDutyWindows } from './reassignment'
import { campusDateTime } from '../visitors/visitor-data'
import { formatDutyTour } from './weekly-duty-template'
type Stage='register'|'profile'|null
const profileTabs=['Profile','Duty Schedule','Activity'] as const
const directoryDefaults={search:'',status:'All Status',designation:'All Designations',sort:'Name A-Z',page:'1',pageSize:'10'}
const directorySorts=['Name A-Z','Name Z-A','UNC ID Number A-Z','UNC ID Number Z-A']
const directoryColumns:Record<string,[string,string]>={Personnel:['Name A-Z','Name Z-A']}
const designationLabel=(person:Person)=>person.designation||'\u2014'
const responsibilityLabel=(person:Person)=>person.organizationalResponsibility||'\u2014'
const directoryAvatar=(person:Person)=><span className="directory-avatar directory-entry-avatar" aria-hidden="true">
  {person.name.trim().split(/\s+/).map(part=>part[0]).filter((_,index,parts)=>index===0||index===parts.length-1).join('')}
  {person.photo&&<img key={person.photo} src={person.photo} alt="" onError={event=>{event.currentTarget.hidden=true}}/>}
</span>
const normalizedName=(name:string)=>name.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()

function readProfile(data:FormData,existing?:Person){
  const name=String(data.get('name')??'').trim(),contact=String(data.get('contact')??'').trim()
  const rawDesignation=String(data.get('designation')??'')
  const rawResponsibility=String(data.get('organizationalResponsibility')??'')
  const designation=personnelDesignations.find(value=>value===rawDesignation)
    ??(rawDesignation&&existing?.designation===rawDesignation?existing.designation:undefined)
  const organizationalResponsibility=personnelResponsibilities.find(value=>value===rawResponsibility)
    ??(rawResponsibility&&existing?.organizationalResponsibility===rawResponsibility?existing.organizationalResponsibility:undefined)
  if(!name||(rawDesignation&&!designation)||(rawResponsibility&&!organizationalResponsibility))return null
  return {uncId:String(data.get('uncId')??'').trim(),name,contact,designation,organizationalResponsibility}
}

function PersonnelFields({profile,people,photo,uncIdError,clearUncIdError}:{profile?:Person;people:Person[];photo?:ReactNode;uncIdError?:string;clearUncIdError:()=>void}){
  const [name,setName]=useState(profile?.name??'')
  const matches=normalizedName(name)?people.filter(person=>person.id!==profile?.id&&normalizedName(person.name)===normalizedName(name)):[]
  return <>
    <section className="personnel-dialog-section"><h3>Personal Information</h3>
      {photo}
      <Field label="UNC ID Number *">
        <input name="uncId" type="text" required pattern=".*\S.*" placeholder="e.g. 23-44332" defaultValue={profile?.uncId}
          aria-invalid={!!uncIdError} aria-describedby={uncIdError?'personnel-unc-id-error':undefined} onInput={clearUncIdError}/>
        {uncIdError&&<small id="personnel-unc-id-error" role="alert" className="error-text">{uncIdError}</small>}
      </Field>
      <Field label="Full Name *"><input name="name" required pattern=".*\S.*" defaultValue={profile?.name} onInput={event=>setName(event.currentTarget.value)} placeholder="Enter full name" aria-describedby={matches.length?'personnel-name-warning':undefined}/></Field>
      {!!matches.length&&<p id="personnel-name-warning" className="callout amber" role="status">Possible duplicate name. Matching personnel: {matches.map(person=>person.uncId).join(', ')}. You can still save.</p>}
      <Field label="Contact Number (optional)"><input name="contact" type="tel" autoComplete="tel" defaultValue={profile?.contact}/></Field>
    </section>
    <section className="personnel-dialog-section"><h3>Employment Information</h3>
      <div className="form-grid">
        <Field label="Personnel Designation (optional)"><select name="designation" defaultValue={profile?.designation??''}>
          <option value="">Not specified</option>
          {personnelDesignations.map(value=><option key={value}>{value}</option>)}
          {profile?.designation&&!(personnelDesignations as readonly string[]).includes(profile.designation)&&<option value={profile.designation}>{profile.designation} (legacy)</option>}
        </select></Field>
        <Field label="Organizational Responsibility (optional)"><select name="organizationalResponsibility" defaultValue={profile?.organizationalResponsibility??''}>
          <option value="">None</option>
          {personnelResponsibilities.map(value=><option key={value}>{value}</option>)}
          {profile?.organizationalResponsibility&&!(personnelResponsibilities as readonly string[]).includes(profile.organizationalResponsibility)&&<option value={profile.organizationalResponsibility}>{profile.organizationalResponsibility} (legacy)</option>}
        </select></Field>
      </div>
      {profile?<div className="field"><span>Personnel Status *</span><p>{profile.status}</p><small className="muted">Change status from the personnel profile.</small></div>:<fieldset className="personnel-status-choice"><legend>Personnel Status *</legend><div>
        <label><input type="radio" name="status" value="Active" defaultChecked required/> Active</label>
        <label><input type="radio" name="status" value="Inactive" required/> Inactive</label>
      </div></fieldset>}
    </section>
  </>
}
export default function Personnel(){
  const db=useDemo(),navigate=useNavigate(),path=useLocation().pathname
  const [params]=useSearchParams()
  const canEditPersonnel=hasPermission(db.currentUser,'personnel.write')
  const canWriteSchedule=hasPermission(db.currentUser,'schedule.draft.write')
  const canReadPrivate=hasPermission(db.currentUser,'personnel.private.read')
  const canReadDeployment=hasPermission(db.currentUser,'deployment.read')
  const canReadActivity=hasPermission(db.currentUser,'personnel.activity.read')
  const visibleProfileTabs=profileTabs.filter(tab=>tab==='Profile'||(tab==='Duty Schedule'?canReadDeployment:canReadActivity))
  const mode=path.split('/')[2]||'personnel'
  const {filters:directoryFilters,setFilter:directoryFilter}=useLogbookFilters(directoryDefaults,{},{status:['All Status','Active','Inactive'],designation:['All Designations',...personnelDesignations,'Not specified'],sort:directorySorts,pageSize:['10','25','50']},{resetPageOnChange:['search','status','designation','sort','pageSize']})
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
  useEffect(()=>{
    if(!notice)return
    const timer=window.setTimeout(()=>setNotice(''),2000)
    return ()=>window.clearTimeout(timer)
  },[notice])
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
  const personnelSchedules=canReadDeployment&&person?ownFinalizedDutySchedules(db.finalizedSchedules,person.id):[]
  const profileOptions={personId:person?.id,at:profileTime?profileAt:undefined}
  const profileAssignments=stage==='profile'&&profileTab==='Duty Schedule'&&canReadDeployment&&person?
    originalProfile?effectiveDutyWindows(personnelSchedules,[],profileDate,profileDate,profileOptions):
      db.getEffectiveDuties(profileDate,profileDate,profileOptions):[]
  const otherAssignments=canReadDeployment&&stage==='profile'&&profileTab==='Duty Schedule'
    ?db.assignments.filter(assignment=>assignment.personId===person?.id)
      .sort((a,b)=>(b.date+b.start).localeCompare(a.date+a.start))
    :[]
  const profileActivity=canReadActivity&&stage==='profile'&&profileTab==='Activity'&&person
    ?db.operationalActivity.filter(row=>row.personId===person.id||!!row.actorId&&db.accounts.some(account=>account.id===row.actorId&&account.personId===person.id))
    :[]
  const route=path.replace(/\/$/,'')
  const weeklyRecords=route===weeklySchedulePath
  const weeklyWorkspace=route===newWeeklySchedulePath
  const draftRoute=route.startsWith(weeklyDraftPath)
  const weeklyDraft=draftRoute?db.weeklyDrafts.find(row=>weeklyDraftPath+row.id===route):undefined
  const rows=db.people.filter(p=>(status==='All Status'||p.status===status)&&(designation==='All Designations'||(p.designation||'Not specified')===designation)&&`${p.uncId} ${p.name} ${designationLabel(p)} ${responsibilityLabel(p)}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>compareLogbookRecords(a,b,directoryFilters.sort,r=>directoryFilters.sort.startsWith('UNC ID Number')?r.uncId:r.name))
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
  const retainedUpcoming=confirmation==='deactivate'?finalizedDuties(personnelSchedules,campusToday,'9999-12-31','',46)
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
    resetPhoto()
    setError('')
    clearUncIdError()
    requestAnimationFrame(()=>editProfileButton.current?.focus())
  }
  function requestProfileDismiss(){
    if(confirmation||!person||!profileForm.current)return
    const data=new FormData(profileForm.current)
    if(!photoLoading&&photo===person.photo&&!editableKeys.some(key=>String(data.get(key)??'').trim()!==(person[key]??''))){finishProfileEdit();return}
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
    if(!person||confirmation||mutationPending.current||photoLoading||!canEditPersonnel)return
    const profile=readProfile(new FormData(event.currentTarget),person)
    if(!profile){setError('Enter a full name and select valid employment information.');return}
    if(!validateUncId(profile.uncId,event.currentTarget,person.id))return
    const changed=editableKeys.filter(key=>profile[key]!==person[key])
    if(changed.length||photo!==person.photo){
      const saved=db.changePersonnel({kind:'edit',id:person.id,profile,photoUpdate:photo===person.photo?undefined:{photo}})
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
  if(['/personnel/assignments','/personnel/campus-posts','/personnel/duty-schedule/selected-shift'].includes(route)){
    const next=new URLSearchParams()
    for(const key of ['date','time','at']){const value=params.get(key);if(value)next.set(key,value)}
    return <Navigate replace to={{pathname:weeklySchedulePath,search:next.toString()}}/>
  }
  if(draftRoute&&!weeklyDraft)return <Navigate to={weeklySchedulePath} replace state={{missingDraft:true}}/>
  const isWeeklyTab=weeklyRecords||weeklyWorkspace||!!weeklyDraft
  if(!isWeeklyTab&&route!=='/personnel'&&route!=='/personnel/activity-history')return <Navigate to="/dashboard" replace/>
  const activeCount=db.people.filter(person=>person.status==='Active').length
  const inactiveCount=db.people.filter(person=>person.status==='Inactive').length
  const empty=<RecordEmpty total={db.people.length} active={directoryFiltered} noun="personnel" clear={clearDirectory}/>
  const viewProfile=(p:Person,mobile=false)=><button type="button" className={mobile?'outline':'text-button directory-view'}
    aria-label={`View profile for ${p.name}`} onClick={()=>openProfile(p)}>View Profile{!mobile&&<span aria-hidden="true">&rarr;</span>}</button>
  const headerAction=mode==='personnel'&&canEditPersonnel
    ?<button type="button" className="primary personnel-header-action" onClick={()=>{mutationPending.current=false;setNotice('');setStage('register')}}>+ Add Personnel</button>
    :weeklyRecords&&canWriteSchedule
      ?<Link className="primary personnel-header-action" to={newWeeklySchedulePath}>+ Create Schedule</Link>
      :undefined
  return <div className="personnel-module"><DashboardContext/><Heading title="Security Personnel" subtitle={canEditPersonnel?'Manage personnel records and duty schedules.':'View personnel records and duty schedules.'} action={headerAction}/>
  {notice&&stage!=='profile'&&<p className="callout green" role="status">{notice}</p>}
  <Tabs rows={personnelTabs.filter(tab=>canAccessPath(db.currentUser,tab.to))} className="personnel-tabs"/>
  {isWeeklyTab&&(weeklyDraft&&!weeklyEditable(weeklyDraft)?<WeeklyScheduleReview key={weeklyDraft.id+':'+weeklyDraft.revision} draft={weeklyDraft}/>:
    weeklyWorkspace||weeklyDraft?<WeeklyDutyWorkspace key={weeklyDraft?weeklyDraft.id+':'+weeklyDraft.revision:'new'} people={db.people} draft={weeklyDraft}/>:<WeeklyDutyRecords/>)}
  {mode==='personnel'&&<Panel title="Personnel Directory" className="personnel-directory"
    action={<small className="muted" aria-live="polite">{activeCount} active &middot; {inactiveCount} inactive</small>}>
    <div className="filter-row directory-filters">
      <SearchBox value={search} change={setSearch} placeholder="Search UNC ID, name, designation or responsibility..."/>
      <Select label="Personnel status" value={status} change={setStatus} options={['All Status','Active','Inactive']}/>
      <Select label="Personnel designation" value={designation} change={value=>directoryFilter('designation',value)} options={['All Designations',...personnelDesignations,'Not specified']}/>
      {directoryFiltered&&<button className="text-button directory-reset" onClick={clearDirectory}>Clear filters</button>}
    </div>
    <ResponsiveRecords label="Personnel directory" records={directoryPage.rows.map(p=>({
      id:p.id,title:p.name,badges:<>{directoryAvatar(p)}<Badge value={p.status}/></>,metadata:[
        {label:'UNC ID Number',value:p.uncId},{label:'Designation',value:designationLabel(p)},
        {label:'Responsibility',value:responsibilityLabel(p)},
      ],actions:viewProfile(p,true),
    }))} empty={empty}>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Personnel directory table">
        <table className="directory-table">
          <colgroup>{[32,16,25,11,16].map(width=><col key={width} style={{width:width+'%'}}/>)}</colgroup>
          <thead><tr>{['Personnel','Designation','Responsibility','Status','Actions'].map(h=><SortHeading key={h} label={h}
            pair={directoryColumns[h]} value={directoryFilters.sort} change={value=>directoryFilter('sort',value)}/>)}</tr></thead>
          <tbody>{rows.length?directoryPage.rows.map(p=><tr key={p.id} data-record-id={p.id}>
            <td><div className="directory-person">{directoryAvatar(p)}<div><strong className="directory-name">{p.name}</strong><small className="directory-id">{p.uncId}</small></div></div></td>
            <td>{designationLabel(p)}</td>
            <td>{responsibilityLabel(p)}</td><td><Badge value={p.status}/></td><td>{viewProfile(p)}</td>
          </tr>):<tr><td colSpan={5}>{empty}</td></tr>}</tbody>
        </table>
      </div>
    </ResponsiveRecords>
    {directoryPage.pages>1&&<RecordPagination {...directoryPage} total={rows.length} change={directoryFilter}/>}
  </Panel>}
  {mode==='activity-history'&&<PersonnelActivityHistory/>}
  {stage&&<Modal key={stage} title={stage==='register'?'Register Personnel':profileEditing?'Edit Personnel Profile':'Personnel Profile'} close={close} onDismissRequest={profileEditing?requestProfileDismiss:undefined}>{dismiss=><>
  {stage==='register'&&canEditPersonnel&&<form className="personnel-register personnel-register-new" onSubmit={register}>
    <PersonnelFields people={db.people} photo={photoControls} uncIdError={uncIdError} clearUncIdError={clearUncIdError}/>
    {error&&<p role="alert" className="error-text">{error}</p>}
    <footer className="personnel-register-actions">
      <button type="button" className="outline" onClick={dismiss}>Cancel</button>
      <button type="submit" className="primary" disabled={photoLoading}>Save Personnel</button>
    </footer>
  </form>}
  {stage==='profile'&&person&&(canEditPersonnel&&profileEditing?<form ref={profileForm} className="personnel-register" onSubmit={saveProfile}>
    <PersonnelFields profile={person} people={db.people} photo={photoControls} uncIdError={uncIdError} clearUncIdError={clearUncIdError}/>
    {error&&<p role="alert" className="error-text">{error}</p>}
    <Footer close={dismiss}><button type="submit" className="primary" disabled={photoLoading}>Save Personnel</button></Footer>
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
      <div><h3 ref={profileHeading} tabIndex={-1}>{person.name}</h3><p className="muted">{person.uncId}{person.designation&&<> &middot; {person.designation}</>}</p></div>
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
      {visibleProfileTabs.map(tab=><button key={tab} type="button" id={'personnel-tab-'+tab.replaceAll(' ','-')} role="tab" aria-selected={profileTab===tab} aria-controls={'personnel-panel-'+tab.replaceAll(' ','-')} tabIndex={profileTab===tab?0:-1} onClick={()=>setProfileTab(tab)}>{tab}</button>)}
    </div>
    <section className="personnel-profile-panel" id="personnel-panel-Profile" role="tabpanel" aria-labelledby="personnel-tab-Profile" hidden={profileTab!=='Profile'}>
      {notice&&<p className="callout green" role="status">{notice}</p>}
      <div className="personnel-profile-tools"><h3>Personnel information</h3>{canEditPersonnel&&<button ref={editProfileButton} type="button" className="outline" onClick={()=>{mutationPending.current=false;setNotice('');resetPhoto(person.photo);setProfileEditing(true)}}>Edit Profile</button>}</div>
      <dl className="details-grid personnel-profile-facts">
        <div><dt>UNC ID Number</dt><dd>{person.uncId}</dd></div>
        <div><dt>Full name</dt><dd>{person.name}</dd></div>
        <div><dt>Designation</dt><dd>{designationLabel(person)}</dd></div>
        <div><dt>Organizational responsibility</dt><dd>{responsibilityLabel(person)}</dd></div>
        {canReadPrivate&&<div className="personnel-profile-contact"><dt>Contact Number</dt><dd>{person.contact||'\u2014'}</dd></div>}
        <div><dt>Personnel status</dt><dd>{person.status}</dd></div>
        {canReadPrivate&&<><div><dt>Linked account</dt><dd>{linkedAccount?`${linkedAccount.role} · ${linkedAccount.enabled?'Enabled':'Disabled'}`:'No linked account'}</dd></div>
        {linkedAccount&&<div><dt>Effective account access</dt><dd>{linkedAccess?'Eligible to sign in':person.status==='Inactive'?'Unavailable · inactive personnel':linkedAccount.enabled?'Unavailable · account eligibility requirements not met':'Unavailable · account disabled'}</dd></div>}</>}
      </dl>
      {(hasPortrait||canEditPersonnel)&&<div className="personnel-profile-actions">
        <div className="personnel-profile-actions-row">
          <div className="personnel-photo-actions">
            {hasPortrait&&<button type="button" className="outline" ref={viewPhotoButton} onClick={()=>setPhotoMode('full')}>View full photo</button>}
            {canEditPersonnel&&<button type="button" className="outline" ref={editButton} onClick={()=>{resetPhoto(person.photo);setPhotoMode('edit')}}>{person.photo?'Update Photo':'Add Photo'}</button>}
          </div>
          {canEditPersonnel&&<button type="button" disabled={person.status==='Active'&&!canDeactivate} className={person.status==='Active'?'danger':'outline'} onClick={()=>{mutationPending.current=false;setConfirmation(person.status==='Active'?'deactivate':'reactivate')}}>{person.status==='Active'?'Deactivate Personnel':'Reactivate Personnel'}</button>}
        </div>
        {canEditPersonnel&&!canDeactivate&&<p className="muted personnel-deactivate-note">The bootstrap Security Head profile stays active.</p>}
      </div>}
    </section>
    {canReadDeployment&&<section className="personnel-profile-panel" id="personnel-panel-Duty-Schedule" role="tabpanel" aria-labelledby="personnel-tab-Duty-Schedule" hidden={profileTab!=='Duty Schedule'} tabIndex={0}>
      <h3>{originalProfile?'Original finalized duties':'Effective duties'}</h3>
      <p className="personnel-assignment-line"><CalendarClock size={16} aria-hidden="true"/><span>{dateLabel(profileDate)}{profileTime&&` · ${profileTime}`} · Asia/Manila</span></p>
      {profileAssignments.length?<ul className="personnel-profile-assignments">{profileAssignments.map(row=><li key={row.id}>
        <strong>{row.duty.name}</strong><span>{dateLabel(campusDateTime(new Date(row.startAt)).date)} · {effectiveDutyTour(row)}
          {campusDateTime(new Date(row.startAt)).date!==campusDateTime(new Date(row.endAt)).date?' · Ends next day':''}</span>
        <Link to={weeklyDraftPath+row.scheduleId} onClick={close}>View Duty Schedule</Link>
        {row.reassignment&&<Badge value="Temporary reassignment"/>}
      </li>)}</ul>:<p>No finalized assignments for this period.</p>}
      {profileAssignments.length>0&&profileDate>=campusToday&&person.status!=='Active'&&<p className="callout amber">Personnel unavailable for effective coverage.</p>}
      <p className="muted">Attendance is unverified.</p>
      {otherAssignments.length>0&&<details><summary>Legacy assignment history</summary><ul className="personnel-profile-assignments">{otherAssignments.map(assignment=><li key={assignment.id}><strong>{assignment.location}</strong><span>{dateLabel(assignment.date)} · {assignment.start} to {assignment.end}</span></li>)}</ul></details>}
    </section>}
    {canReadActivity&&<section className="personnel-profile-panel" id="personnel-panel-Activity" role="tabpanel" aria-labelledby="personnel-tab-Activity" hidden={profileTab!=='Activity'} tabIndex={0}>
      <p className="muted">Recorded actions attributed to this person.</p>
      {profileActivity.length?<ol className="personnel-profile-timeline">{profileActivity.map(entry=><li key={entry.id}>
        <CircleCheck size={17} aria-hidden="true"/><div><strong>{entry.event}</strong><p>{entry.date?dateLabel(entry.date):'Date not recorded'}{entry.time&&` · ${entry.time}`}{entry.detail&&` · ${entry.detail}`}</p><small>{entry.reference}</small></div>
      </li>)}</ol>:<p className="personnel-profile-empty">No linked activity recorded for this person.</p>}
    </section>}
    <footer><button type="button" className="outline" onClick={dismiss}>Close</button></footer>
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
          {retainedUpcoming.length>20&&<p>More upcoming finalized duties are recorded.</p>}</>:<p>No current or upcoming finalized assignments.</p>}
      </>:<p>This restores eligibility for new assignments. Any disabled Guard account stays disabled, and affected rosters need to be checked again.</p>}
    </>}
    <footer>
      <button ref={safeAction} className="outline" type="button" onClick={dismiss}>{confirmation==='discard'?'Keep editing':'Cancel'}</button>
      {confirmation==='discard'?<button className="danger" type="button" onClick={()=>{setConfirmation(null);finishProfileEdit()}}>Discard changes</button>:
        <button className={confirmation==='deactivate'?'danger':'primary'} type="button" onClick={confirmStatus}>{confirmation==='deactivate'?'Confirm Deactivation':'Confirm Reactivation'}</button>}
    </footer>
  </>}</Modal>}
  </div>
}



