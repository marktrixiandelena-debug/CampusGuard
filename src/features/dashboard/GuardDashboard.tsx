import { useEffect, useRef, useState } from 'react'
import { Activity, ArrowLeft, CalendarDays, ChevronRight, ClipboardPenLine, KeyRound, BookOpen, LogOut, UserRound, UserRoundPlus } from 'lucide-react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { useDemo } from '../../app/store'
import { dateLabel } from '../../data/data'
import { useCampusMinute } from '../../shared/hooks/useCampusDate'
import { Footer, Modal, Select } from '../../shared/ui/ui'
import { canUseGate } from '../auth/auth-data'
import { canCheckOut, campusDateTime, visitorPeriodMatches } from '../visitors/visitor-data'
import { effectiveDutyTour } from '../personnel/reassignment'
import { shiftReportDate } from '../reporting/reporting'
import './guard-workspace.css'

const pageTitles:Record<string,string>={
  '/my-duty':'My Duty','/my-activity':'Activity','/my-account':'Account','/my-incidents':'My Incidents',
  '/help':'Help & Guide','/visitors':'Visitors Inside',
}

export function GuardShell(){
  const {pathname:route,search,state}=useLocation()
  const pathname=route.replace(/\/+$/,'')
  const navigate=useNavigate()
  const main=useRef<HTMLElement>(null)
  const home=pathname==='/dashboard'
  const newEntry=new URLSearchParams(search).get('action')==='new'
  const title=home?'Home':newEntry&&pathname==='/visitors'?'Register Visitor':
    newEntry&&pathname==='/my-incidents'?'Report Incident':pageTitles[pathname]??'CampusGuard'
  useEffect(()=>{
    document.title='CampusGuard | '+title
    window.scrollTo(0,0)
    main.current?.focus({preventScroll:true})
  },[pathname,title])
  const back=()=>state?.guardFrom?navigate(-1):navigate(
    ['/my-duty','/my-activity','/help'].includes(pathname)?'/my-account':'/dashboard',{replace:true})
  return <div className="guard-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <header className="guard-header">
      {home?<><strong>CampusGuard</strong><Link to="/my-account" state={{guardFrom:true}} aria-label="Account"><UserRound size={20}/></Link></>:
        <><button type="button" aria-label="Back" onClick={back}><ArrowLeft size={20}/></button><h1>{title}</h1></>}
    </header>
    <main id="main-content" ref={main} tabIndex={-1}>
      {state?.accessDenied&&<p className="route-notice" role="status">Your account does not have access to that page.</p>}
      {state?.gateDutyRequired&&<p className="route-notice" role="status">Visitor access is unavailable outside your gate duty.</p>}
      <Outlet/>
    </main>
  </div>
}

