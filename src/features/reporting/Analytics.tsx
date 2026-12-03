import { useState } from 'react'
import { BarChart3, Clock, Info, MapPin, PackageCheck, TrendingUp } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useDemo } from '../../app/store'
import { useCampusMinute } from '../../shared/hooks/useCampusDate'
import { canAccessPath } from '../auth/auth-data'
import { reportsAnalyticsTabs } from '../../app/navigation'
import { Field, Heading, Panel, Segments, Select, Tabs } from '../../shared/ui/ui'
import { analyticsPeriods, resolveAnalyticsRange } from './reporting'
import {
  clampAnalyticsRange,
  computeIncidentAnalytics,
  computeLostFoundAnalytics,
  computeVisitorAnalytics,
  formatDuration,
  formatHourLabel,
  formatHourRange,
  rangeSummaryLabel,
} from './analytics-data'
import type { AgingBucketRow } from './analytics-data'
import './analytics.css'

const number=new Intl.NumberFormat('en-US')
const analyticsScopes=['All Areas','Visitor Traffic','Incident Patterns','Lost & Found'] as const
type AnalyticsScope=typeof analyticsScopes[number]

const tick={fontSize:12,fill:'#475569'}
const tooltipStyle={borderRadius:8,border:'1px solid #cbd5e1',fontSize:13,color:'#142d4e',maxWidth:280,whiteSpace:'normal' as const}

function countScale(values:number[]){
  const maximum=Math.max(1,...values),step=Math.max(1,Math.ceil(maximum/4)),top=Math.ceil(maximum/step)*step
  return {top,ticks:Array.from({length:top/step+1},(_,i)=>i*step)}
}

function InfoHint({label}:{label:string}){
  return <span className="analytics-info-hint" title={label} aria-label={label} tabIndex={0}><Info size={15} aria-hidden="true"/></span>
}

function EmptyState({label,detail,icon}:{label:string;detail?:string;icon:'bars'|'trend'|'map'|'clock'|'package'}){
  const Icon=icon==='trend'?TrendingUp:icon==='map'?MapPin:icon==='clock'?Clock:icon==='package'?PackageCheck:BarChart3
  return <div className="analytics-empty"><Icon size={22} aria-hidden="true"/><strong>{label}</strong>{detail&&<span>{detail}</span>}</div>
}

function AgingBreakdown({rows,total,emptyLabel}:{rows:AgingBucketRow[];total:number;emptyLabel:string}){
  if(!total)return <p className="analytics-inline-meta">{emptyLabel}</p>
  const max=Math.max(1,...rows.map(r=>r.count))
  return <ul className="analytics-aging-list">
    {rows.map(row=><li key={row.key} className={`analytics-aging-row is-${row.tone}`}>
      <div className="analytics-aging-meta">
        <span>{row.label}</span>
        <strong>{number.format(row.count)}</strong>
      </div>
      <div className="analytics-bar-track" aria-hidden="true">
        <div className="analytics-bar-fill" style={{width:row.count?`${Math.max(4,(row.count/max)*100)}%`:'0%'}}/>
      </div>
    </li>)}
  </ul>
}

function ReturnRateRing({pct,smallSample,returned,total}:{pct:number|null;smallSample:boolean;returned:number;total:number}){
  const radius=44,circumference=2*Math.PI*radius
  const progress=pct!==null?circumference*(1-pct/100):circumference
  return <div className="analytics-ring" role="img" aria-label={total?`Found-item return rate: ${returned} of ${total} returned${pct!==null?` (${pct}%)`:''}`:'No found items in this period'}>
    <svg viewBox="0 0 112 112" width="112" height="112" aria-hidden="true">
      <circle cx="56" cy="56" r={radius} className="analytics-ring-track"/>
      {pct!==null&&pct>0&&<circle cx="56" cy="56" r={radius} className="analytics-ring-fill"
        strokeDasharray={circumference} strokeDashoffset={progress} transform="rotate(-90 56 56)"/>}
    </svg>
    <div className="analytics-ring-center">
      <strong>{total===0?'—':smallSample?`${returned}/${total}`:`${pct}%`}</strong>
      <span>{smallSample?'Returned':'Return rate'}</span>
    </div>
  </div>
}

