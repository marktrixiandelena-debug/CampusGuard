import type { Incident, Item, Visit } from '../../data/data.ts'
import { incidentReportingClock } from '../incidents/incident-data.ts'
import type { IncidentCases } from '../incidents/incident-workflow.ts'
import { admittedVisits, campusDateTime, recordedInstant, visitorGates } from '../visitors/visitor-data.ts'
import { countReportBuckets, createReportBuckets, formatReportDate, isReportDate, reportInterval, shiftReportDate } from './reporting.ts'
import type { ReportBucket, ReportInterval, ReportRange } from './reporting.ts'

const hourMs=3_600_000
const dayMs=86_400_000

export type ClampedRange={
  requested:ReportRange
  effective:ReportRange|null
  clampedToToday:boolean
  isFutureOnly:boolean
}

export function clampAnalyticsRange(range:ReportRange|null,today:string):ClampedRange|null{
  if(!range)return null
  if(range.from>today){
    return {requested:range,effective:null,clampedToToday:false,isFutureOnly:true}
  }
  const clampedToToday=range.to>today
  const effective:ReportRange={from:range.from,to:clampedToToday?today:range.to}
  return {requested:range,effective,clampedToToday,isFutureOnly:false}
}

export function median(values:number[]):number|null{
  if(!values.length)return null
  const sorted=[...values].sort((a,b)=>a-b)
  const mid=Math.floor(sorted.length/2)
  return sorted.length%2===1?sorted[mid]:(sorted[mid-1]+sorted[mid])/2
}

export function formatDuration(ms:number|null):string{
  if(ms===null||!Number.isFinite(ms)||ms<0)return '—'
  const minutes=Math.round(ms/60_000)
  if(minutes<60)return `${Math.max(1,minutes)} min`
  const hours=ms/hourMs
  if(hours<24){
    const rounded=hours>=10?Math.round(hours):Math.round(hours*10)/10
    return `${rounded} ${rounded===1?'hr':'hrs'}`
  }
  const days=ms/dayMs
  const rounded=days>=10?Math.round(days):Math.round(days*10)/10
  return `${rounded} ${rounded===1?'day':'days'}`
}

export function formatHourLabel(hour:number):string{
  const suffix=hour>=12?'PM':'AM'
  const twelve=hour%12||12
  return `${twelve} ${suffix}`
}

export function formatHourRange(hour:number):string{
  const start=`${hour%12||12}:00 ${hour>=12?'PM':'AM'}`
  const end=`${hour%12||12}:59 ${hour>=12?'PM':'AM'}`
  return `${start} – ${end}`
}

function manilaTimestampMs(date:string,time?:string,iso?:string):number|null{
  const parsedIso=recordedInstant(iso)
  if(Number.isFinite(parsedIso))return parsedIso
  if(!isReportDate(date))return null
  const cleanTime=time&&/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time.trim())?time.trim():'00:00'
  const normalized=cleanTime.length===5?`${cleanTime}:00`:cleanTime
  const parsed=Date.parse(`${date}T${normalized}+08:00`)
  return Number.isFinite(parsed)?parsed:null
}

function visitHourManila(visit:Visit):number|null{
  const parsed=recordedInstant(visit.entryAt)
  if(Number.isFinite(parsed)){
    const {time}=campusDateTime(new Date(parsed))
    return Number(time.slice(0,2))
  }
  if(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(visit.time??'')){
    return Number(visit.time.slice(0,2))
  }
  return null
}

export type HourlyVisitorRow={
  hour:number
  label:string
  detail:string
  total:number
  gate1:number
  gate2:number
}

export type GateComparisonRow={
  gate:string
  shortLabel:string
  count:number
  sharePct:number|null
  peakHour:number|null
  peakCount:number
}

export type VisitorTrendRow={
  key:string
  label:string
  detail:string
  total:number
  gate1:number
  gate2:number
}

export type VisitorAnalytics={
  total:number
  hourly:HourlyVisitorRow[]
  peakHour:number|null
  peakCount:number
  peakTies:number
  missingTimeCount:number
  gates:GateComparisonRow[]
  busiestGate:GateComparisonRow|null
  gatesTied:boolean
  trend:VisitorTrendRow[]
  interval:ReportInterval
  buckets:ReportBucket[]
}

