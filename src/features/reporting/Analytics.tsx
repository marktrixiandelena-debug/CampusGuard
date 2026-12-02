import { useState } from 'react'
import { BarChart3, CalendarClock, Info, PieChart, TrendingUp } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useDemo } from '../../app/store'
import { useCampusDate } from '../../shared/hooks/useCampusDate'
import { operationalPeriod } from './operational-summary'
import { analyticsPeriods, countReportBuckets, createReportBuckets, formatReportDate, reportInterval, resolveAnalyticsRange, sources } from './reporting'
import { Field, Heading, Panel, Segments, Select, Stats, Tabs } from '../../shared/ui/ui'
import { canAccessPath } from '../auth/auth-data'
import { reportsAnalyticsTabs } from '../../app/navigation'
import './analytics.css'

const number=new Intl.NumberFormat('en-US')
const colors={visitors:'var(--navy)',incidents:'var(--text-muted)',lost:'var(--text-muted)',found:'var(--navy)',items:'var(--text-secondary)',assignments:'var(--navy-soft)'}
const tick={fontSize:12,fill:'#475569'}
const tooltipStyle={borderRadius:8,border:'1px solid #cbd5e1',fontSize:13,color:'#142d4e',maxWidth:280,whiteSpace:'normal' as const}
const share=(value:number,total:number)=>total?`${(value/total*100).toFixed(1)}%`:'0%'
type Ranking={name:string;value:number;share:string;displayValue:string}
type TimelinePoint={label:string;detail:string;visitors:number;lost:number;found:number}
type Series={key:'visitors'|'lost'|'found';name:string;color:string;dashed?:boolean}
const visitSeries:Series[]=[{key:'visitors',name:'Visitor entries',color:colors.visitors}]
const itemSeries:Series[]=[{key:'lost',name:'Lost reports',color:colors.lost},{key:'found',name:'Found reports',color:colors.found,dashed:true}]

function countScale(values:number[]){
  const maximum=Math.max(1,...values),step=Math.max(1,Math.ceil(maximum/4)),top=Math.ceil(maximum/step)*step
  return {top,ticks:Array.from({length:top/step+1},(_,i)=>i*step)}
}