export default function Analytics(){
  const db=useDemo()
  const {date:today,at:nowMs}=useCampusMinute()
  const [period,setPeriod]=useState('Last 30 Days')
  const [scope,setScope]=useState<AnalyticsScope>('All Areas')
  const [from,setFrom]=useState(today)
  const [to,setTo]=useState(today)
  const [showData,setShowData]=useState(false)

  const requestedRange=resolveAnalyticsRange(period,to,from)
  const clamped=clampAnalyticsRange(requestedRange,today)
  const effectiveRange=clamped?.effective??null

  const visitor=computeVisitorAnalytics(db.visits,effectiveRange,period)
  const incident=computeIncidentAnalytics(db.incidents,db.incidentCases,effectiveRange,period,nowMs)
  const lostFound=computeLostFoundAnalytics(db.items,effectiveRange,nowMs)

  const showVisitors=scope==='All Areas'||scope==='Visitor Traffic'
  const showIncidents=scope==='All Areas'||scope==='Incident Patterns'
  const showLostFound=scope==='All Areas'||scope==='Lost & Found'

  const reset=()=>{setPeriod('Last 30 Days');setScope('All Areas');setFrom(today);setTo(today)}
  const isDefault=period==='Last 30 Days'&&scope==='All Areas'&&to===today
  const changePeriod=(value:string)=>{
    if(value==='Custom'&&effectiveRange){setFrom(effectiveRange.from);setTo(effectiveRange.to)}
    else if(value==='This Month'&&!to){setTo(today)}
    setPeriod(value)
  }

  const hourlyScale=countScale(visitor.hourly.map(r=>r.total))
  const visitorTrendScale=countScale(visitor.trend.flatMap(r=>[r.gate1,r.gate2]))
  const incidentTrendScale=countScale(incident.trend.map(r=>r.count))
  const maxLocationCount=Math.max(1,...incident.locations.map(r=>r.count))

  return <div className="analytics-page">
    <Heading title="Security Analytics" subtitle="Operational patterns, resolution performance, and custody insights for management decision support."/>
    <Tabs rows={reportsAnalyticsTabs.filter(tab=>canAccessPath(db.currentUser,tab.to))}/>

    <section className="panel analytics-filters" aria-label="Analytics filters">
      <div className="analytics-presets">
        <span className="analytics-field-label">Reporting period</span>
        <Segments label="Analytics reporting period" options={analyticsPeriods} value={period} change={changePeriod}/>
      </div>
      <div className="analytics-filter-controls">
        {period==='Custom'&&<Field label="From"><input aria-label="Analytics start date" type="date" value={from} max={to||today} required onChange={e=>setFrom(e.target.value)}/></Field>}
        {period==='This Month'
          ?<Field label="Month"><input aria-label="Analytics month" type="month" value={to.slice(0,7)} max={today.slice(0,7)} required onChange={e=>setTo(e.target.value?`${e.target.value}-01`:'')}/></Field>
          :<Field label={period==='Custom'?'To':period==='This Year'?'Date in year':period==='Today'?'Selected date':'Period ending'}>
            <input aria-label="Analytics end date" type="date" value={to} min={period==='Custom'?from:undefined} max={today} required onChange={e=>setTo(e.target.value)}/>
          </Field>}
        <Field label="Focus area"><Select label="Analytics focus area" value={scope} change={value=>setScope(value as AnalyticsScope)} options={[...analyticsScopes]}/></Field>
        <button type="button" className="outline" disabled={isDefault} onClick={reset}>Reset Filters</button>
      </div>
      {clamped
        ?<div className="analytics-active-range" aria-live="polite">
            <strong>{rangeSummaryLabel(clamped)}</strong>
            <span>{scope!=='All Areas'?`${scope} · `:''}Asia/Manila{clamped.clampedToToday?' · Future dates excluded':''}</span>
          </div>
        :<p className="analytics-range-error" role="alert">Choose valid dates. The start date must be on or before the end date.</p>}
    </section>

    {clamped?.isFutureOnly&&<section className="panel analytics-future-notice" role="status">
      <EmptyState icon="clock" label="Selected period is in the future" detail="Analytics only evaluates recorded historical and current-day transactions. Choose a period on or before today."/>
    </section>}

    {effectiveRange&&<>
      <section className="analytics-highlights" aria-label="Key analytical indicators">
        {showVisitors&&<article className="panel analytics-highlight">
          <span className="analytics-highlight-label">Peak Visitor Hour</span>
          <strong>{visitor.peakHour!==null?formatHourRange(visitor.peakHour):'No data'}</strong>
          <p>{visitor.peakHour!==null?`${number.format(visitor.peakCount)} ${visitor.peakCount===1?'entry':'entries'}${visitor.peakTies>1?` (+${visitor.peakTies-1} tied)`:''} in period`:'No timed visitor entries recorded'}</p>
        </article>}
        {showVisitors&&<article className="panel analytics-highlight">
          <span className="analytics-highlight-label">Primary Gate Load</span>
          <strong>{visitor.busiestGate?visitor.busiestGate.shortLabel:visitor.gatesTied?'Even split':'No data'}</strong>
          <p>{visitor.total>0
            ?`${visitor.gates[0].shortLabel}: ${number.format(visitor.gates[0].count)} · ${visitor.gates[1].shortLabel}: ${number.format(visitor.gates[1].count)}`
            :'No gate entries recorded'}</p>
        </article>}
        {showIncidents&&<article className="panel analytics-highlight">
          <span className="analytics-highlight-label">Median Incident Resolution</span>
          <strong>{incident.medianResolutionMs!==null?formatDuration(incident.medianResolutionMs):'Insufficient data'}</strong>
          <p>{incident.resolutionSampleSize>0
            ?`Based on ${number.format(incident.resolutionSampleSize)} resolved ${incident.resolutionSampleSize===1?'case':'cases'}${incident.openOver7Days>0?` · ${incident.openOver7Days} open > 7d`:''}`
            :incident.totalOpenCurrent>0?`${number.format(incident.totalOpenCurrent)} currently open (${incident.openOver7Days} over 7 days)`:'No resolved incidents with timestamps'}</p>
        </article>}
        {showLostFound&&<article className="panel analytics-highlight">
          <span className="analytics-highlight-label">Found-Item Return Rate</span>
          <strong>{lostFound.totalFoundInPeriod===0?'No data':lostFound.smallSample?`${lostFound.returnedInPeriod} of ${lostFound.totalFoundInPeriod}`:`${lostFound.returnRatePct}%`}</strong>
          <p>{lostFound.totalFoundInPeriod>0
            ?`${lostFound.returnedInPeriod} of ${lostFound.totalFoundInPeriod} found items returned${lostFound.medianReleaseMs!==null?` · Median ${formatDuration(lostFound.medianReleaseMs)}`:''}`
            :'No found items recorded in period'}</p>
        </article>}
      </section>

      {showVisitors&&<section className="analytics-section" aria-labelledby="section-visitors">
        <header className="analytics-section-header">
          <div>
            <h2 id="section-visitors">Visitor Traffic Patterns</h2>
            <p>Supports gate staffing allocation and peak-hour deployment decisions across Gate 1 and Gate 2.</p>
          </div>
        </header>

        <div className="analytics-asymmetric-row">
          <Panel title="Peak Visitor Hours" className="analytics-card"
            action={<InfoHint label="Hourly distribution of recorded campus visitor entries (Asia/Manila)."/>}>
            {visitor.total>0&&visitor.peakHour!==null?<>
              <div className="analytics-chart">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={visitor.hourly} accessibilityLayer aria-label="Peak visitor hours bar chart" margin={{top:14,right:14,bottom:6,left:0}}>
                    <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="3 4"/>
                    <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} tickMargin={10}/>
                    <YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} domain={[0,hourlyScale.top]} ticks={hourlyScale.ticks} width={34}/>
                    <Tooltip contentStyle={tooltipStyle} labelFormatter={(_,payload)=>payload[0]?.payload.detail} formatter={value=>[number.format(Number(value)),'Entries']} cursor={{fill:'#f1f5f9'}}/>
                    <Bar dataKey="total" name="Entries" fill="var(--navy)" radius={[6,6,0,0]} maxBarSize={36} isAnimationActive={false}/>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="analytics-inline-meta">
                Peak congestion: <strong>{formatHourRange(visitor.peakHour)}</strong> ({number.format(visitor.peakCount)} {visitor.peakCount===1?'entry':'entries'}{visitor.peakTies>1?` · +${visitor.peakTies-1} tied`:''}).
                {visitor.missingTimeCount>0&&` ${visitor.missingTimeCount} ${visitor.missingTimeCount===1?'record':'records'} excluded due to missing entry time.`}
              </p>
            </>:<EmptyState icon="bars" label="No hourly visitor data" detail="Hourly entry distribution will appear once timed visitor entries exist in this period."/>}
          </Panel>

          <Panel title="Gate 1 vs. Gate 2 Workload" className="analytics-card"
            action={<InfoHint label="Comparison of recorded visitor volume and peak hours between Gate 1 (Main) and Gate 2 (Side)."/>}>
            {visitor.total>0?<div className="analytics-gate-panel">
              <div className="analytics-split-bar" role="img" aria-label={`Gate share: ${visitor.gates.map(g=>`${g.shortLabel} ${g.count}`).join(', ')}`}>
                {visitor.gates.map((gate,i)=>gate.count>0&&<span key={gate.gate} className={`analytics-split-seg is-gate-${i+1}`} style={{width:`${(gate.count/visitor.total)*100}%`}}/>)}
              </div>
              <ul className="analytics-gate-list">
                {visitor.gates.map((gate,i)=><li key={gate.gate} className="analytics-gate-item">
                  <div className="analytics-gate-head">
                    <span className={`analytics-dot is-gate-${i+1}`} aria-hidden="true"/>
                    <strong>{gate.shortLabel}</strong>
                    <span className="analytics-gate-count">
                      <b>{number.format(gate.count)}</b>
                      {visitor.total>=5&&gate.sharePct!==null&&<small> ({gate.sharePct}%)</small>}
                    </span>
                  </div>
                  <p className="analytics-gate-sub">
                    {gate.peakHour!==null?`Busiest hour: ${formatHourLabel(gate.peakHour)} (${number.format(gate.peakCount)} ${gate.peakCount===1?'entry':'entries'})`:'No entries in this period'}
                  </p>
                </li>)}
              </ul>
              {visitor.total<5&&<p className="analytics-small-sample">Share percentages are hidden for small sample sizes (&lt; 5 entries).</p>}
            </div>:<EmptyState icon="bars" label="No gate activity recorded" detail="Gate workload comparison requires recorded entries within the selected period."/>}
          </Panel>
        </div>

        <Panel title={`Visitor Traffic Trend (${visitor.interval==='hour'?'Hourly':visitor.interval==='day'?'Daily':visitor.interval==='week'?'Weekly':'Monthly'})`} className="analytics-card analytics-full-card"
          action={<InfoHint label="Visitor traffic over time split by gate. Future dates are excluded."/>}>
          {visitor.total>0&&visitor.trend.length>0?<>
            <div className="analytics-legend">
              <span><i style={{borderColor:'var(--navy)'}}/>Gate 1 (Main)</span>
              <span><i style={{borderColor:'#0f766e',borderTopStyle:'dashed'}}/>Gate 2 (Side)</span>
            </div>
            <div className="analytics-chart analytics-chart-compact">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart data={visitor.trend} accessibilityLayer aria-label="Visitor traffic trend by gate" margin={{top:12,right:18,bottom:8,left:0}}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="3 4"/>
                  <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} minTickGap={28} interval="preserveStartEnd" tickMargin={10}/>
                  <YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} domain={[0,visitorTrendScale.top]} ticks={visitorTrendScale.ticks} width={34}/>
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(_,payload)=>payload[0]?.payload.detail} formatter={(value,name)=>[number.format(Number(value)),name]} cursor={{stroke:'#94a3b8',strokeDasharray:'3 3'}}/>
                  <Line type="linear" dataKey="gate1" name="Gate 1 (Main)" stroke="var(--navy)" strokeWidth={2.5} dot={{r:2.5,fill:'#fff'}} activeDot={{r:5}} isAnimationActive={false}/>
                  <Line type="linear" dataKey="gate2" name="Gate 2 (Side)" stroke="#0f766e" strokeWidth={2.25} strokeDasharray="6 4" dot={{r:2.5,fill:'#fff'}} activeDot={{r:5}} isAnimationActive={false}/>
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="analytics-axis-caption">Recorded visitor entries per {visitor.interval} · Asia/Manila{clamped?.clampedToToday?' · Clamped at today':''}</p>
          </>:<EmptyState icon="trend" label="No visitor traffic in this period" detail="Try expanding the date range to review daily traffic trends."/>}
        </Panel>
      </section>}

      {showIncidents&&<section className="analytics-section" aria-labelledby="section-incidents">
        <header className="analytics-section-header">
          <div>
            <h2 id="section-incidents">Incident Patterns &amp; Resolution Performance</h2>
            <p>Highlights recurring campus locations, response timeliness, and unresolved backlogs needing supervisory follow-up.</p>
          </div>
        </header>

        <div className="analytics-asymmetric-row">
          <Panel title="Incident Frequency by Location" className="analytics-card"
            action={<InfoHint label="Incident counts grouped by normalized campus location for the selected period."/>}>
            {incident.locations.length>0?<div className="analytics-location-body">
              <ul className="analytics-location-list">
                {incident.locations.map(loc=><li key={loc.name}>
                  <div className="analytics-location-meta">
                    <span>{loc.name}</span>
                    <strong>{number.format(loc.count)}{incident.totalInPeriod>=5&&loc.sharePct!==null&&<small> ({loc.sharePct}%)</small>}</strong>
                  </div>
                  <div className="analytics-bar-track" aria-hidden="true">
                    <div className="analytics-bar-fill is-navy" style={{width:`${(loc.count/maxLocationCount)*100}%`}}/>
                  </div>
                </li>)}
              </ul>
              <p className="analytics-inline-meta">Campus locations are normalized into standard areas for reliable grouping.</p>
            </div>:<EmptyState icon="map" label="No incidents recorded in this period" detail="Location frequency will appear when incidents are logged in the selected date range."/>}
          </Panel>

          <Panel title="Resolution Performance &amp; Open Backlog" className="analytics-card"
            action={<InfoHint label="Median time from submission to 'Incident resolved' case entry, plus current aging of all open incidents."/>}>
            <div className="analytics-perf-body">
              <div className="analytics-metric-pair">
                <div>
                  <span>Median resolution time</span>
                  <strong>{incident.medianResolutionMs!==null?formatDuration(incident.medianResolutionMs):'Insufficient data'}</strong>
                  <small>{incident.resolutionSampleSize>0
                    ?`From ${number.format(incident.resolutionSampleSize)} resolved ${incident.resolutionSampleSize===1?'case':'cases'} in period`
                    :incident.resolvedWithoutTimestamp>0?'Resolved cases lack resolution timestamps':'No resolved cases in this period'}</small>
                </div>
                <div>
                  <span>Open over 7 days</span>
                  <strong className={incident.openOver7Days>0?'is-amber':undefined}>{number.format(incident.openOver7Days)}</strong>
                  <small>{incident.totalOpenCurrent>0
                    ?`${number.format(incident.totalOpenCurrent)} currently open${incident.oldestOpenMs!==null?` · Oldest ${formatDuration(incident.oldestOpenMs)}`:''}`
                    :'No unresolved incidents'}</small>
                </div>
              </div>
              <div className="analytics-subblock">
                <h3>Aging of Unresolved Incidents (Current)</h3>
                <AgingBreakdown rows={incident.openAging} total={incident.totalOpenCurrent} emptyLabel="All recorded incidents are currently resolved."/>
              </div>
            </div>
          </Panel>
        </div>

        <Panel title={`Incident Trend (${incident.interval==='hour'?'Hourly':incident.interval==='day'?'Daily':incident.interval==='week'?'Weekly':'Monthly'})`} className="analytics-card analytics-full-card"
          action={<InfoHint label="Number of incidents reported across the selected period (Asia/Manila). Future dates are excluded."/>}>
          {incident.totalInPeriod>0&&incident.trend.length>0?<>
            <div className="analytics-chart analytics-chart-compact">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart data={incident.trend} accessibilityLayer aria-label="Incident trend over time" margin={{top:12,right:18,bottom:8,left:0}}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="3 4"/>
                  <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} minTickGap={28} interval="preserveStartEnd" tickMargin={10}/>
                  <YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} domain={[0,incidentTrendScale.top]} ticks={incidentTrendScale.ticks} width={34}/>
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(_,payload)=>payload[0]?.payload.detail} formatter={value=>[number.format(Number(value)),'Incidents']} cursor={{stroke:'#94a3b8',strokeDasharray:'3 3'}}/>
                  <Line type="linear" dataKey="count" name="Incidents" stroke="#b45309" strokeWidth={2.5} dot={{r:2.5,fill:'#fff'}} activeDot={{r:5}} isAnimationActive={false}/>
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="analytics-axis-caption">Reported incidents per {incident.interval} · Asia/Manila</p>
          </>:<EmptyState icon="trend" label="No incident trend to display" detail="No incidents were reported within the selected period."/>}
        </Panel>
      </section>}

      {showLostFound&&<section className="analytics-section" aria-labelledby="section-lost-found">
        <header className="analytics-section-header">
          <div>
            <h2 id="section-lost-found">Lost &amp; Found Recovery Performance</h2>
            <p>Evaluates item return effectiveness, turnaround speed to verified release, and prolonged custody exposure.</p>
          </div>
        </header>

        <div className="analytics-asymmetric-row">
          <Panel title="Found-Item Return Performance" className="analytics-card"
            action={<InfoHint label="Return rate and median time from found-item recording to verified physical release for items recorded in this period."/>}>
            {lostFound.totalFoundInPeriod>0?<div className="analytics-recovery-body">
              <div className="analytics-recovery-top">
                <ReturnRateRing pct={lostFound.returnRatePct} smallSample={lostFound.smallSample} returned={lostFound.returnedInPeriod} total={lostFound.totalFoundInPeriod}/>
                <dl className="analytics-recovery-stats">
                  <div><dt>Found items (period)</dt><dd>{number.format(lostFound.totalFoundInPeriod)}</dd></div>
                  <div><dt>Returned to owner</dt><dd>{number.format(lostFound.returnedInPeriod)}</dd></div>
                  <div><dt>Awaiting claim</dt><dd>{number.format(lostFound.awaitingClaimInPeriod)}</dd></div>
                  <div><dt>Median time to release</dt><dd>{lostFound.medianReleaseMs!==null?formatDuration(lostFound.medianReleaseMs):'Insufficient data'}</dd></div>
                </dl>
              </div>
              <p className="analytics-inline-meta">
                {lostFound.releaseSampleSize>0
                  ?`Median release duration computed from ${number.format(lostFound.releaseSampleSize)} verified ${lostFound.releaseSampleSize===1?'release':'releases'}.`
                  :'No verified releases with timestamps in this period.'}
                {lostFound.smallSample?' Small sample (< 5 found items): shown as count ratio to avoid misleading percentages.':''}
              </p>
            </div>:<EmptyState icon="package" label="No found items in this period" detail="Found-item return rate and release turnaround require found-item records within the selected dates."/>}
          </Panel>

          <Panel title="Aging of Unclaimed Found Items" className="analytics-card"
            action={<InfoHint label="Current custody duration of all found items still awaiting claim, measured from recording time to now."/>}>
            <div className="analytics-perf-body">
              <div className="analytics-metric-pair">
                <div>
                  <span>Currently unclaimed</span>
                  <strong>{number.format(lostFound.totalUnclaimedCurrent)}</strong>
                  <small>{lostFound.oldestUnclaimedMs!==null?`Oldest in custody: ${formatDuration(lostFound.oldestUnclaimedMs)}`:'No items currently in custody'}</small>
                </div>
                <div>
                  <span>In custody over 14 days</span>
                  <strong className={lostFound.unclaimedOver14Days>0?'is-amber':undefined}>{number.format(lostFound.unclaimedOver14Days)}</strong>
                  <small>Review for prolonged custody follow-up</small>
                </div>
              </div>
              <div className="analytics-subblock">
                <h3>Custody Duration Breakdown (Current)</h3>
                <AgingBreakdown rows={lostFound.unclaimedAging} total={lostFound.totalUnclaimedCurrent} emptyLabel="No unclaimed found items are currently held in custody."/>
              </div>
            </div>
          </Panel>
        </div>
      </section>}

      <details className="panel analytics-data" open={showData} onToggle={e=>setShowData(e.currentTarget.open)}>
        <summary>Underlying Data Tables <span>View exact figures for audit and accessibility</span></summary>
        {showData&&<div className="analytics-table-content">
          <p>All metrics are computed directly from recorded CampusGuard transactions in Asia/Manila time. Future dates are excluded.</p>

          {showVisitors&&visitor.total>0&&<div className="analytics-table-scroll" role="region" aria-label="Hourly visitor distribution" tabIndex={0}>
            <table>
              <caption>Hourly Visitor Distribution · {rangeSummaryLabel(clamped!)}</caption>
              <thead><tr><th scope="col">Hour (Asia/Manila)</th><th scope="col">Gate 1 (Main)</th><th scope="col">Gate 2 (Side)</th><th scope="col">Total Entries</th></tr></thead>
              <tbody>{visitor.hourly.map(row=><tr key={row.hour}><th scope="row">{row.detail}</th><td>{number.format(row.gate1)}</td><td>{number.format(row.gate2)}</td><td>{number.format(row.total)}</td></tr>)}</tbody>
              <tfoot><tr><th scope="row">Total timed entries</th><td>{number.format(visitor.gates[0].count)}</td><td>{number.format(visitor.gates[1].count)}</td><td>{number.format(visitor.total-visitor.missingTimeCount)}</td></tr></tfoot>
            </table>
          </div>}

          {showIncidents&&incident.locations.length>0&&<div className="analytics-table-scroll" role="region" aria-label="Incident frequency by location" tabIndex={0}>
            <table>
              <caption>Incident Frequency by Normalized Location · {rangeSummaryLabel(clamped!)}</caption>
              <thead><tr><th scope="col">Campus Area</th><th scope="col">Incidents</th><th scope="col">Share</th></tr></thead>
              <tbody>{incident.locations.map(loc=><tr key={loc.name}><th scope="row">{loc.name}</th><td>{number.format(loc.count)}</td><td>{incident.totalInPeriod>=5&&loc.sharePct!==null?`${loc.sharePct}%`:'—'}</td></tr>)}</tbody>
              <tfoot><tr><th scope="row">Total</th><td>{number.format(incident.totalInPeriod)}</td><td>{incident.totalInPeriod>=5?'100%':'—'}</td></tr></tfoot>
            </table>
          </div>}

          {showLostFound&&<div className="analytics-table-scroll" role="region" aria-label="Lost and found aging summary" tabIndex={0}>
            <table>
              <caption>Current Unclaimed Found Items by Custody Age</caption>
              <thead><tr><th scope="col">Custody Age</th><th scope="col">Unclaimed Found Items</th></tr></thead>
              <tbody>{lostFound.unclaimedAging.map(row=><tr key={row.key}><th scope="row">{row.label}</th><td>{number.format(row.count)}</td></tr>)}</tbody>
              <tfoot><tr><th scope="row">Total currently unclaimed</th><td>{number.format(lostFound.totalUnclaimedCurrent)}</td></tr></tfoot>
            </table>
          </div>}
        </div>}
      </details>
    </>}
  </div>
}