export default function GuardDashboard(){
  const {currentUser,currentDuty,visits,getEffectiveDuties}=useDemo(),location=useLocation()
  const {date,at:campusNow}=useCampusMinute()
  const gate=currentUser?.gates[0]??''
  const canRegister=canUseGate(currentUser,gate)
  const canCheckout=canUseGate(currentUser,gate,'visitors.checkOut')
  const hasGateAccess=canRegister||canCheckout
  const fromHome={guardFrom:true}
  if(location.hash==='#my-duties')return <Navigate to="/my-duty" replace/>
  const nextDuty=!currentDuty?getEffectiveDuties(date,'9999-12-31',{limit:12}).find(row=>row.startAt>campusNow):undefined
  const nextDate=nextDuty?campusDateTime(new Date(nextDuty.startAt)).date:''
  const insideCount=hasGateAccess?visits.filter(canCheckOut).length:0
  const entriesToday=hasGateAccess?visits.filter(visit=>visit.outcome==='Entered'&&visit.date===date).length:0
  const dutyState=currentDuty?(hasGateAccess?'gate':'other'):'none'

  return <section className="guard-dashboard">
    <div className="guard-dashboard-heading">
      <h1>Home</h1>
      <p className="muted">{new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'))}</p>
    </div>

    <section className="guard-assignment" data-duty-state={dutyState} aria-label="Current assignment">
      <div className="guard-assignment-header">
        <h2>Current Assignment</h2>
        {dutyState==='gate'&&<span className="guard-duty-pill guard-duty-pill-gate">Gate Duty</span>}
        {dutyState==='other'&&<span className="guard-duty-pill">Scheduled Duty</span>}
      </div>
      {dutyState==='gate'&&currentDuty&&<>
        <strong>{gate}</strong>
        {currentDuty.duty.name!==gate&&<p className="guard-assignment-detail">{currentDuty.duty.name}</p>}
        <p className="guard-shift-time">{effectiveDutyTour(currentDuty)}{currentDuty.date!==currentDuty.endDate&&' · Overnight'}</p>
        {currentDuty.reassignment&&<small>Temporary reassignment</small>}
        <small>Visitor management available · Attendance unverified</small>
        <dl className="guard-gate-metrics">
          <div><dt>Visitors Inside</dt><dd>{insideCount}</dd></div>
          <div><dt>Entries Today</dt><dd>{entriesToday}</dd></div>
        </dl>
      </>}
      {dutyState==='other'&&currentDuty&&<>
        <strong>{currentDuty.duty.name}</strong>
        {currentDuty.duty.description&&currentDuty.duty.description!==currentDuty.duty.name&&<p className="guard-assignment-detail">{currentDuty.duty.description}</p>}
        <p className="guard-shift-time">{effectiveDutyTour(currentDuty)}{currentDuty.date!==currentDuty.endDate&&' · Overnight'}</p>
        {currentDuty.reassignment&&<small>Temporary reassignment</small>}
        <small>Scheduled duty · Attendance unverified</small>
      </>}
      {dutyState==='none'&&<>
        <p className="guard-empty-duty">No current scheduled duty.</p>
        {nextDuty?<div className="guard-next-duty">
          <span>Next scheduled duty</span>
          <strong>{nextDuty.duty.name}</strong>
          <p>{dateLabel(nextDate)} · {effectiveDutyTour(nextDuty)}{nextDuty.reassignment?' · Temporary reassignment':''}</p>
        </div>:<small>No upcoming scheduled duties.</small>}
      </>}
    </section>

    <Link className="primary guard-primary-action" to="/my-incidents?action=new" state={fromHome}>
      <ClipboardPenLine size={18} aria-hidden="true"/>Report Incident
    </Link>

    {hasGateAccess&&<section className="guard-home-actions" aria-label="Visitor access">
      <h2>Visitor Access</h2>
      <div className="guard-visitor-buttons">
        {canRegister&&<Link className="outline" to="/visitors?action=new" state={fromHome}><UserRoundPlus size={17} aria-hidden="true"/>Register Visitor</Link>}
        {canCheckout&&<Link className="outline guard-checkout-link" to="/visitors" state={fromHome}>
          <LogOut size={17} aria-hidden="true"/>Visitor Checkout
          {insideCount>0&&<span className="guard-inside-badge">{insideCount}</span>}
        </Link>}
      </div>
    </section>}

    <nav className="guard-supporting-nav" aria-label="Guard workspace navigation">
      <Link to="/my-incidents" state={fromHome}><ClipboardPenLine size={17} aria-hidden="true"/>My Incidents<ChevronRight size={16} aria-hidden="true"/></Link>
      <Link to="/my-duty" state={fromHome}><CalendarDays size={17} aria-hidden="true"/>My Duty<ChevronRight size={16} aria-hidden="true"/></Link>
    </nav>
  </section>
}

export function GuardDuty(){
  const {assignments,getEffectiveDuties}=useDemo(),{date:today,at:campusNow}=useCampusMinute()
  const [period,setPeriod]=useState('This Week')
  const [source,setSource]=useState('Effective duties')
  const [limit,setLimit]=useState(20)
  const legacy=source==='Legacy history'
  const legacyDuties=legacy?assignments.filter(duty=>visitorPeriodMatches(duty.date,period==='This Week'?'Week':period==='All Dates'?'All':period,today))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)||a.id.localeCompare(b.id))
    :[]
  const weekday=(new Date(today+'T00:00:00Z').getUTCDay()+6)%7
  const from=period==='This Week'?shiftReportDate(today,-weekday):period==='All Dates'?'0001-01-01':today
  const to=period==='This Week'?shiftReportDate(today,6-weekday):period==='All Dates'?'9999-12-31':today
  const duties=legacy?[]:getEffectiveDuties(from,to,{limit:limit+1})
  return <>
    <div className="page-heading-actions">
      <Select label="Duty source" options={['Effective duties','Legacy history']} value={source}
        change={value=>{setSource(value);setPeriod(value==='Legacy history'?'All Dates':'This Week');setLimit(20)}}/>
      <Select label="Duty dates" options={['Today','This Week','All Dates']} value={period} change={value=>{setPeriod(value);setLimit(20)}}/>
    </div>
    {legacy?legacyDuties.length?<ul className="guard-records" aria-label="Legacy duty history">{legacyDuties.map(duty=>
      <li key={duty.id}>
        <h2>{duty.location}</h2><p>{dateLabel(duty.date)} · {duty.start}–{duty.end}{duty.end<duty.start?' · Ends next day':''}</p>
      </li>)}</ul>:<p className="empty">No legacy assignments for this period.</p>:
      duties.length?<ul className="guard-records" aria-label="Effective duties">{duties.slice(0,limit).map(row=>{
        const {id,duty,startAt,endAt}=row
        const date=campusDateTime(new Date(startAt)).date,endDate=campusDateTime(new Date(endAt)).date
        const current=startAt<=campusNow&&campusNow<endAt
        return <li key={id} className={current?'guard-duty-today':undefined} aria-current={current||undefined}>
          <h2>{duty.name}</h2><p>{dateLabel(date)} · {effectiveDutyTour(row)}{date!==endDate&&` · Ends ${dateLabel(endDate)}`}</p>
        </li>
      })}</ul>:<p className="empty">No effective duties for this period.</p>}
    {duties.length>limit&&<button className="outline" onClick={()=>setLimit(limit+20)}>Show more</button>}
  </>
}

