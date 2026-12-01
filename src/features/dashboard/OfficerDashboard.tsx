import { ArrowRight, CalendarDays, DoorOpen, PackagePlus, UsersRound } from 'lucide-react'
import { Link } from 'react-router'
import { useDemo } from '../../app/store'
import { useCampusMinute } from '../../shared/hooks/useCampusDate'
import { Badge, Heading, Panel, Stats } from '../../shared/ui/ui'
import { canAccessPath, hasPermission } from '../auth/auth-data'
import { newWeeklySchedulePath, weeklyDraftPath, weeklySchedulePath } from '../personnel/WeeklyDutySchedule'
import { weeklyEditable,weeklyStatus } from '../personnel/weekly-draft'
import { finalizedDutyCounts } from '../personnel/deployment'
import { formatReportDate } from '../reporting/reporting'
import { campusDateTime, recordedInstant } from '../visitors/visitor-data'
import { dashboardHref } from './dashboard-data'
import { getOfficerDashboard } from './officer-dashboard-data'
import './dashboard.css'

export default function OfficerDashboard(){
  const db=useDemo(),{date:today,time,at:now}=useCampusMinute(),user=db.currentUser
  const windows=db.getEffectiveDuties(today,today)
  const coverage={today:finalizedDutyCounts(windows,db.people),
    now:finalizedDutyCounts(windows.filter(row=>row.startAt<=now&&now<row.endAt),db.people)}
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
  const actions=[
    {allowed:canAccessPath(user,'/my-incidents'),label:'Report incident',icon:PackagePlus,href:dashboardHref('/my-incidents',{action:'new'})},
    {allowed:canAccessPath(user,'/my-incidents'),label:'My incident reports',icon:PackagePlus,href:dashboardHref('/my-incidents')},
    {allowed:canMonitor,label:'Monitor gates',icon:DoorOpen,href:dashboardHref(gatePath)},
    {allowed:hasPermission(user,'lostFound.record'),label:'Record an item',icon:PackagePlus,href:dashboardHref(itemsPath,{action:'new'})},
    {allowed:canViewPeople,label:'View active personnel',icon:UsersRound,href:activeHref},
    {allowed:canAccessPath(user,newWeeklySchedulePath),label:'Create weekly draft',icon:CalendarDays,href:dashboardHref(newWeeklySchedulePath)},
    {allowed:canAccessPath(user,'/incident-reports'),label:'Prepare Reports',icon:CalendarDays,href:dashboardHref('/incident-reports')},
  ].filter(action=>action.allowed)
  const recent=overview.recent.filter(row=>canAccessPath(user,row.path))

  return <div className="dashboard-page officer-dashboard">
    <Heading title="Detachment Officer Dashboard" subtitle="Monitor gate activity, review items in custody, and prepare weekly duty drafts."/>
    <Stats title="Operational overview" metadata={`${formatReportDate(today)} · Asia/Manila`} rows={[
      ...(canMonitor?[{label:'Currently Inside',value:overview.visitors.inside,note:'Recorded visitors across both gates, including earlier entries',href:dashboardHref(gatePath,{period:'All',status:'Inside',outcome:'Entered'}),action:'View visitors inside'}]:[]),
      ...(canReviewItems?[
        {label:'Items in Custody',value:overview.custody,note:'Found items currently held by the Security Office',href:custodyHref,action:'Review items in custody'},
        {label:'Pending Ownership Verification',value:overview.pending,note:'Found items in custody awaiting verification'},
      ]:[]),
      ...(canViewPeople?[{label:'Active Personnel',value:overview.active,note:`${overview.totalPeople} total in the personnel directory`,href:activeHref,action:'View directory'}]:[]),
    ]}/>

    <div className="dashboard-work-grid">
      <div>
        {canViewDrafts&&<Panel title="Effective duty coverage">
          <div className="officer-panel-body">
            <p><strong>{coverage.today.staff}</strong> Scheduled Today · <strong>{coverage.now.staff}</strong> Currently on Duty</p>
            <p className="muted">Finalized duties and approved temporary moves · {time} (Manila) · Attendance unverified</p>
            <p>Coverage windows today · {coverage.today.vacant} vacant · {coverage.today.unavailable} unavailable</p>
            {db.finalizedUnavailable&&<p className="callout amber">A finalized snapshot is unavailable. Its duties are excluded.</p>}
          </div>
        </Panel>}
        {canMonitor&&<Panel title="Gate monitoring">
          <div className="officer-panel-body">
            <table className="officer-gate-summary">
              <thead><tr><th scope="col">Gate</th><th scope="col">Inside</th><th scope="col">Entries today</th><th scope="col">Denied today</th></tr></thead>
              <tbody>{overview.gates.map(({gate,inside,entries,denied})=><tr key={gate}>
                <th scope="row"><Link className="dashboard-view-all" to={dashboardHref(gatePath,{gate:gate.split(' (')[0],period:'All'})}>{gate}</Link></th>
                <td>{inside}</td><td>{entries}</td><td>{denied}</td>
              </tr>)}</tbody>
            </table>
            {!overview.visitors.inside&&!overview.visitors.entries&&!overview.visitors.denied&&<p className="muted">No visitors recorded inside and no gate entries or denials today.</p>}
          </div>
        </Panel>}
        {canViewDrafts&&<Panel title="Weekly duty schedules" className="officer-draft-summary"
          action={<Link className="dashboard-view-all" to={dashboardHref(weeklySchedulePath)}>View schedules <ArrowRight size={15} aria-hidden="true"/></Link>}>
          <div className="officer-panel-body">
            <p className="muted">{overview.draftCount} unfinalized {overview.draftCount===1?'schedule':'schedules'}</p>
            {draft?<div className="officer-draft-detail">
              <div className="officer-draft-period"><h3>{formatReportDate(draft.record.start)} &ndash; {formatReportDate(draft.record.end)}</h3><Badge value={weeklyStatus(draft.record)}/></div>
              <p className="muted">{draft.current?'Current coverage period':'Next coverage period'} · {draftSaved?`Saved ${formatReportDate(draftSaved.date)} at ${draftSaved.time} (Manila)`:'Save time not recorded'}</p>
              <p><strong>{draft.assigned} of {draft.record.duties.length} duties assigned</strong> · {draft.vacant} vacant</p>
              {draft.unavailable>0&&<p className="callout amber">{draft.unavailable} {draft.unavailable===1?'duty has':'duties have'} inactive or unavailable personnel.</p>}
              {canAccessPath(user,weeklyDraftPath+draft.record.id)&&<Link className="dashboard-view-all" to={dashboardHref(weeklyDraftPath+draft.record.id)}>{weeklyEditable(draft.record)?'Edit Schedule':'Preview Schedule'} <ArrowRight size={15} aria-hidden="true"/></Link>}
            </div>:<p>No unfinalized schedule covers the current or an upcoming period.</p>}
          </div>
        </Panel>}
      </div>
      {actions.length>0&&<section className="panel dashboard-quick-actions" aria-labelledby="officer-actions-title">
        <header className="dashboard-section-heading"><h2 id="officer-actions-title">Quick actions</h2></header>
        <ul>{actions.map(({label,icon:Icon,href})=><li key={label}>
          <Link to={href}><Icon size={19} aria-hidden="true"/><strong>{label}</strong><ArrowRight size={16} aria-hidden="true"/></Link>
        </li>)}</ul>
      </section>}
    </div>

    <section className="panel dashboard-logbook" aria-labelledby="officer-recent-title">
      <header className="dashboard-section-heading"><div><h2 id="officer-recent-title">Recent operations</h2><p>Latest gate activity and Lost &amp; Found reports</p></div></header>
      {recent.length>0?<><div className="dashboard-logbook-columns" aria-hidden="true"><span>Recorded</span><span>Reference</span><span>Source</span><span>Status</span><span>Action</span></div>
        <ul className="dashboard-logbook-entries">{recent.map(row=><li key={row.path+row.id}>
          <time dateTime={row.at??row.date}>{formatReportDate(row.date)} {row.time&&<small>{row.time}</small>}</time>
          <span className="dashboard-record-name"><strong>{row.id}</strong></span>
          <span className="dashboard-record-location">{row.source}</span>
          <span className="dashboard-record-status"><Badge value={row.status}/></span>
          <Link className="dashboard-record-link" to={dashboardHref(row.path,{period:'All',record:row.id})} aria-label={`View record ${row.id}`}>View record <ArrowRight size={15} aria-hidden="true"/></Link>
        </li>)}</ul></>:<p className="dashboard-logbook-empty">No gate activity or Lost &amp; Found reports recorded yet.</p>}
    </section>
    <Panel title="My Recent Actions">
      {db.operationalActivity.length?<ul className="dashboard-logbook-entries" aria-label="My recent actions">
        {db.operationalActivity.slice(0,5).map(row=><li key={row.id}>
          <time dateTime={row.at}>{row.date?formatReportDate(row.date):'Date not recorded'}{row.time&&<small>{row.time} (Manila)</small>}</time>
          <span className="dashboard-record-name"><strong>{row.event}</strong><small>{row.reference}</small></span>
          {row.href&&<Link className="dashboard-record-link" to={row.href}>View record <ArrowRight size={16} aria-hidden="true"/></Link>}
        </li>)}
      </ul>:<p className="dashboard-logbook-empty">No actions recorded under your account yet.</p>}
    </Panel>
  </div>
}
