import { useEffect, useRef, useState } from 'react'
import { Activity, CalendarDays, Home, UserRound } from 'lucide-react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { useDemo } from '../../app/store'
import { dateLabel } from '../../data/data'
import { useCampusMinute } from '../../shared/hooks/useCampusDate'
import { Badge, Footer, Heading, Modal, Panel, Select } from '../../shared/ui/ui'
import { canUseGate } from '../auth/auth-data'
import { campusDateTime, visitorPeriodMatches } from '../visitors/visitor-data'
import { effectiveDutyTour } from '../personnel/reassignment'
import { shiftReportDate } from '../reporting/reporting'
import './guard-workspace.css'

const tabs=[
  {label:'Home',path:'/dashboard',icon:Home},
  {label:'My Duty',path:'/my-duty',icon:CalendarDays},
  {label:'Activity',path:'/my-activity',icon:Activity},
  {label:'Account',path:'/my-account',icon:UserRound},
]

export function GuardShell(){
  const {currentUser}=useDemo(),{pathname,state}=useLocation()
  const main=useRef<HTMLElement>(null)
  const currentTab=tabs.find(tab=>tab.path===pathname)??tabs[pathname==='/help'?3:0]
  useEffect(()=>{
    document.title='CampusGuard | '+({'/my-incidents':'My Reports','/visitors':'Gate & Visitor','/help':'Help & Guide'}[pathname]??currentTab.label)
    window.scrollTo(0,0)
    if(!document.querySelector('dialog[open]'))main.current?.focus({preventScroll:true})
  },[pathname,currentTab.label])
  return <div className="guard-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <header className="guard-header"><strong>CampusGuard</strong><div className="identity"><strong>{currentUser?.name}</strong><small>Security Guard</small></div></header>
    <main id="main-content" ref={main} tabIndex={-1}>
      {state?.accessDenied&&<p className="route-notice" role="status">Your account does not have access to that page.</p>}
      {state?.gateDutyRequired&&!currentUser?.gates.length&&<p className="route-notice" role="status">Visitor actions require an active published RFID entrance duty. Contact the Security Head for assistance.</p>}
      <Outlet/>
    </main>
    <nav className="guard-nav" aria-label="Guard workspace"><div>{tabs.map(({label,path,icon:Icon})=>
      <Link key={path} to={path} aria-current={currentTab.path===path?'page':undefined}>
        <Icon size={20} aria-hidden="true"/><span>{label}</span>
      </Link>)}</div></nav>
  </div>
}

export default function GuardDashboard(){
  const {currentUser}=useDemo(),location=useLocation()
  const gates=currentUser?.gates??[]
  const canRegister=gates.some(gate=>canUseGate(currentUser,gate))
  const canCheckOut=gates.some(gate=>canUseGate(currentUser,gate,'visitors.checkOut'))
  if(location.hash==='#my-duties')return <Navigate to="/my-duty" replace/>
  return <section className="guard-dashboard">
    <Heading title="My Security Dashboard" subtitle={`Welcome, ${currentUser?.name}.`}/>
    <div className="guard-home-actions">
      <Link className="primary" to="/my-incidents?action=new">Report Incident</Link>
      <Link className="outline" to="/my-incidents">My Reports</Link>
    </div>
    <Panel title="Visitor access">
      <div className="guard-panel-body">
        <p>{gates.length?'Authorized gates: '+gates.join(', '):'Visitor actions are available during your published RFID entrance duty.'}</p>
        {(canRegister||canCheckOut)&&<div className="guard-home-actions">
          {canRegister&&<Link className="outline" to="/visitors?action=new">Register Visitor</Link>}
          {canCheckOut&&<Link className="outline" to="/visitors?period=All&status=Inside">Check Out Visitor</Link>}
          <Link className="text-button" to="/visitors">View Visitor Records</Link>
        </div>}
      </div>
    </Panel>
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
    <Heading title="My Duty" subtitle={legacy?'Your legacy assignment records · Asia/Manila':'Published duties and approved temporary moves · Asia/Manila'}/>
    <div className="page-heading-actions">
      <Select label="Duty source" options={['Effective duties','Legacy history']} value={source}
        change={value=>{setSource(value);setPeriod(value==='Legacy history'?'All Dates':'This Week');setLimit(20)}}/>
      <Select label="Duty dates" options={['Today','This Week','All Dates']} value={period} change={value=>{setPeriod(value);setLimit(20)}}/>
    </div>
    <p className="muted">{legacy?'Legacy records are kept for reference.':'Currently on duty means your effective duty window is open. Attendance is unverified.'}</p>
    {legacy?legacyDuties.length?<ul className="guard-records" aria-label="Legacy duty history">{legacyDuties.map(duty=>
      <li key={duty.id} className={duty.date===today?'guard-duty-today':undefined}>
        <h2>{duty.location}</h2><p>{dateLabel(duty.date)} · {duty.start}–{duty.end}{duty.end<duty.start?' · Ends next day':''}</p>
        <Badge value="Legacy record"/>
      </li>)}</ul>:<p className="empty">No legacy assignments for this period.</p>:
      duties.length?<ul className="guard-records" aria-label="Effective duties">{duties.slice(0,limit).map(row=>{
        const {id,duty,startAt,endAt}=row
        const date=campusDateTime(new Date(startAt)).date,endDate=campusDateTime(new Date(endAt)).date
        const scheduledToday=date<=today&&today<=endDate
        return <li key={id} className={scheduledToday?'guard-duty-today':undefined}>
          <h2>{duty.name}</h2><p>{dateLabel(date)} · {effectiveDutyTour(row)}{date!==endDate&&` · Ends ${dateLabel(endDate)}`}</p>
          {row.reassignment&&<Badge value="Temporary reassignment"/>}
          {scheduledToday&&<Badge value={startAt<=campusNow&&campusNow<endAt?'Currently on duty':'Scheduled today'}/>}
        </li>
      })}</ul>:<p className="empty">No effective duties for this period.</p>}
    {duties.length>limit&&<button className="outline" onClick={()=>setLimit(limit+20)}>Show more</button>}
  </>
}

export function GuardActivity(){
  const {guardActivity:events}=useDemo()
  const [limit,setLimit]=useState(20)
  return <>
    <Heading title="Activity" subtitle="Your recorded incident submissions and visitor transactions."/>
    {events.length?<ul className="guard-records" aria-label="Your activity">{events.slice(0,limit).map(event=>{
      const {date,time}=campusDateTime(new Date(event.at))
      return <li key={event.key}><h2>{event.label}</h2><p>{event.reference}{event.gate&&` · ${event.gate}`}</p>
        <time dateTime={event.at}>{dateLabel(date)} · {time} (Asia/Manila)</time>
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
    <Heading title="Account" subtitle="Your work profile and sign-in settings."/>
    {profile&&<Panel title="My Work Profile"><dl className="guard-profile guard-panel-body">
      {Object.entries({'Name':profile.name,'UNC ID Number':profile.uncId,'Position':profile.position,
        'Designation':profile.designation||'Not specified','Organizational responsibility':profile.organizationalResponsibility||'None',
        'Personnel status':profile.status}).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl></Panel>}
    <div className="guard-home-actions">
      <button type="button" className="outline" onClick={()=>{setRequest('');setOpen(true)}}>Change PIN</button>
      <Link className="outline" to="/help">Help &amp; Guide</Link>
      <button type="button" className="outline" aria-label="Secure Logout" onClick={()=>{logout();navigate('/login',{replace:true})}}>Secure Logout</button>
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
