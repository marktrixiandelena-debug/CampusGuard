import { useDemo } from '../../app/store'
import { canAccessPath, canUseGate, hasPermission } from '../auth/auth-data'
import type { SessionUser } from '../auth/auth-data'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { LayoutDashboard, DoorOpen, ShieldAlert, PackageSearch, Handshake, CalendarDays, ChartNoAxesColumn, CircleHelp, Info, ArrowRight, ChevronRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Heading } from '../../shared/ui/ui'
import './help.css'

type Topic={id:string;title:string;icon:LucideIcon;label:string;description:string;steps:string[];stages?:string[];note?:string;links?:{label:string;to:string}[]}

function helpTopics(user:SessionUser|null,demoMode:boolean):Topic[]{
  const overview=hasPermission(user,'dashboard.overview')
  const ownDuties=hasPermission(user,'dashboard.ownDuties')
  const monitor=hasPermission(user,'visitors.monitor')
  const visitAccess=user?.gates.some(gate=>canUseGate(user,gate))??false
  const canRelease=hasPermission(user,'lostFound.release')
  const canRecordIncidents=hasPermission(user,'incidents.review')
  const canRecordOwn=hasPermission(user,'incidents.own.read')
  const deployment=hasPermission(user,'deployment.read')
  return [
    {id:'start',icon:LayoutDashboard,label:'Start your day',description:'Open your workspace',title:ownDuties?'Start your guard shift':'Start your day',
      stages:overview?['Review alerts','Open records','Check duty']:ownDuties?['Home','My Duty','Activity','Account']:['Open your dashboard','View personnel','Open an operational workspace'],
      steps:overview?['Open Dashboard and review the items needing attention.','Select an alert to review its related records.','Open Duty Schedule to review finalized rosters.']:
        ownDuties?['Open Home to report an incident, view My Reports, or manage visitors at authorized gates.','Open My Duty to review finalized duty windows or switch to Legacy history. Attendance is unverified.','Open Activity to see your own submissions and visitor transactions.','Open Account to view your work profile, change your PIN, or sign out.']:
        ['Open Dashboard and use the navigation for your workspaces.','Open Personnel to view the directory and read-only work profiles.','Open Duty Schedule, Gate & Visitor, or Lost & Found for the next task.'],
      links:[{label:ownDuties?'Open Home':'Open Dashboard',to:'/dashboard'},
        ...(deployment?[{label:'Open Duty Schedule',to:'/personnel/duty-schedule'}]:hasPermission(user,'personnel.read')?[{label:'Open Personnel',to:'/personnel'}]:[])]},
    ...(canAccessPath(user,'/visitors')||ownDuties?[{id:'visitors',icon:DoorOpen,label:monitor?'Monitor gate activity':'Visitor entry & exit',
      description:monitor?'Review both gates':visitAccess?'Register, find, and check out':'Review your gate access',
      title:monitor?'Monitor entry and exit records':visitAccess?'Register, find, and check out visitors':'Check your visitor access',
      stages:monitor?['Open Access History','Filter visits','Review details']:visitAccess?['Find or register','Verify and check in','Find visit','Confirm departure','Review details']:['Check your gates','Get help'],
      steps:monitor?['Open Gate & Visitor to monitor both gates.','Filter by gate, outcome, or period, or search by visit reference.','Open View to see the visit reference, entry and exit information, and status.']:
        visitAccess?[ownDuties?'Select Register Visitor and enter the full name from the physical ID. Select the suggested profile for a returning visitor.':'Select Register Visitor and enter the full name. Select the correct profile if one exists. Confirm a separate profile only after verifying that this is a different person.',
        ownDuties?'Verify the physical ID, enter the visit purpose, and record whether you received the ID. The entry gate comes from your current RFID duty.':'Verify the physical ID, enter the visit purpose, choose the entry gate, and record whether you received the ID.',
        ownDuties?'Open Visitors Inside and search by name.':'Use Access History to find the visit. Today uses the Asia/Manila date.',ownDuties?'Select Check Out, confirm departure, and mark the ID returned if it was handed back. Your current RFID duty sets the exit gate.':'Select Check Out when the visitor departs. Choose an authorized exit gate and mark the ID returned only if it was handed back.',
        ownDuties?'Confirm Check-Out to record the departure.':'Use View details to review the visit and ID custody. Recorded exits can remain visible when the corresponding entry is within your gate scope.']:
        ['Check My Duty for your finalized RFID entrance shift. Visitor actions appear on Home during that duty.','Contact the Security Head if you need help with gate transactions.'],
      note:monitor?'The monitoring view shows redacted visit records.':ownDuties&&visitAccess?
        'Exact name lookup can find returning visitors from either gate. Ask the Security Head about ambiguous identities, entries recorded at another gate, or departures through a gate you cannot use.':undefined,
      links:[{label:ownDuties?'Open Visitors Inside':'Open Gate & Visitor',to:'/visitors'}]}]:[]),
    ...(canRecordIncidents||canRecordOwn?[{id:'incidents',icon:ShieldAlert,label:canRecordOwn?'My Reports':'Record an incident',
      description:canRecordOwn?'Submit and review your reports':'Add or update a case',title:canRecordOwn?'Submit an initial incident report':'Record or update an incident',
      stages:canRecordOwn?['Report Incident','Enter details','Review your report']:['Open form','Enter details','Save or update'],
      steps:canRecordOwn?['Select Report Incident from your dashboard. Reporting is available regardless of gate access.','Enter the location and what happened. Attach an evidence photo if available. Your signed-in identity is recorded automatically.','Select Submit Report. Open your report to see the original submission, reference, submission time, and current operational status.']:
        ['Open Incidents and select Record Incident.','Enter the location and what happened. Attach a photo if available.','Select Save Incident. Use Update Incident later to assign a responder, classify the incident, or record a known occurrence time.'],
      links:[{label:canRecordOwn?'Open My Reports':'Open Incidents',to:canRecordOwn?'/my-incidents':'/incidents'},
        ...(ownDuties&&hasPermission(user,'incidents.prepareFormalReport')?[{label:'Prepare Reports',to:'/incident-reports'}]:[])]}]:[]),
    ...(hasPermission(user,'lostFound.record')?[{id:'items',icon:PackageSearch,label:'Record an item',description:'Lost or found, with a photo',
      title:'Record a lost or found item',stages:['Choose type','Describe item','Add photo','Save record'],
      steps:['Open Lost & Found and select Record Item. Choose Lost or Found.','Enter the item location, description, and reporter details. Include distinguishing features.','Optionally attach a photo. Use the preview to replace or remove it.','Select Save Record or use Save & Prepare Form to save the report and its document. Eligible open, unverified reports can be corrected with Edit Report.'],
      note:'Images can be up to 5 MB. Upload is available when camera capture is unavailable.',links:[{label:'Open Lost & Found',to:'/lost-found'}]}]:[]),
    ...(hasPermission(user,'lostFound.verify')?[{id:'returns',icon:Handshake,label:canRelease?'Return an item':'Review and verify a claim',
      description:canRelease?'Match, verify, and release':'Match, verify, and preview',title:canRelease?'Match and return an item':'Match and verify an item',
      stages:['Find matches','Compare reports','Verify ownership',canRelease?'Record release':'Preview Turn-over'],
      steps:['Review possible matches from the item record.','Compare identifying details, then confirm or dismiss the suggested match.','Verify ownership with the claimant in person and record the evidence.',
        canRelease?'Use Record Physical Release only after handing the item to the verified claimant. Confirm the handover details.':
        'Use the Documents tab to preview the Turn-over form for a verified Found item still in custody. The Security Head records physical release.'],
      note:'Use Confirm Recovery for an eligible Lost report. A linked Lost report becomes eligible after the Found item is returned.',links:[{label:'Open Lost & Found',to:'/lost-found'}]}]:[]),
    ...(hasPermission(user,'schedule.draft.write')?[{id:'schedule',icon:CalendarDays,label:'Prepare duty schedule',description:'Assign personnel and save a draft',title:'Prepare a weekly duty draft',
      stages:['Choose a period','Assign personnel','Preview and save'],
      steps:['Open Duty Schedule and choose Create Schedule.','Set the coverage dates and assign personnel to the predefined duties.','Preview the schedule and save the draft. Review any flagged historical assignments.'],
      note:'Resolve blocking validation issues and choose Finalize Schedule. Print UNC-FM-SO-09 for physical signatures and approval.',
      links:[{label:'Open Duty Schedule',to:'/personnel/duty-schedule'}]}]:[]),
    ...(hasPermission(user,'reports.read')?[{id:'reports',icon:ChartNoAxesColumn,label:'Analytics & reports',description:'Review figures and previews',title:'View analytics and report previews',
      stages:['View analytics','Choose period','Preview report','Print or save'],
      steps:['Open Analytics to select a date range and module and review the figures.','Open Reports, choose a reporting period and the records to include.','Select Preview Report to check the included modules and figures.','Print or save the aggregate preview as a PDF using your browser.'],
      links:[{label:'Open Analytics',to:'/analytics'},{label:'Open Reports',to:'/reports'}]}]:[]),
    {id:'questions',icon:CircleHelp,label:'Common questions',description:'Find answers to common problems',title:'Common questions',
      steps:['Cannot find a record? Review the active filters or clear them. Your search covers the records available to your account.',
        'What does * mean? Complete the required field before saving.',
        ...((canRecordOwn||hasPermission(user,'lostFound.record'))?['Photo will not load? Choose an image no larger than 5 MB and upload it if the camera is unavailable.']:[])]},
    {id:'session',icon:Info,label:'About this workspace',description:'Sign-in and session information',title:'About this workspace',
      steps:[demoMode?'Choose one of the three demo accounts on the sign-in screen.':'Sign in with your UNC ID and the credential for your role.',
        'Use Secure Logout to end your session. Records and photos remain in memory and reset when the page reloads.']},
  ]
}