export function computeVisitorAnalytics(allVisits:readonly Visit[],range:ReportRange|null,period:string):VisitorAnalytics{
  const visits=range?admittedVisits(allVisits,range.from,range.to).filter(v=>isReportDate(v.date)):[]
  const byHour=Array.from({length:24},(_,hour)=>({hour,total:0,gate1:0,gate2:0}))
  let missingTimeCount=0

  for(const visit of visits){
    const hour=visitHourManila(visit)
    if(hour===null){
      missingTimeCount++
      continue
    }
    byHour[hour].total++
    if(visit.gate===visitorGates[0])byHour[hour].gate1++
    else if(visit.gate===visitorGates[1])byHour[hour].gate2++
  }

  const activeHours=byHour.filter(row=>row.total>0).map(row=>row.hour)
  const minHour=activeHours.length?Math.min(6,...activeHours):6
  const maxHour=activeHours.length?Math.max(17,...activeHours):17
  const hourly:HourlyVisitorRow[]=byHour.slice(minHour,maxHour+1).map(row=>({
    ...row,
    label:formatHourLabel(row.hour),
    detail:formatHourRange(row.hour),
  }))

  const peakCount=Math.max(0,...byHour.map(row=>row.total))
  const peakRows=peakCount>0?byHour.filter(row=>row.total===peakCount):[]
  const peakHour=peakRows.length?peakRows[0].hour:null
  const peakTies=peakRows.length

  const gates:GateComparisonRow[]=visitorGates.map((gate,index)=>{
    const gateVisits=visits.filter(v=>v.gate===gate)
    const gateHourCounts=byHour.map(row=>index===0?row.gate1:row.gate2)
    const gatePeakCount=Math.max(0,...gateHourCounts)
    const gatePeakHour=gatePeakCount>0?gateHourCounts.indexOf(gatePeakCount):null
    return {
      gate,
      shortLabel:index===0?'Gate 1 (Main)':'Gate 2 (Side)',
      count:gateVisits.length,
      sharePct:visits.length>0?Math.round((gateVisits.length/visits.length)*1000)/10:null,
      peakHour:gatePeakHour,
      peakCount:gatePeakCount,
    }
  })

  const sortedGates=[...gates].sort((a,b)=>b.count-a.count)
  const gatesTied=sortedGates.length>=2&&sortedGates[0].count===sortedGates[1].count&&sortedGates[0].count>0
  const busiestGate=sortedGates[0]?.count>0&&!gatesTied?sortedGates[0]:null

  const trendPeriod=period==='This Month'||period==='This Year'?'Custom':period
  const buckets=range?createReportBuckets(range,trendPeriod):[]
  const interval=range?reportInterval(range,trendPeriod):'day'
  const totalCounts=countReportBuckets(visits,buckets)
  const g1Counts=countReportBuckets(visits.filter(v=>v.gate===visitorGates[0]),buckets)
  const g2Counts=countReportBuckets(visits.filter(v=>v.gate===visitorGates[1]),buckets)
  const trend:VisitorTrendRow[]=buckets.map((bucket,i)=>({
    key:bucket.key,
    label:bucket.label,
    detail:bucket.detail,
    total:totalCounts[i],
    gate1:g1Counts[i],
    gate2:g2Counts[i],
  }))

  return {total:visits.length,hourly,peakHour,peakCount,peakTies,missingTimeCount,gates,busiestGate,gatesTied,trend,interval,buckets}
}

const locationAliases:[RegExp,string][]=[
  [/\bgate\s*1\b|\bunc\s*arch\b|\bmain\s*(?:gate|entrance)\b/i,'Gate 1 / UNC Arch'],
  [/\bgate\s*2\b|\bside\s*(?:gate|entrance)\b/i,'Gate 2 (Side)'],
  [/\be-?library\b|\blibrary\b/i,'E-Library'],
  [/\bjh\s*building\b|\bj\.?h\.?\s*bldg\b/i,'JH Building'],
  [/\bsports\s*palace\b|\bgym\b/i,'UNC Sports Palace'],
  [/\bparking\b|\bdriveway\b/i,'Parking Area'],
  [/\bquadrangle\b|\bquad\b/i,'Main Quadrangle'],
  [/\bstudent\s*center\b|\bcanteen\b|\bcafeteria\b/i,'Student Center'],
  [/\bmain\s*building\b/i,'Main Building'],
]

export function normalizeIncidentLocation(raw:string):string{
  const cleaned=raw.trim().replace(/\s+/g,' ')
  if(!cleaned)return 'Unspecified location'
  for(const [pattern,label] of locationAliases){
    if(pattern.test(cleaned))return label
  }
  return cleaned
}

export type LocationFrequencyRow={
  name:string
  count:number
  sharePct:number|null
}