function rank(rows:{name:string;value:number}[]):Ranking[]{
  const total=rows.reduce((sum,row)=>sum+row.value,0)
  return rows.sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name)).map(row=>({...row,share:share(row.value,total),displayValue:`${number.format(row.value)} · ${share(row.value,total)}`}))
}
function NoRecords({label,icon}:{label:string;icon:'trend'|'pie'|'bars'|'duty'}){
  const Icon=icon==='trend'?TrendingUp:icon==='pie'?PieChart:icon==='bars'?BarChart3:CalendarClock
  return <div className="analytics-empty"><Icon size={22} aria-hidden="true"/><span>{label}</span></div>
}
function InfoHint({label}:{label:string}){
  return <span className="analytics-info-hint" title={label} aria-label={label} tabIndex={0}><Info size={15} aria-hidden="true"/></span>
}
function Timeline({data,series,title,interval}:{data:TimelinePoint[];series:Series[];title:string;interval:string}){
  const scale=countScale(data.flatMap(row=>series.map(s=>row[s.key])))
  return <><div className="analytics-legend">{series.map(s=><span key={s.key}><i style={{borderColor:s.color,borderTopStyle:s.dashed?'dashed':'solid'}}/>{s.name}</span>)}</div><div className="analytics-chart">
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <LineChart data={data} accessibilityLayer aria-label={`${title}. Use left and right arrow keys to explore exact values.`} margin={{top:16,right:18,bottom:12,left:0}}>
        <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="3 4"/>
        <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} minTickGap={30} interval="preserveStartEnd" tickMargin={12}/>
        <YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} domain={[0,scale.top]} ticks={scale.ticks} width={40}/>
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(_,payload)=>payload[0]?.payload.detail} formatter={(value,name)=>[number.format(Number(value)),name]} cursor={{stroke:'#94a3b8',strokeDasharray:'3 3'}}/>
        {series.map(s=><Line key={s.key} type="linear" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed?'6 4':undefined} dot={{r:2.5,strokeWidth:1.5,fill:'#fff'}} activeDot={{r:5}} isAnimationActive={false}/>)}
      </LineChart>
    </ResponsiveContainer>
  </div><p className="analytics-axis-caption">{series===visitSeries?'Visitor entries':'Reports'} per {interval} · campus local time{data.some(row=>row.label.endsWith('*'))?' · * Partial month':''}</p></>
}
function DutyAssignmentCard({assigned,vacant,personnel,groups}:{assigned:number;vacant:number;personnel:number;groups:Ranking[]}){
  const total=assigned+vacant
  const pct=total>0?Math.round((assigned/total)*100):0
  const maxGroup=Math.max(1,...groups.map(group=>group.value))
  return <div className="analytics-duty-card">
    <div className="analytics-coverage-summary" role="img" aria-label={`Duty assignment coverage: ${pct}% (${number.format(assigned)} of ${number.format(total)} duty windows assigned, ${number.format(vacant)} vacant, ${number.format(personnel)} distinct personnel).`}>
      <div className="analytics-coverage-headline">
        <strong>{pct}%</strong>
        <span>{number.format(assigned)} of {number.format(total)} duty windows assigned · {number.format(personnel)} {personnel===1?'person':'personnel'}</span>
      </div>
      <div className="analytics-status-track" aria-hidden="true"><div className="analytics-coverage-fill" style={{width:`${pct}%`}}/></div>
      <div className="analytics-coverage-split">
        <span>{number.format(assigned)} Assigned</span>
        <span>{number.format(vacant)} Vacant</span>
      </div>
    </div>
    {groups.length>0&&<div className="analytics-group-breakdown">
      <h3>Assigned Duties by Group</h3>
      <ul className="analytics-group-list">{groups.map(group=><li key={group.name}>
        <div className="analytics-group-meta"><span>{group.name}</span><strong>{number.format(group.value)}</strong></div>
        <div className="analytics-status-track" aria-hidden="true"><div className="analytics-coverage-fill" style={{width:`${(group.value/maxGroup)*100}%`}}/></div>
      </li>)}</ul>
    </div>}
    <p className="analytics-duty-note">Scheduled assignments only. Attendance is unverified.</p>
  </div>
}
function RankingTable({title,data,unit,columnLabel}:{title:string;data:Ranking[];unit:string;columnLabel:string}){
  return <div className="analytics-table-scroll" role="region" aria-label={title} tabIndex={0}><table><caption>{title}</caption><thead><tr><th scope="col">{columnLabel}</th><th scope="col">{unit}</th><th scope="col">Share of total</th></tr></thead><tbody>{data.length?data.map(row=><tr key={row.name}><th scope="row">{row.name}</th><td>{number.format(row.value)}</td><td>{row.share}</td></tr>):<tr><td colSpan={3}>No records in this period.</td></tr>}</tbody><tfoot><tr><th scope="row">Total</th><td>{number.format(data.reduce((sum,row)=>sum+row.value,0))}</td><td>{data.some(row=>row.value)?'100%':'0%'}</td></tr></tfoot></table></div>
}
function IncidentStatusChart({open,resolved}:{open:number;resolved:number}){
  const total=open+resolved
  const rows=[
    {name:'Open',value:open,tone:'open',pct:total?(open/total*100):0,share:share(open,total)},
    {name:'Resolved',value:resolved,tone:'resolved',pct:total?(resolved/total*100):0,share:share(resolved,total)},
  ]
  return <div className="analytics-status-chart" role="img" aria-label={`Incidents by status: ${number.format(open)} Open (${rows[0].share}), ${number.format(resolved)} Resolved (${rows[1].share}).`}>
    <ul className="analytics-status-list">{rows.map(row=><li key={row.name} className={`analytics-status-row analytics-status-${row.tone}`}>
      <div className="analytics-status-meta">
        <span className="analytics-status-label"><i aria-hidden="true"/>{row.name}</span>
        <strong>{number.format(row.value)} <span>({row.share})</span></strong>
      </div>
      <div className="analytics-status-track" aria-hidden="true"><div className="analytics-status-fill" style={{width:`${row.pct}%`}}/></div>
    </li>)}</ul>
  </div>
}