export function GuardActivity(){
  const {operationalActivity:events}=useDemo()
  const [limit,setLimit]=useState(20)
  return <>
    {events.length?<ul className="guard-records" aria-label="Your activity">{events.slice(0,limit).map(event=>{
      return <li key={event.id}><h2>{event.event}</h2><p>{event.reference}</p>
        {event.date?<time dateTime={event.at}>{dateLabel(event.date)}{event.time&&` · ${event.time}`}</time>:<small>Time not recorded</small>}
      </li>
    })}</ul>:<p className="empty">No activity recorded under your account yet.</p>}
    {events.length>limit&&<button className="outline" onClick={()=>setLimit(limit+20)}>Show more</button>}
  </>
}

export function GuardAccount(){
  const {people,currentUser,changePin,authResult,logout}=useDemo()
  const navigate=useNavigate()
  const [open,setOpen]=useState(false),[request,setRequest]=useState('')
  const form=useRef<HTMLFormElement>(null)
  const result=request&&authResult?.requestId===request?authResult:null
  const profile=people.find(person=>person.id===currentUser?.personId)
  useEffect(()=>{if(result&&!result.ok)form.current?.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus()},[result])
  return <>
    {profile&&<div className="guard-profile"><UserRound size={24} aria-hidden="true"/><strong>{profile.name}</strong><span>{profile.uncId}{profile.position?` · ${profile.position}`:''}</span></div>}
    <div className="guard-menu">
      <Link to="/my-duty" state={{guardFrom:true}}><CalendarDays size={17}/>My Duty<ChevronRight size={16}/></Link>
      <Link to="/my-activity" state={{guardFrom:true}}><Activity size={17}/>Activity<ChevronRight size={16}/></Link>
      <button type="button" onClick={()=>{setRequest('');setOpen(true)}}><KeyRound size={17}/>Change PIN<ChevronRight size={16}/></button>
      <Link to="/help" state={{guardFrom:true}}><BookOpen size={17}/>Help &amp; Guide<ChevronRight size={16}/></Link>
      <button type="button" aria-label="Secure Logout" onClick={()=>{logout();navigate('/login',{replace:true})}}><LogOut size={17}/>Logout<ChevronRight size={16}/></button>
    </div>
    {open&&<Modal title="Change PIN" subtitle="Use six digits. You’ll sign in again after saving." close={()=>setOpen(false)}>{dismiss=>
      <form ref={form} noValidate onInput={()=>setRequest('')} onSubmit={event=>{
        event.preventDefault()
        if(request&&!result)return
        const data=new FormData(event.currentTarget)
        setRequest(changePin({currentCredential:String(data.get('currentCredential')??''),credential:String(data.get('credential')??''),confirmation:String(data.get('confirmation')??'')}))
      }}>
        {([
          ['currentCredential','Current PIN','current-password'],['credential','New PIN','new-password'],['confirmation','Confirm new PIN','new-password'],
        ] as const).map(([name,label,autocomplete])=><div className="field" key={name}>
          <label htmlFor={'guard-pin-'+name}>{label}</label>
          <input id={'guard-pin-'+name} name={name} type="password" inputMode="numeric" autoComplete={autocomplete} required
            aria-invalid={!!result?.errors[name]} aria-describedby={result?.errors[name]?'guard-pin-error-'+name:undefined}/>
          {result?.errors[name]&&<p className="error-text" role="alert" id={'guard-pin-error-'+name}>{result.errors[name]}</p>}
        </div>)}
        {result?.errors.form&&<p className="error-text" role="alert">{result.errors.form}</p>}
        <Footer close={dismiss}><button type="submit" className="primary" disabled={!!request&&!result}>Save PIN</button></Footer>
      </form>
    }</Modal>}
  </>
}