export type AgingBucketRow={
  key:string
  label:string
  count:number
  tone:'neutral'|'warn'|'danger'
}

export type IncidentTrendRow={
  key:string
  label:string
  detail:string
  count:number
}

export type IncidentAnalytics={
  totalInPeriod:number
  openInPeriod:number
  resolvedInPeriod:number
  locations:LocationFrequencyRow[]
  trend:IncidentTrendRow[]
  interval:ReportInterval
  medianResolutionMs:number|null
  resolutionSampleSize:number
  resolvedWithoutTimestamp:number
  totalOpenCurrent:number
  openOver7Days:number
  oldestOpenMs:number|null
  openAging:AgingBucketRow[]
}

export function computeIncidentAnalytics(
  allIncidents:readonly Incident[],
  incidentCases:IncidentCases,
  range:ReportRange|null,
  period:string,
  nowMs:number,
):IncidentAnalytics{
  const deduped=[...new Map(allIncidents.map(row=>[row.id,row])).values()]
  const withClock=deduped.map(incident=>{
    const clock=incidentReportingClock(incident)
    return {incident,date:clock.date,time:clock.time,reportedMs:manilaTimestampMs(clock.date,clock.time,incident.initialSubmission?.submittedAt)}
  })
  const inPeriod=range
    ?withClock.filter(row=>isReportDate(row.date)&&row.date>=range.from&&row.date<=range.to)
    :[]

  const locationCounts=new Map<string,number>()
  for(const {incident} of inPeriod){
    const label=normalizeIncidentLocation(incident.location)
    locationCounts.set(label,(locationCounts.get(label)??0)+1)
  }
  const sortedLocations=[...locationCounts.entries()]
    .map(([name,count])=>({name,count}))
    .sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name))
  const groupedLocations=sortedLocations.length>6
    ?[...sortedLocations.slice(0,5),{name:'Other areas',count:sortedLocations.slice(5).reduce((sum,r)=>sum+r.count,0)}]
    :sortedLocations
  const locations:LocationFrequencyRow[]=groupedLocations.map(row=>({
    ...row,
    sharePct:inPeriod.length>0?Math.round((row.count/inPeriod.length)*1000)/10:null,
  }))

  const trendPeriod=period==='This Month'||period==='This Year'?'Custom':period
  const buckets=range?createReportBuckets(range,trendPeriod):[]
  const interval=range?reportInterval(range,trendPeriod):'day'
  const trendCounts=countReportBuckets(inPeriod.map(row=>({date:row.date,time:row.time})),buckets)
  const trend:IncidentTrendRow[]=buckets.map((bucket,i)=>({
    key:bucket.key,
    label:bucket.label,
    detail:bucket.detail,
    count:trendCounts[i],
  }))

  const resolutionDurations:number[]=[]
  let resolvedWithoutTimestamp=0
  for(const {incident,reportedMs} of inPeriod){
    if(incident.status!=='Resolved')continue
    const entries=incidentCases[incident.id]?.entries??[]
    const resolvedEntry=[...entries].reverse().find(entry=>entry.kind==='Incident resolved')
    const resolvedMs=resolvedEntry?recordedInstant(resolvedEntry.at):NaN
    if(reportedMs!==null&&Number.isFinite(resolvedMs)&&resolvedMs>=reportedMs){
      resolutionDurations.push(resolvedMs-reportedMs)
    }else{
      resolvedWithoutTimestamp++
    }
  }

  const openCurrent=withClock.filter(row=>row.incident.status==='Open')
  const openAging:AgingBucketRow[]=[
    {key:'lt24h',label:'Under 24 hours',count:0,tone:'neutral'},
    {key:'1to3d',label:'1 – 3 days',count:0,tone:'neutral'},
    {key:'4to7d',label:'4 – 7 days',count:0,tone:'warn'},
    {key:'gt7d',label:'Over 7 days',count:0,tone:'danger'},
  ]
  let oldestOpenMs:number|null=null
  for(const row of openCurrent){
    if(row.reportedMs===null)continue
    const ageMs=Math.max(0,nowMs-row.reportedMs)
    if(oldestOpenMs===null||ageMs>oldestOpenMs)oldestOpenMs=ageMs
    if(ageMs<dayMs)openAging[0].count++
    else if(ageMs<=3*dayMs)openAging[1].count++
    else if(ageMs<=7*dayMs)openAging[2].count++
    else openAging[3].count++
  }

  return {
    totalInPeriod:inPeriod.length,
    openInPeriod:inPeriod.filter(r=>r.incident.status==='Open').length,
    resolvedInPeriod:inPeriod.filter(r=>r.incident.status==='Resolved').length,
    locations,
    trend,
    interval,
    medianResolutionMs:median(resolutionDurations),
    resolutionSampleSize:resolutionDurations.length,
    resolvedWithoutTimestamp,
    totalOpenCurrent:openCurrent.length,
    openOver7Days:openAging[3].count,
    oldestOpenMs,
    openAging,
  }
}

