import { weeklySchedulePath } from '../personnel/WeeklyDutySchedule'
import { useCampusMinute } from '../../shared/hooks/useCampusDate'
import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, CalendarDays, CheckCircle2, DoorOpen, PackagePlus, PackageSearch, ShieldAlert, UserRoundPlus, UsersRound } from 'lucide-react'
import { Badge, Segments } from '../../shared/ui/ui'
import { canAccessPath } from '../auth/auth-data'
import { useDemo } from '../../app/store'
import { formatReportDate } from '../reporting/reporting'
import { finalizedDutyCounts } from '../personnel/deployment'
import { dashboardHref, getDashboardSummary, logbooks, recentLogbookEntries } from './dashboard-data'
import type { Logbook } from './dashboard-data'
import './dashboard.css'

const number=new Intl.NumberFormat('en-US')

export default function Dashboard(){
  const db=useDemo()
  const {date:campusToday,time,seconds,at:now}=useCampusMinute()
  const counts=getDashboardSummary(db,campusToday)
  const today=db.getEffectiveDuties(campusToday,campusToday)
  const onDuty=today.filter(row=>row.startAt<=now&&now<row.endAt)
  const coverage=finalizedDutyCounts(onDuty,db.people)
  const drillTime=today.some(row=>row.reassignment)&&!seconds.endsWith(':00')?seconds:time
  const [logbook,setLogbook]=useState<Logbook>('incidents')
  const recent=recentLogbookEntries(db,logbook)
  const cards=[
    {key:'visitors',label:'Visitor Entries Today',value:counts.visitors,note:`Admitted visits · ${formatReportDate(campusToday)} (Manila)`,action:'View visitor logbook',icon:DoorOpen,color:'blue',href:dashboardHref('/visitors',{view:'today-entries'})},
    {key:'incidents',label:'Open Incidents',value:counts.open,note:'Unresolved cases · all dates',action:'Review incidents',icon:ShieldAlert,color:counts.open>0?'amber':'blue',href:dashboardHref('/incidents',{view:'open'})},
    {key:'items',label:'Found Items Awaiting Return',value:counts.awaitingReturn,note:'Outstanding found items · all dates',action:'View found items',icon:PackageSearch,color:counts.awaitingReturn>0?'amber':'blue',href:dashboardHref('/lost-found',{view:'awaiting-return'})},
    {key:'on-duty',label:'Guards Scheduled Now',value:coverage.staff,note:`Scheduled as of ${drillTime} · Attendance unverified`,action:'View duty schedule',icon:UsersRound,color:'teal',href:dashboardHref(weeklySchedulePath,{date:campusToday,time:drillTime,...(today.some(row=>row.reassignment)?{at:new Date(now).toISOString()}:{})})},
  ]
  const attention=[
    {key:'open',label:'Open incidents',value:counts.open,description:'Unresolved cases awaiting follow-up or closure.',tone:'amber',href:dashboardHref('/incidents',{view:'open'})},
    {key:'overdue',label:'Unresolved Lost reports',value:counts.lostUnresolved,description:'Lost item reports still awaiting recovery.',tone:'amber',href:dashboardHref('/lost-found',{view:'unresolved-lost'})},
    {key:'matches',label:'Possible item matches',value:counts.possibleMatch,description:'Suggested lost-and-found matches ready for review.',tone:'blue',href:dashboardHref('/lost-found',{view:'possible-match'})},
  ].filter(row=>row.value>0)
  const actions=[
    {label:'Register Visitor',note:'Record a new campus visitor entry',icon:UserRoundPlus,href:dashboardHref('/visitors',{action:'new'}),path:'/visitors'},
    {label:'Report Incident',note:'Submit a new incident report',icon:ShieldAlert,href:dashboardHref('/incidents',{action:'new'}),path:'/incidents'},
    {label:'Record Lost or Found Item',note:'Add an item to the logbook',icon:PackagePlus,href:dashboardHref('/lost-found',{action:'new'}),path:'/lost-found'},
    {label:'Open Duty Schedule',note:'Review finalized weekly duty coverage',icon:CalendarDays,href:dashboardHref(weeklySchedulePath,{date:campusToday}),path:weeklySchedulePath},
  ].filter(action=>canAccessPath(db.currentUser,action.path))

  return <div className="dashboard-page">
    <div className="page-heading"><div><h1>Security Dashboard</h1><p>Current campus operations overview and items needing follow-up.</p></div></div>
    <div className="dashboard-date"><CalendarDays size={17} aria-hidden="true"/><strong>{formatReportDate(campusToday,{weekday:'long',month:'long',day:'numeric',year:'numeric'})}</strong><span>Asia/Manila</span></div>
    {db.finalizedUnavailable&&<p className="callout amber">A finalized schedule snapshot is unavailable. Its duties are excluded.</p>}
    <section className="summaries dashboard-summaries" aria-label="Operations summary">
      {cards.map(card=><Link to={card.href} className={`panel summary dashboard-kpi dashboard-${card.color}`} key={card.key} data-metric={card.key}>
        <div className="dashboard-kpi-heading"><h2>{card.label}</h2><card.icon size={20} aria-hidden="true"/></div>
        <strong>{number.format(card.value)}</strong><p>{card.note}</p>
        <span className="dashboard-kpi-action">{card.action}<ArrowRight size={15} aria-hidden="true"/></span>
      </Link>)}
    </section>
    <div className="dashboard-work-grid">
      <section className="panel dashboard-attention" aria-labelledby="dashboard-attention-title">
        <header className="dashboard-section-heading"><div><h2 id="dashboard-attention-title">Needs attention</h2><p>Outstanding work across all dates</p></div></header>
        {attention.length?<ul className="dashboard-attention-list">{attention.map(row=><li key={row.key}><Link to={row.href} className="dashboard-attention-row" data-attention={row.key}>
          <span className={`dashboard-task-count dashboard-${row.tone}`}>{number.format(row.value)}</span>
          <span className="dashboard-task-copy"><strong>{row.label}</strong><span>{row.description}</span></span>
          <span className="dashboard-review-label">Review <ArrowRight size={16} aria-hidden="true"/></span>
        </Link></li>)}</ul>:<div className="dashboard-clear-state"><CheckCircle2 size={30} aria-hidden="true"/><strong>No outstanding items to review.</strong><p>You can still open the logbooks or record something new.</p></div>}
      </section>
      <section className="panel dashboard-quick-actions" aria-labelledby="dashboard-actions-title">
        <header className="dashboard-section-heading"><div><h2 id="dashboard-actions-title">Quick actions</h2><p>Start a common task</p></div></header>
        <ul>{actions.map(action=><li key={action.label}><Link to={action.href}><action.icon size={21} aria-hidden="true"/><span><strong>{action.label}</strong><small>{action.note}</small></span><ArrowRight size={16} aria-hidden="true"/></Link></li>)}</ul>
      </section>
    </div>
    <section className="panel dashboard-logbook" aria-labelledby="dashboard-logbook-title">
      <header className="dashboard-section-heading"><div><h2 id="dashboard-logbook-title">Recent logbook entries</h2><p>The five most recent records in the selected logbook</p></div><Link className="dashboard-view-all" to={dashboardHref(logbooks[logbook].path,{view:'all'})}>View all <span className="dashboard-visually-hidden">{logbooks[logbook].label} records</span><ArrowRight size={16} aria-hidden="true"/></Link></header>
      <div className="dashboard-logbook-controls"><Segments label="Choose a logbook" options={Object.values(logbooks).map(book=>book.label)} value={logbooks[logbook].label} change={value=>setLogbook((Object.keys(logbooks) as Logbook[]).find(key=>logbooks[key].label===value)||'incidents')}/></div>
      <div aria-live="polite" className="dashboard-visually-hidden">{logbooks[logbook].label}: {recent.length} recent {recent.length===1?'record':'records'}</div>
      {recent.length?<>
        <div className="dashboard-logbook-columns" aria-hidden="true"><span>Date and time</span><span>Record</span><span>Location</span><span>Current status</span><span/></div>
        <ul className="dashboard-logbook-entries" aria-label={`Recent ${logbooks[logbook].label.toLowerCase()} records`}>{recent.map(entry=><li key={entry.id}>
          <time dateTime={'entryAt' in entry&&typeof entry.entryAt==='string'?entry.entryAt:undefined}><span>{entry.date?formatReportDate(entry.date):'Date not recorded'}</span><small>{entry.time}</small></time>
          <div className="dashboard-record-name"><strong>{entry.title}</strong><small>{entry.id}</small></div>
          <span className="dashboard-record-location">{entry.location}</span>
          <span className="dashboard-record-status"><Badge value={entry.status}/></span>
          <Link className="dashboard-record-link" to={dashboardHref(logbooks[logbook].path,{view:'all',record:entry.id})} aria-label={`View record ${entry.id}`}>View record <ArrowRight size={15} aria-hidden="true"/></Link>
        </li>)}</ul>
      </>:<div className="dashboard-logbook-empty"><strong>No {logbooks[logbook].label.toLowerCase()} records yet.</strong><p>New records will appear here when they are added to the logbook.</p></div>}
    </section>
  </div>
}
