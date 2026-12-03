import { useState } from 'react'
import { ArrowRight, CalendarDays, DoorOpen, FileText, PackagePlus, PackageSearch, ShieldAlert, UsersRound } from 'lucide-react'
import { Link } from 'react-router'
import { useDemo } from '../../app/store'
import { useCampusMinute } from '../../shared/hooks/useCampusDate'
import { Badge, Heading, Panel, Segments } from '../../shared/ui/ui'
import { canAccessPath, hasPermission } from '../auth/auth-data'
import { newWeeklySchedulePath, weeklyDraftPath, weeklySchedulePath } from '../personnel/WeeklyDutySchedule'
import { weeklyEditable, weeklyStatus } from '../personnel/weekly-draft'
import { finalizedDutyCounts } from '../personnel/deployment'
import { formatReportDate } from '../reporting/reporting'
import { campusDateTime, recordedInstant } from '../visitors/visitor-data'
import { dashboardHref } from './dashboard-data'
import { getOfficerDashboard } from './officer-dashboard-data'
import './dashboard.css'

const number=new Intl.NumberFormat('en-US')

export default function OfficerDashboard(){
  const db=useDemo(),{date:today,time,at:now}=useCampusMinute(),user=db.currentUser
  const [activityTab,setActivityTab]=useState<'Operations'|'My Actions'>('Operations')
  const windows=db.getEffectiveDuties(today,today)
  const coverage={
    today:finalizedDutyCounts(windows,db.people),
    now:finalizedDutyCounts(windows.filter(row=>row.startAt<=now&&now<row.endAt),db.people),
  }
  const overview=getOfficerDashboard(db,today),draft=overview.draft
  const savedAt=recordedInstant(draft?.record.updatedAt)
  const draftSaved=Number.isFinite(savedAt)?campusDateTime(new Date(savedAt)):undefined
  const gatePath='/visitors',itemsPath='/lost-found',personnelPath='/personnel'
  const canMonitor=hasPermission(user,'visitors.monitor')
  const canReviewItems=canAccessPath(user,itemsPath)
  const canViewPeople=canAccessPath(user,personnelPath)
  const canViewDrafts=canAccessPath(user,weeklySchedulePath)
  const activeHref=dashboardHref(personnelPath,{status:'Active'})
  const custodyHref=dashboardHref(itemsPath,{view:'awaiting-return'})

  const cards=[
    ...(canMonitor?[{
      key:'inside',label:'Visitors Inside',value:overview.visitors.inside,
      note:'Across both gates · all dates',action:'Monitor gates',icon:DoorOpen,color:'blue',
      href:dashboardHref(gatePath,{period:'All',status:'Inside',outcome:'Entered'}),
    }]:[]),
    ...(canReviewItems?[{
      key:'custody',label:'Items in Custody',value:overview.custody,
      note:`${number.format(overview.pending)} pending verification`,action:'Review items',icon:PackageSearch,
      color:overview.pending>0?'amber':'blue',href:custodyHref,
    }]:[]),
    ...(canViewDrafts?[{
      key:'on-duty',label:'Guards Scheduled Now',value:coverage.now.staff,
      note:`Scheduled as of ${time} · Attendance unverified`,action:'Open duty schedule',icon:UsersRound,color:'teal',
      href:dashboardHref(weeklySchedulePath,{date:today,time}),
    }]:[]),
    ...(canViewPeople?[{
      key:'personnel',label:'Active Personnel',value:overview.active,
      note:`${number.format(overview.totalPeople)} total in directory`,action:'View directory',icon:UsersRound,color:'blue',
      href:activeHref,
    }]:[]),
  ]

  const actions=[
    {allowed:canAccessPath(user,'/my-incidents'),label:'Report Incident',note:'Submit an initial incident report',icon:ShieldAlert,href:dashboardHref('/my-incidents',{action:'new'})},
    {allowed:hasPermission(user,'lostFound.record'),label:'Record Lost or Found Item',note:'Add an item to the logbook',icon:PackagePlus,href:dashboardHref(itemsPath,{action:'new'})},
    {allowed:canAccessPath(user,newWeeklySchedulePath),label:'Open Duty Schedule',note:'Prepare or review weekly duty drafts',icon:CalendarDays,href:dashboardHref(weeklySchedulePath)},
    {allowed:canMonitor,label:'Monitor Gates',note:'View read-only gate activity',icon:DoorOpen,href:dashboardHref(gatePath)},
    {allowed:canAccessPath(user,'/incident-reports'),label:'Prepare Formal Reports',note:'Open assigned incident reports',icon:FileText,href:dashboardHref('/incident-reports')},
  ].filter(action=>action.allowed)

  const recent=overview.recent.filter(row=>canAccessPath(user,row.path))
  const myActions=db.operationalActivity.slice(0,5)

  return <div className="dashboard-page officer-dashboard">
    <Heading title="Detachment Officer Dashboard" subtitle="Monitor gate activity, review items in custody, and prepare weekly duty schedules."/>
    <div className="dashboard-date"><CalendarDays size={17} aria-hidden="true"/><strong>{formatReportDate(today,{weekday:'long',month:'long',day:'numeric',year:'numeric'})}</strong><span>Asia/Manila</span></div>
    {db.finalizedUnavailable&&<p className="callout amber">A finalized schedule snapshot is unavailable. Its duties are excluded.</p>}

    <section className="summaries dashboard-summaries" aria-label="Operational overview">
      {cards.map(card=><Link to={card.href} className={`panel summary dashboard-kpi dashboard-${card.color}`} key={card.key} data-metric={card.key}>
        <div className="dashboard-kpi-heading"><h2>{card.label}</h2><card.icon size={20} aria-hidden="true"/></div>
        <strong>{number.format(card.value)}</strong><p>{card.note}</p>
        <span className="dashboard-kpi-action">{card.action}<ArrowRight size={15} aria-hidden="true"/></span>
      </Link>)}
    </section>

    <div className="dashboard-work-grid">
      <div className="officer-left-stack">
        {canMonitor&&<Panel title="Gate Monitoring" action={<Link className="dashboard-view-all" to={dashboardHref(gatePath)}>Monitor gates <ArrowRight size={15} aria-hidden="true"/></Link>}>
          <div className="officer-panel-body">
            <table className="officer-gate-summary">
              <thead><tr><th scope="col">Gate</th><th scope="col">Inside</th><th scope="col">Entries Today</th></tr></thead>
              <tbody>{overview.gates.map(({gate,inside,entries})=><tr key={gate}>
                <th scope="row"><Link className="dashboard-view-all" to={dashboardHref(gatePath,{gate:gate.split(' (')[0],period:'All'})}>{gate}</Link></th>
                <td>{inside}</td><td>{entries}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </Panel>}

        {canViewDrafts&&<Panel title="Weekly Duty Schedules" className="officer-draft-summary"
          action={<Link className="dashboard-view-all" to={dashboardHref(weeklySchedulePath)}>View schedules <ArrowRight size={15} aria-hidden="true"/></Link>}>
          <div className="officer-panel-body officer-schedule-body">
            <div className="officer-coverage-strip" aria-label="Today's scheduled coverage">
              <div className="officer-coverage-stat">
                <span>Scheduled today</span>
                <strong>{number.format(coverage.today.staff)}</strong>
              </div>
              <div className="officer-coverage-stat">
                <span>Vacant today</span>
                <strong className={coverage.today.vacant>0?'is-warning':undefined}>{number.format(coverage.today.vacant)}</strong>
              </div>
              {coverage.today.unavailable>0&&<div className="officer-coverage-stat">
                <span>Unavailable</span>
                <strong className="is-danger">{number.format(coverage.today.unavailable)}</strong>
              </div>}
            </div>
            {draft?(()=>{
              const total=draft.record.duties.length
              const pct=total?Math.round((draft.assigned/total)*100):0
              return <div className="officer-draft-card">
                <div className="officer-draft-header">
                  <div className="officer-draft-meta">
                    <div className="officer-draft-period">
                      <h3>{formatReportDate(draft.record.start)} &ndash; {formatReportDate(draft.record.end)}</h3>
                      <Badge value={weeklyStatus(draft.record)}/>
                    </div>
                    <p className="muted">{draft.current?'Current coverage period':'Next coverage period'}{draftSaved&&` · Saved ${formatReportDate(draftSaved.date)} at ${draftSaved.time}`}</p>
                  </div>
                  {canAccessPath(user,weeklyDraftPath+draft.record.id)&&<Link className="officer-draft-action" to={dashboardHref(weeklyDraftPath+draft.record.id)}>{weeklyEditable(draft.record)?'Edit Schedule':'Preview Schedule'} <ArrowRight size={15} aria-hidden="true"/></Link>}
                </div>
                <div className="officer-draft-progress">
                  <div className="officer-draft-progress-labels">
                    <span><strong>{draft.assigned} of {total}</strong> duties assigned</span>
                    <span className="muted">{draft.vacant} vacant ({pct}%)</span>
                  </div>
                  <div className="officer-draft-bar" role="progressbar" aria-valuenow={draft.assigned} aria-valuemin={0} aria-valuemax={total} aria-label="Assigned weekly duties">
                    <span style={{width:`${pct}%`}}/>
                  </div>
                </div>
                {draft.unavailable>0&&<p className="callout amber">{draft.unavailable} {draft.unavailable===1?'duty has':'duties have'} inactive or unavailable personnel.</p>}
              </div>
            })():<div className="officer-draft-empty"><p className="muted">No unfinalized draft covers the current or upcoming period.</p></div>}
          </div>
        </Panel>}
      </div>

      {actions.length>0&&<section className="panel dashboard-quick-actions" aria-labelledby="officer-actions-title">
        <header className="dashboard-section-heading"><div><h2 id="officer-actions-title">Quick actions</h2><p>Start a common task</p></div></header>
        <ul>{actions.map(({label,note,icon:Icon,href})=><li key={label}>
          <Link to={href}><Icon size={20} aria-hidden="true"/><span><strong>{label}</strong><small>{note}</small></span><ArrowRight size={16} aria-hidden="true"/></Link>
        </li>)}</ul>
      </section>}
    </div>

    <section className="panel dashboard-logbook" aria-labelledby="officer-activity-title">
      <header className="dashboard-section-heading">
        <div>
          <h2 id="officer-activity-title">Recent Activity</h2>
          <p>{activityTab==='Operations'?'Latest gate monitoring and Lost & Found records':'Recent actions recorded under your account'}</p>
        </div>
      </header>
      <div className="dashboard-logbook-controls">
        <Segments label="Choose recent activity view" options={['Operations','My Actions']} value={activityTab} change={value=>setActivityTab(value as 'Operations'|'My Actions')}/>
      </div>
      {activityTab==='Operations'?(recent.length>0?<>
        <div className="dashboard-logbook-columns" aria-hidden="true"><span>Recorded</span><span>Reference</span><span>Source</span><span>Status</span><span>Action</span></div>
        <ul className="dashboard-logbook-entries" aria-label="Recent operations">{recent.map(row=><li key={row.path+row.id}>
          <time dateTime={row.at??row.date}><span>{formatReportDate(row.date)}</span>{row.time&&<small>{row.time}</small>}</time>
          <span className="dashboard-record-name"><strong>{row.id}</strong></span>
          <span className="dashboard-record-location">{row.source}</span>
          <span className="dashboard-record-status"><Badge value={row.status}/></span>
          <Link className="dashboard-record-link" to={dashboardHref(row.path,{period:'All',record:row.id})} aria-label={`View record ${row.id}`}>View record <ArrowRight size={15} aria-hidden="true"/></Link>
        </li>)}</ul>
      </>:<div className="dashboard-logbook-empty"><strong>No recent operations yet.</strong><p>Gate monitoring and Lost &amp; Found activity will appear here.</p></div>)
      :(myActions.length>0?<ul className="dashboard-logbook-entries" aria-label="My recent actions">{myActions.map(row=><li key={row.id}>
        <time dateTime={row.at}><span>{row.date?formatReportDate(row.date):'Date not recorded'}</span>{row.time&&<small>{row.time}</small>}</time>
        <span className="dashboard-record-name"><strong>{row.event}</strong>{row.reference&&<small>{row.reference}</small>}</span>
        <span className="dashboard-record-location"/>
        <span className="dashboard-record-status"/>
        {row.href?<Link className="dashboard-record-link" to={row.href}>View record <ArrowRight size={15} aria-hidden="true"/></Link>:<span/>}
      </li>)}</ul>:<div className="dashboard-logbook-empty"><strong>No recent actions yet.</strong><p>Actions recorded under your account will appear here.</p></div>)}
    </section>
  </div>
}