export default function Help(){
  const {currentUser,demoMode}=useDemo()
  const visibleTopics=helpTopics(currentUser,demoMode)
  const [search,setSearch]=useState(''),[selected,setSelected]=useState('start')
  const guideHeading=useRef<HTMLHeadingElement>(null)
  const query=search.trim().toLowerCase()
  const matches=visibleTopics.filter(topic=>[topic.title,topic.label,...topic.steps,topic.note||''].join(' ').toLowerCase().includes(query))
  const active=matches.find(topic=>topic.id===selected)||matches[0]
  return <div className="help-page">{currentUser?.role!=='Security Guard'&&<Heading title="Help & Guide" subtitle="Choose what you want to do, then follow the numbered steps."/>}<div className="panel help-search"><label htmlFor="help-search">What do you need help with?</label><div><input id="help-search" type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search: photo, incident, schedule..."/>{search&&<button className="outline" onClick={()=>setSearch('')}>Clear search</button>}</div><p className="muted" role="status">{matches.length} help topics</p></div><nav className="help-task-grid" aria-label="Choose a help topic">{matches.map(topic=>{const Icon=topic.icon;return <button className="help-task panel" key={topic.id} aria-current={active?.id===topic.id?'true':undefined} onClick={()=>{setSelected(topic.id);requestAnimationFrame(()=>guideHeading.current?.focus())}}><span className="help-task-icon"><Icon size={22} aria-hidden="true"/></span><span><strong>{topic.label}</strong><small>{topic.description}</small></span><ChevronRight size={18} aria-hidden="true"/></button>})}</nav>{active&&<section className="panel help-guide" aria-labelledby="guide-title"><div className="help-guide-heading"><span className="help-task-icon"><active.icon size={24} aria-hidden="true"/></span><div><p className="muted">{active.stages?'Step-by-step guide':'Useful information'}</p><h2 id="guide-title" tabIndex={-1} ref={guideHeading}>{active.title}</h2></div></div>{active.stages&&<div className="help-flow" aria-hidden="true">{active.stages.map((label,index)=><span key={label}><b>{index+1}</b>{label}{index<active.stages!.length-1&&<ArrowRight size={16}/>}</span>)}</div>}<ol className={active.stages?'help-step-cards':'help-answer-cards'}>{active.steps.map((step,index)=><li key={step}>{active.stages&&<span className="help-step-number" aria-hidden="true">{index+1}</span>}<div>{active.stages&&<h3>{active.stages[index]}</h3>}<p>{step}</p></div></li>)}</ol>{active.note&&<aside className="help-note"><Info size={18} aria-hidden="true"/><p>{active.note}</p></aside>}{active.links&&<div className="help-links">{active.links.filter(link=>canAccessPath(currentUser,link.to)).map(link=><Link className="outline" key={link.to} to={link.to}>{link.label}<ArrowRight size={16} aria-hidden="true"/></Link>)}</div>}</section>}{!matches.length&&<p className="panel empty">No matching help topics. Try another word.</p>}</div>
}