export type LostFoundAnalytics={
  totalFoundInPeriod:number
  returnedInPeriod:number
  awaitingClaimInPeriod:number
  returnRatePct:number|null
  smallSample:boolean
  medianReleaseMs:number|null
  releaseSampleSize:number
  returnedWithoutTimestamp:number
  totalUnclaimedCurrent:number
  unclaimedOver14Days:number
  oldestUnclaimedMs:number|null
  unclaimedAging:AgingBucketRow[]
}

export function computeLostFoundAnalytics(
  allItems:readonly Item[],
  range:ReportRange|null,
  nowMs:number,
):LostFoundAnalytics{
  const deduped=[...new Map(allItems.map(row=>[row.id,row])).values()]
  const allFound=deduped.filter(item=>item.type==='Found')
  const foundInPeriod=range
    ?allFound.filter(item=>isReportDate(item.date)&&item.date>=range.from&&item.date<=range.to)
    :[]

  const returnedItems=foundInPeriod.filter(item=>item.status==='Returned')
  const awaitingClaimInPeriod=foundInPeriod.filter(item=>item.status==='In Custody').length
  const returnRatePct=foundInPeriod.length>0?Math.round((returnedItems.length/foundInPeriod.length)*100):null

  const releaseDurations:number[]=[]
  let returnedWithoutTimestamp=0
  for(const item of returnedItems){
    const recordedMs=manilaTimestampMs(item.date,item.time,item.recordedBy?.at)
    const releaseMs=recordedInstant(item.release?.at)
    if(recordedMs!==null&&Number.isFinite(releaseMs)&&releaseMs>=recordedMs){
      releaseDurations.push(releaseMs-recordedMs)
    }else{
      returnedWithoutTimestamp++
    }
  }

  const unclaimedCurrent=allFound.filter(item=>item.status==='In Custody')
  const unclaimedAging:AgingBucketRow[]=[
    {key:'lt7d',label:'Under 7 days',count:0,tone:'neutral'},
    {key:'7to14d',label:'7 – 14 days',count:0,tone:'neutral'},
    {key:'15to30d',label:'15 – 30 days',count:0,tone:'warn'},
    {key:'gt30d',label:'Over 30 days',count:0,tone:'danger'},
  ]
  let oldestUnclaimedMs:number|null=null
  for(const item of unclaimedCurrent){
    const recordedMs=manilaTimestampMs(item.date,item.time,item.recordedBy?.at)
    if(recordedMs===null)continue
    const ageMs=Math.max(0,nowMs-recordedMs)
    if(oldestUnclaimedMs===null||ageMs>oldestUnclaimedMs)oldestUnclaimedMs=ageMs
    if(ageMs<7*dayMs)unclaimedAging[0].count++
    else if(ageMs<=14*dayMs)unclaimedAging[1].count++
    else if(ageMs<=30*dayMs)unclaimedAging[2].count++
    else unclaimedAging[3].count++
  }

  return {
    totalFoundInPeriod:foundInPeriod.length,
    returnedInPeriod:returnedItems.length,
    awaitingClaimInPeriod,
    returnRatePct,
    smallSample:foundInPeriod.length>0&&foundInPeriod.length<5,
    medianReleaseMs:median(releaseDurations),
    releaseSampleSize:releaseDurations.length,
    returnedWithoutTimestamp,
    totalUnclaimedCurrent:unclaimedCurrent.length,
    unclaimedOver14Days:unclaimedAging[2].count+unclaimedAging[3].count,
    oldestUnclaimedMs,
    unclaimedAging,
  }
}

export function rangeSummaryLabel(clamped:ClampedRange):string{
  const target=clamped.effective??clamped.requested
  const base=target.from===target.to?formatReportDate(target.from):`${formatReportDate(target.from)} – ${formatReportDate(target.to)}`
  return clamped.clampedToToday?`${base} (through today)`:base
}

export function defaultStartForPeriod(period:string,today:string){
  return period==='Last 30 Days'?shiftReportDate(today,-29):today
}