export default function Analytics(){
  const db=useDemo()
  const today=useCampusDate()
  const [period,setPeriod]=useState('This Month'),[source,setSource]=useState('All Modules'),[from,setFrom]=useState(today),[to,setTo]=useState(today)
  const [showData,setShowData]=useState(false)
  const range=resolveAnalyticsRange(period,to,from)
  const visible=(name:string)=>source==='All Modules'||source===name
  const {visits,incidents,items,coverage,returnedItems,possibleMatches,openIncidents,resolvedIncidents}=operationalPeriod(db,range,
    range&&visible('Security Personnel')?db.getEffectiveDuties(range.from,range.to):[])
  const buckets=range?createReportBuckets(range,period):[]
  const visitorCounts=countReportBuckets(visits,buckets),lostCounts=countReportBuckets(items.filter(i=>i.type==='Lost'),buckets),foundCounts=countReportBuckets(items.filter(i=>i.type==='Found'),buckets)
  const timeline:TimelinePoint[]=buckets.map((bucket,i)=>({label:bucket.label,detail:bucket.detail,visitors:visitorCounts[i],lost:lostCounts[i],found:foundCounts[i]}))
  const interval=range?reportInterval(range,period):'day'
  const incidentStatuses:Ranking[]=[
    {name:'Open',value:openIncidents,share:share(openIncidents,incidents.length),displayValue:`${number.format(openIncidents)} · ${share(openIncidents,incidents.length)}`},
    {name:'Resolved',value:resolvedIncidents,share:share(resolvedIncidents,incidents.length),displayValue:`${number.format(resolvedIncidents)} · ${share(resolvedIncidents,incidents.length)}`},
  ]
  const dutyGroups=rank(coverage.byGroup.filter(group=>group.value>0))
  const lost=items.filter(i=>i.type==='Lost').length,found=items.filter(i=>i.type==='Found').length
  const totals=[visible('Gate & Access')?visits.length:0,visible('Lost & Found')?lost:0,visible('Lost & Found')?found:0]
  const withoutTime=totals.map((total,i)=>total-[visitorCounts,lostCounts,foundCounts][i].reduce((sum,count)=>sum+count,0))
  const peak=Math.max(0,...visitorCounts),peakIndex=visitorCounts.indexOf(peak),peakTies=visitorCounts.filter(count=>count===peak).length
  const summaryRows=[
    {module:'Gate & Access',label:'Visitor Entries',value:number.format(visits.length),note:'Admitted visits · excludes denied entries',color:colors.visitors},
    {module:'Security Incidents',label:'Incidents Recorded',value:number.format(incidents.length),note:`${number.format(openIncidents)} open · ${number.format(resolvedIncidents)} resolved`,color:colors.incidents},
    {module:'Lost & Found',label:'Lost & Found Reports',value:number.format(items.length),note:`${number.format(lost)} lost · ${number.format(found)} found`,color:colors.items},
    {module:'Security Personnel',label:'Scheduled Assignments',value:number.format(coverage.assigned),note:'Finalized duty windows · Attendance unverified',color:colors.assignments},
  ].filter(row=>visible(row.module))
  const reset=()=>{setPeriod('This Month');setSource('All Modules');setFrom(today);setTo(today)}
  const isDefaultFilters=period==='This Month'&&source==='All Modules'&&to.slice(0,7)===today.slice(0,7)
  const changePeriod=(value:string)=>{
    if(value==='Custom'&&range){setFrom(range.from);setTo(range.to)}
    else if(value==='This Month'&&!to){setTo(today)}
    setPeriod(value)
  }
  const totalDutyWindows=coverage.assigned+coverage.vacant

  return <div className={`analytics-page${source!=='All Modules'?' analytics-single-module':''}`}>
    <Heading title="Security Analytics" subtitle="Operational activity trends and summaries across campus security records"/>
    <Tabs rows={reportsAnalyticsTabs.filter(tab=>canAccessPath(db.currentUser,tab.to))}/>
    <section className="panel analytics-filters" aria-label="Analytics filters">
      <div className="analytics-presets"><span className="analytics-field-label">Reporting period</span><Segments label="Analytics reporting period" options={analyticsPeriods} value={period} change={changePeriod}/></div>
      <div className="analytics-filter-controls">
        {period==='Custom'&&<Field label="From"><input aria-label="Analytics start date" type="date" value={from} max={to||undefined} required onChange={e=>setFrom(e.target.value)}/></Field>}
        {period==='This Month'
          ?<Field label="Month"><input aria-label="Analytics month" type="month" value={to.slice(0,7)} required onChange={e=>setTo(e.target.value?`${e.target.value}-01`:'')}/></Field>
          :<Field label={period==='Custom'?'To':period==='This Year'?'Date in year':period==='Today'?'Selected date':'Period ending'}><input aria-label="Analytics end date" type="date" value={to} min={period==='Custom'?from:undefined} required onChange={e=>setTo(e.target.value)}/></Field>}
        <Field label="Source module"><Select label="Analytics source module" value={source} change={setSource} options={sources}/></Field>
        <button className="outline" disabled={isDefaultFilters} onClick={reset}>Reset Filters</button>
      </div>
      {range?<div className="analytics-active-range" aria-live="polite"><strong>{range.from===range.to?formatReportDate(range.from):`${formatReportDate(range.from)} – ${formatReportDate(range.to)}`}</strong><span>{source!=='All Modules'?`${source} · `:''}{interval==='hour'?'Hourly':interval==='day'?'Daily':interval==='week'?'Weekly':'Monthly'} trends · Asia/Manila</span></div>:<p className="analytics-range-error" role="alert">Choose valid dates. The start date must be on or before the end date.</p>}
    </section>
    {range&&<>
      <Stats title="Period overview" metadata={source!=='All Modules'?source:undefined} rows={summaryRows}/>
      <div className="analytics-grid">
        {visible('Gate & Access')&&<Panel title="Visitor Entries Over Time" className="analytics-card"
          action={<InfoHint label="Admitted visitor entries only; excludes denied entries."/>}>
          {visits.length?<><Timeline data={timeline} series={visitSeries} title="Visitor entries over time" interval={interval}/>
            {peak>0&&<p className="analytics-inline-meta">Peak: <strong>{number.format(peak)} entries</strong> · {buckets[peakIndex].detail}{peakTies>1?` (+${peakTies-1} tied)`:''}</p>}</>
            :<NoRecords label="No visitor entries" icon="trend"/>}
        </Panel>}
        {visible('Security Incidents')&&<Panel title="Incidents by Status" className="analytics-card"
          action={<InfoHint label="Reflects the current status of incidents recorded within the selected period."/>}>
          {incidents.length?<><IncidentStatusChart open={openIncidents} resolved={resolvedIncidents}/>
            <p className="analytics-inline-meta">Current status of incidents recorded in this period.</p></>
            :<NoRecords label="No incidents recorded" icon="pie"/>}
        </Panel>}
        {visible('Lost & Found')&&<Panel title="Lost & Found Reports Over Time" className="analytics-card"
          action={<InfoHint label="Statuses reflect current state of item reports dated in this period."/>}>
          {items.length?<><Timeline data={timeline} series={itemSeries} title="Lost and found reports over time" interval={interval}/>
            {(returnedItems>0||possibleMatches>0)&&<div className="analytics-statuses">
              {returnedItems>0&&<span><strong>{number.format(returnedItems)}</strong> Returned</span>}
              {possibleMatches>0&&<span><strong>{number.format(possibleMatches)}</strong> Possible matches</span>}
            </div>}</>
            :<NoRecords label="No item reports recorded" icon="bars"/>}
        </Panel>}
        {visible('Security Personnel')&&<Panel title="Assigned Duties by Group" className="analytics-card"
          action={<InfoHint label="Scheduled assignments from finalized rosters only. Attendance is unverified."/>}>
          {totalDutyWindows>0
            ?<DutyAssignmentCard assigned={coverage.assigned} vacant={coverage.vacant} personnel={coverage.personnel} groups={dutyGroups}/>
            :<NoRecords label="No scheduled duties" icon="duty"/>}
          {db.finalizedUnavailable&&<p className="callout amber">A finalized snapshot is unavailable. Its duties are excluded.</p>}
        </Panel>}
      </div>
      <details className="panel analytics-data" open={showData} onToggle={e=>setShowData(e.currentTarget.open)}>
        <summary>Data Tables <span>View exact values</span></summary>
        {showData&&<div className="analytics-table-content">
          <p>Use arrow keys to explore charts, or read the values below. Zero means no matching records. * marks a partial month; weekly rows show their exact included dates.</p>
          {(visible('Gate & Access')||visible('Lost & Found'))&&<div className="analytics-table-scroll" role="region" aria-label="Activity over time data" tabIndex={0}><table>
            <caption>Activity over time · {formatReportDate(range.from)} – {formatReportDate(range.to)}</caption>
            <thead><tr><th scope="col">{interval==='hour'?'Date and hour':'Date / interval'}</th>{visible('Gate & Access')&&<th scope="col">Visitor entries</th>}{visible('Lost & Found')&&<><th scope="col">Lost reports</th><th scope="col">Found reports</th></>}</tr></thead>
            <tbody>{timeline.map((row,i)=><tr key={buckets[i].key}><th scope="row">{row.detail}</th>{visible('Gate & Access')&&<td>{number.format(row.visitors)}</td>}{visible('Lost & Found')&&<><td>{number.format(row.lost)}</td><td>{number.format(row.found)}</td></>}</tr>)}
              {withoutTime.some(count=>count>0)&&<tr><th scope="row">Time not recorded</th>{visible('Gate & Access')&&<td>{number.format(withoutTime[0])}</td>}{visible('Lost & Found')&&<><td>{number.format(withoutTime[1])}</td><td>{number.format(withoutTime[2])}</td></>}</tr>}
            </tbody>
            <tfoot><tr><th scope="row">Total</th>{visible('Gate & Access')&&<td>{number.format(visits.length)}</td>}{visible('Lost & Found')&&<><td>{number.format(lost)}</td><td>{number.format(found)}</td></>}</tr></tfoot>
          </table></div>}
          {visible('Security Incidents')&&<RankingTable title="Incidents by status" columnLabel="Status" data={incidentStatuses} unit="Incidents"/>}
          {visible('Security Personnel')&&<RankingTable title="Assigned windows by duty group" columnLabel="Duty group" data={dutyGroups} unit="Duty windows"/>}
        </div>}
      </details>
    </>}
  </div>
}
