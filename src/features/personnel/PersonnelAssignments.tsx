import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useDemo } from '../../app/store'
import { useCampusDate } from '../../shared/hooks/useCampusDate'
import { Badge, Field, Heading, SearchBox, Segments } from '../../shared/ui/ui'
import { formatReportDate, isReportDate } from '../reporting/reporting'
import { weeklyDraftPath } from './WeeklyDutySchedule'
import { formatDutyTour } from './weekly-duty-template'
import { publishedDutyCounts, validDeploymentTime } from './deployment'
import { campusInstant, coverageInstant, effectiveDutyTour, effectiveDutyWindows } from './reassignment'
import { campusDateTime } from '../visitors/visitor-data'
import { hasPermission } from '../auth/auth-data'
import { CampusMap, ManageCampusMap } from './CampusMap'
import './personnel-assignments.css'

type DeploymentRow = {
  id:string; name?:string; personId?:string; designation?:string; duty:string; description?:string;
  hours:string; carry?:boolean; overnight?:boolean; unavailable?:boolean; locations:string[]; postIds:string[]; change?:string;
}

export default function PersonnelAssignments(){
  const db=useDemo(),today=useCampusDate()
  const [params,setParams]=useSearchParams()
  const [managing,setManaging]=useState(false)
  const legacy=params.get('source')==='legacy'
  const original=params.get('source')==='scheduled'
  const suppliedDate=params.get('date')||''
  const date=isReportDate(suppliedDate)?suppliedDate:today
  const suppliedTime=params.get('time')||''
  const time=Number.isFinite(campusInstant(date,suppliedTime))?suppliedTime:''
  const search=params.get('search')||'',personId=params.get('person')||''
  const start=params.get('start')||'',end=params.get('end')||''
  const legacyShift=validDeploymentTime(start)&&validDeploymentTime(end)&&start<end
  const post=db.posts.find(item=>item.id===params.get('post'))
  const mode=params.get('view')==='map'||(!params.has('view')&&db.mapPhoto)?'Map View':'List View'
  const queryAt=time?coverageInstant(date,time,params.get('at')):undefined
  const published=legacy?[]:original?effectiveDutyWindows(db.publishedSchedules,[],date,date,{at:queryAt}):
    db.getEffectiveDuties(date,date,{at:queryAt})
  const scheduleIds=new Set(published.map(row=>row.scheduleId))
  const schedules=legacy?[]:db.publishedSchedules.filter(schedule=>scheduleIds.has(schedule.id)||(schedule.start<=date&&date<=schedule.end))
  const peopleById=new Map(db.people.map(person=>[person.id,person]))
  const coverage=publishedDutyCounts(published,db.people,date<today)
  const coverageUnit=published.some(row=>row.reassignment)?'duty windows':'duties'
  const query=search.trim().toLowerCase()

  function update(values:Record<string,string>,replace=false){
    const next=new URLSearchParams(params)
    Object.entries(values).forEach(([key,value])=>value?next.set(key,value):next.delete(key))
    setParams(next,{replace})
  }
  const rows:DeploymentRow[]=legacy?db.assignments.filter(a=>a.date===date&&
    (!legacyShift||(a.start===start&&a.end===end))&&(!time||(a.start<=time&&time<a.end))
  ).map(a=>{
    const person=db.people.find(p=>p.id===a.personId)
    return {id:a.id,personId:a.personId,name:person?.name??'Unknown personnel',designation:person?.designation,
      duty:'Guard assignment',hours:formatDutyTour(a),locations:[a.location],
      postIds:db.posts.filter(item=>item.legacyName===a.location).map(item=>item.id)}
  }):published.map(row=>{
    const {id,duty}=row
    const assignee=row.personnel
    const day=campusDateTime(new Date(row.startAt)).date
    const endDate=campusDateTime(new Date(row.endAt)).date
    const postIds=db.dutyPostLinks[duty.number]??[]
    const change=row.reassignment?(row.reassignment.kind==='source'
      ?'Temporary vacancy · Scheduled: '+(duty.personnel?.name??'Vacant')
      :'Temporary reassignment · Scheduled: '+(duty.personnel?.name??'Vacant')):undefined
    return {id,name:assignee?.name,personId:assignee?.id,designation:assignee?.designation,
      duty:duty.name,description:[duty.designation,duty.details].filter(Boolean).join(' · '),hours:effectiveDutyTour(row),
      carry:day<date,overnight:day!==endDate,unavailable:date>=today&&!!assignee&&peopleById.get(assignee.id)?.status!=='Active',change,
      postIds,locations:db.posts.filter(item=>postIds.includes(item.id)).map(item=>item.name)}
  })
  const uncIds=new Map(db.people.map(person=>[person.id,person.uncId]))
  const personnelMatches=rows.filter(row=>(!personId||row.personId===personId)&&
    [row.name,row.personId?uncIds.get(row.personId):undefined,row.designation].join(' ').toLowerCase().includes(query))
  const atPost=post?rows.filter(row=>row.postIds.includes(post.id)):rows
  const visible=post?personnelMatches.filter(row=>row.postIds.includes(post.id)):personnelMatches
  const matchingPosts=new Set(personnelMatches.flatMap(row=>row.postIds))
  const assignedAtPost=atPost.filter(row=>row.personId).length
  const personnelCount=new Set(rows.map(row=>row.personId).filter(Boolean)).size
  const empty=legacy&&!rows.length?'No legacy assignments for the selected date and time.':
    !legacy&&!schedules.length?'No published duties for the selected date and time.':
    !atPost.length?post?'No scheduled duties at this post for the selected time.':'No duties are scheduled for the selected time.':
    'No duties match the personnel filters.'
  const scheduleName=(start:string,end:string)=>formatReportDate(start)+' – '+formatReportDate(end)

  function profileLink(id:string){
    return '/personnel?'+new URLSearchParams({profile:id,assignmentDate:date,...(time?{assignmentTime:time,assignmentAt:new Date(queryAt!).toISOString()}:{}),
      ...(original?{assignmentSource:'scheduled'}:{})})
  }

  return <section className="deployment">
    <Heading title="Personnel Assignments" subtitle={legacy?'Review legacy assignment records. Attendance is unverified.':'Compare effective deployment with the original Published schedule. Attendance is unverified.'}
      action={hasPermission(db.currentUser,'deployment.map.write')&&<button className="outline" type="button" onClick={()=>setManaging(true)}>Manage Map</button>}/>
    <div className="panel deployment-filters">
      <Field label="Assignment source"><select value={legacy?'legacy':original?'scheduled':'weekly'} onChange={e=>update({source:e.target.value==='weekly'?'':e.target.value,schedule:'',start:'',end:''})}>
        <option value="weekly">Effective coverage</option><option value="scheduled">Original Published schedule</option><option value="legacy">Legacy assignments</option>
      </select></Field>
      <Field label="Campus date"><input type="date" value={date} onChange={e=>{if(isReportDate(e.target.value))update({date:e.target.value,at:'',schedule:''})}}/></Field>
      <Field label="Time"><select value={time?'specific':'all'} onChange={e=>update({time:e.target.value==='specific'?'06:00':'',at:'',schedule:''})}>
        <option value="all">All Hours</option><option value="specific">Specific time</option>
      </select></Field>
      {time&&<Field label="Campus time"><input type="time" step={time.length>5?1:60} value={time} onChange={e=>{if(Number.isFinite(campusInstant(date,e.target.value)))update({time:e.target.value,at:'',schedule:''})}}/></Field>}
      <div className="deployment-search"><SearchBox value={search} change={value=>update({search:value},true)} placeholder="Search name, UNC ID or designation"/></div>
      <Field label="Personnel"><select name="person" value={personId} onChange={e=>update({person:e.target.value})}>
        <option value="">All personnel</option>
        {personId&&!db.people.some(p=>p.id===personId)&&<option value={personId}>Unknown personnel</option>}
        {db.people.map(person=><option key={person.id} value={person.id}>{person.name} · {person.uncId}</option>)}
      </select></Field>
      <Field label="Campus post"><select value={post?.id??''} onChange={e=>update({post:e.target.value})}>
        <option value="">All posts</option>{db.posts.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
    </div>
    <div className="deployment-toolbar">
      <Segments label="Assignment view" options={['List View','Map View']} value={mode} change={value=>update({view:value==='Map View'?'map':'list'})}/>
      {legacy&&legacyShift&&<button className="outline" type="button" onClick={()=>update({start:'',end:''})}>Clear shift · {formatDutyTour({start,end})}</button>}
      {(personId||search||post)&&<button className="text-button" type="button" onClick={()=>update({person:'',search:'',post:''})}>Clear personnel and post filters</button>}
    </div>
    <div className={mode==='Map View'?'deployment-layout':'deployment-layout list-only'}>
      {mode==='Map View'&&<CampusMap selected={post?.id} onSelect={id=>update({post:id})} highlighted={personId||search?matchingPosts:undefined}/>}
      <section className="panel deployment-results" aria-labelledby="deployment-results-title">
        <header>
          <div><h2 id="deployment-results-title">{post?.name??'Scheduled deployment'}</h2>
            <p className="muted">{formatReportDate(date)} · {time||'All Hours'} · Asia/Manila</p>
          </div>
          {legacy?<Badge value="Legacy assignments"/>:schedules.length>0&&<Badge value={original?'Original Published schedule':'Effective coverage'}/>}
        </header>
        {!legacy&&db.publishedUnavailable&&<p className="callout amber">A published schedule snapshot is unavailable. Its duties are excluded.</p>}
        {schedules.map(schedule=><p key={schedule.id} className="deployment-source"><Link to={weeklyDraftPath+schedule.id}>Published schedule · {scheduleName(schedule.start,schedule.end)}</Link></p>)}
        <p className="deployment-count" role="status">{legacy?
          `${personnelCount} personnel · ${rows.length} recorded assignments`:
          `${coverage.staff} ${date<today?'recorded personnel':'eligible personnel'} · ${coverage.assigned} assigned · ${coverage.vacant} vacant${date>=today?` · ${coverage.unavailable} unavailable`:''} · ${rows.length} ${coverageUnit}`}{visible.length!==rows.length&&` · ${visible.length} shown`}</p>
        {post&&!legacy&&atPost.length>0&&<p className="deployment-count">At this post · {assignedAtPost} assigned · {atPost.length-assignedAtPost} vacant</p>}
        {visible.length?<table className="deployment-table"><thead><tr>
          <th scope="col">Duty / Location</th><th scope="col">Tour of duty</th><th scope="col">Personnel</th>
        </tr></thead><tbody>{visible.map(row=><tr key={row.id} data-deployment-row={row.id}>
          <th scope="row">{row.duty}{row.description&&<small>{row.description}</small>}<small>{row.locations.join(', ')||'No campus post linked'}</small></th>
          <td>{row.hours}{row.carry?<small>Continues from previous day</small>:row.overnight&&<small>Ends next day</small>}</td>
          <td>{row.personId&&row.name?<>
            {db.people.some(person=>person.id===row.personId)?<Link to={profileLink(row.personId)}>{row.name}</Link>:row.name}
            {row.designation&&<small>{row.designation}</small>}<small>{legacy?'Legacy record':row.unavailable?'Personnel unavailable':'Assigned'}</small>
          </>:<Badge value="Vacant"/>}{row.change&&<small>{row.change}</small>}</td>
        </tr>)}</tbody></table>:<p className="empty">{empty}</p>}
      </section>
    </div>
    {managing&&hasPermission(db.currentUser,'deployment.map.write')&&<ManageCampusMap close={()=>setManaging(false)}/>}
  </section>
}

