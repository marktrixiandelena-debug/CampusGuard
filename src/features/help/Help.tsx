import { useDemo } from '../../app/store'
import { canAccessPath, canUseGate, hasPermission } from '../auth/auth-data'
import type { SessionUser } from '../auth/auth-data'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  LayoutDashboard,
  DoorOpen,
  ShieldAlert,
  PackageSearch,
  Handshake,
  UsersRound,
  CalendarDays,
  UserCheck,
  ChartNoAxesColumn,
  CircleHelp,
  Info,
  ArrowRight,
  ChevronRight,
  Search,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Heading } from '../../shared/ui/ui'
import './help.css'

type Topic={
  id:string
  title:string
  icon:LucideIcon
  label:string
  description:string
  steps:string[]
  stages?:string[]
  note?:string
  links?:{label:string;to:string}[]
}

function helpTopics(user:SessionUser|null,demoMode:boolean):Topic[]{
  const overview=hasPermission(user,'dashboard.overview')
  const ownDuties=hasPermission(user,'dashboard.ownDuties')
  const monitor=hasPermission(user,'visitors.monitor')
  const visitAccess=user?.gates.some(gate=>canUseGate(user,gate))??false
  const canRelease=hasPermission(user,'lostFound.release')
  const canRecordIncidents=hasPermission(user,'incidents.review')
  const canRecordOwn=hasPermission(user,'incidents.own.read')
  const canPrepareFormal=hasPermission(user,'incidents.prepareFormalReport')
  const canReadPersonnel=hasPermission(user,'personnel.read')
  const canManagePersonnel=hasPermission(user,'personnel.write')
  const canManageAccounts=hasPermission(user,'accounts.manage')
  const deployment=hasPermission(user,'deployment.read')

  return [
    {
      id:'start',
      icon:LayoutDashboard,
      label:'Start your day',
      description:'Open your workspace',
      title:ownDuties?'Start your guard shift':'Start your day',
      stages:overview
        ?['Review alerts','Check gate & records','Review duty schedules']
        :ownDuties
          ?['Home','My Duty','Activity','Account']
          :['Check dashboard','Monitor gates','Review schedules'],
      steps:overview
        ?[
            'Open Dashboard to review items needing attention across visitors, incidents, Lost & Found, and duty schedules.',
            'Select any alert or quick action to jump directly into the filtered operational workspace.',
            'Open Personnel → Duty Schedule to review finalized rosters or upcoming weekly duty drafts.',
          ]
        :ownDuties
          ?[
              'Open Home to report an incident, view My Incidents, or manage visitors at your authorized RFID gate.',
              'Open My Duty to review finalized duty windows or switch to Legacy history. Attendance is unverified.',
              'Open Activity to review your own incident submissions and recorded visitor transactions.',
              'Open Account to view your work profile, change your PIN, or sign out.',
            ]
          :[
              'Open Dashboard to review Visitors Inside, Items in Custody, Guards Scheduled Now, and Active Personnel.',
              'Use Gate Monitoring and Weekly Duty Schedules on the dashboard to check gate activity and draft assignment progress.',
              'Use Quick Actions or the sidebar to open Gate & Visitor, My Incidents, Lost & Found, or Personnel.',
            ],
      links:[
        {label:ownDuties?'Open Home':'Open Dashboard',to:'/dashboard'},
        ...(deployment?[{label:'Open Duty Schedule',to:'/personnel/duty-schedule'}]:canReadPersonnel?[{label:'Open Personnel',to:'/personnel'}]:[]),
      ],
    },
    ...(canAccessPath(user,'/visitors')||ownDuties
      ?[{
          id:'visitors',
          icon:DoorOpen,
          label:monitor?'Monitor gate activity':'Visitor entry & exit',
          description:monitor?'Review both gates (read-only)':visitAccess?'Register, find, and check out':'Review your gate access',
          title:monitor?'Monitor campus entry and exit records':visitAccess?'Register, find, and check out visitors':'Check your visitor access',
          stages:monitor
            ?['Open Access History','Filter or search','Review access details']
            :visitAccess
              ?['Find or register','Verify & check in','Locate visit','Confirm departure']
              :['Check your gates','Get help'],
          steps:monitor
            ?[
                'Open Gate & Visitor to view read-only entry and exit records across both Gate 1 (Main) and Gate 2 (Side).',
                'Switch between All, Inside, and Exited tabs, search by visitor name, purpose, or ID, and narrow by time period or gate.',
                'Select View on any record to open Access Details, including entry/exit times, ID custody status, and responsible personnel.',
              ]
            :visitAccess
              ?[
                  ownDuties
                    ?'Select Register Visitor and enter the full name from the physical ID. Choose the suggested profile for a returning visitor.'
                    :'Select + Register Visitor and enter the full name. Select the matching profile if one exists, or confirm a separate profile after verifying identity.',
                  ownDuties
                    ?'Verify the physical ID, enter the visit purpose, and record whether you received the ID. The entry gate comes from your current RFID duty.'
                    :'Verify the physical ID, enter the visit purpose, choose the entry gate, and record whether the ID was deposited.',
                  ownDuties
                    ?'Open Visitors Inside and search by visitor name to locate an active visit.'
                    :'Use Access History (All, Inside, Exited) with search, time period, and gate filters to locate a visit. Today uses the Asia/Manila date.',
                  ownDuties
                    ?'At the original entrance, select Check Out, confirm departure, and mark the ID returned if handed back.'
                    :'Select Check Out to return any held ID and confirm departure. If an ID cannot be returned, open View and choose Check out without returning ID.',
                ]
              :[
                  'Check My Duty for your finalized RFID entrance shift. Visitor actions appear on Home while that duty is active.',
                  'Contact the Security Head if you need assistance with gate access or visitor transactions.',
                ],
          note:monitor
            ?'Detachment Officer gate monitoring is read-only across both gates. Visitor registration and check-out remain restricted to authorized gate personnel and the Security Head.'
            :ownDuties&&visitAccess
              ?'Exact name lookup can find returning visitors from either gate. Contact the Security Head for ambiguous identities or departures through a gate you cannot use.'
              :undefined,
          links:[{label:ownDuties?'Open Visitors Inside':'Open Gate & Visitor',to:'/visitors'}],
        }]
      :[]),
    ...(canRecordIncidents||canRecordOwn
      ?[{
          id:'incidents',
          icon:ShieldAlert,
          label:ownDuties?'My Incidents':canRecordOwn?'My Incidents':'Incidents & reports',
          description:canRecordOwn?'Submit and review your reports':'Record, review, and prepare formal reports',
          title:canRecordOwn?'Submit and track incident reports':'Record, manage, and finalize incident reports',
          stages:canRecordOwn
            ?['Report Incident','Enter details','Track status']
            :['Report Incident','Review & update','Resolve or reopen',...(canPrepareFormal?['Formal report']:[])],
          steps:canRecordOwn
            ?[
                'Select Report Incident from your dashboard or My Incidents. Reporting is available regardless of gate assignment.',
                'Enter the location and what happened, and attach an evidence photo if available. Your signed-in identity is recorded automatically.',
                'Select Submit Report. Open any submitted report to view the reference number, submission timestamp, and current operational status.',
              ]
            :[
                'Open Incidents and select Report Incident to log a new campus incident with location, narrative, and optional photo evidence.',
                'Select View on any incident to inspect the case timeline, update classification or responder assignment, and add follow-up case notes.',
                'Use Resolve Incident or Reopen Incident in the case panel once investigation and follow-up actions are complete.',
                ...(canPrepareFormal?['When a formal institutional report is needed, open the incident and prepare, save, or print the Formal Incident Report.']:[]),
              ],
          links:[
            {label:ownDuties||canRecordOwn?'Open My Incidents':'Open Incidents',to:canRecordOwn?'/my-incidents':'/incidents'},
            ...(canPrepareFormal&&canRecordOwn?[{label:'Open Formal Reports',to:'/incident-reports'}]:[]),
          ],
        }]
      :[]),
    ...(hasPermission(user,'lostFound.record')
      ?[{
          id:'items',
          icon:PackageSearch,
          label:'Record an item',
          description:'Lost or found, with a photo',
          title:'Record a lost or found item',
          stages:['Choose type','Describe item','Add photo','Save record'],
          steps:[
            'Open Lost & Found and select + Record Item, then choose Lost or Found.',
            'Enter the item name, category, location, description, and reporter details with distinguishing features.',
            'Optionally attach a photo (up to 5 MB). Use the preview to replace or remove it before saving.',
            'Select Save Record or Save & Prepare Form to log the report and generate its document. Open, unverified reports can still be corrected with Edit Report.',
          ],
          note:'Images can be up to 5 MB. File upload is available whenever camera capture is unavailable.',
          links:[{label:'Open Lost & Found',to:'/lost-found'}],
        }]
      :[]),
    ...(hasPermission(user,'lostFound.verify')
      ?[{
          id:'returns',
          icon:Handshake,
          label:canRelease?'Return an item':'Review and verify a claim',
          description:canRelease?'Match, verify, and release':'Match, verify, and preview form',
          title:canRelease?'Match, verify, and return an item':'Match and verify a Lost & Found claim',
          stages:['Find matches','Compare details','Verify ownership',canRelease?'Record release':'Preview Turn-over'],
          steps:[
            'Open a Found or Lost item record and review suggested possible matches.',
            'Compare identifying details and photos, then confirm or dismiss each suggested match.',
            'Verify ownership with the claimant in person and record the verification details.',
            canRelease
              ?'Use Record Physical Release only after handing the item to the verified claimant and confirming handover details.'
              :'Open the verified Found item and select Preview Turn-over Form. Physical release is recorded by the Security Head.',
          ],
          note:'Use Confirm Recovery for an eligible Lost report once its linked Found item has been returned.',
          links:[{label:'Open Lost & Found',to:'/lost-found'}],
        }]
      :[]),
    ...(canReadPersonnel
      ?[{
          id:'personnel',
          icon:UsersRound,
          label:'Personnel directory',
          description:canManagePersonnel?'Profiles, designations, and status':'Directory and work profiles',
          title:canManagePersonnel?'Manage security personnel records':'Review the personnel directory',
          stages:canManagePersonnel
            ?['Search directory','Add or edit profile','Manage photo','Update status']
            :['Search directory','Open profile','Check duty schedule'],
          steps:canManagePersonnel
            ?[
                'Open Personnel to search by name or official UNC ID and filter by status (Active / Inactive) or designation.',
                'Select + Add Personnel or Edit Profile to maintain official UNC ID, name, contact number, optional designation (SP, SPO, LSP), and optional organizational responsibility (Detachment Commander, Security Head).',
                'Open View Profile to upload or update a portrait photo and review linked account eligibility.',
                'Use Deactivate Personnel or Reactivate Personnel to update employment status while preserving historical records.',
              ]
            :[
                'Open Personnel to search active and inactive security personnel by name or UNC ID and filter by status or designation.',
                'Select View Profile to review a person\'s designation, organizational responsibility, and current status.',
                'Switch to the Duty Schedule tab inside a profile to check finalized effective duties.',
              ],
          note:canManagePersonnel
            ?'Designation and organizational responsibility are optional and do not alter system account permissions. The bootstrap Security Head profile remains active.'
            :'Personnel profiles in the Detachment Officer workspace are read-only.',
          links:[{label:'Open Personnel',to:'/personnel'}],
        }]
      :[]),
    ...(hasPermission(user,'schedule.draft.write')
      ?[{
          id:'schedule',
          icon:CalendarDays,
          label:'Prepare duty schedule',
          description:'Assign personnel and finalize drafts',
          title:'Prepare a weekly duty schedule',
          stages:['Choose period','Assign personnel','Validate & finalize','Print UNC-FM-SO-09'],
          steps:[
            'Open Personnel → Duty Schedule and select Create Schedule to start a weekly duty draft.',
            'Set the coverage dates and assign active personnel to each post in the fixed weekly duty template.',
            'Save the draft as you work, resolve any flagged conflicts or unavailable personnel, and choose Finalize Schedule when ready.',
            'Print the finalized UNC Weekly Duty Details (UNC-FM-SO-09) for physical signatures and institutional approval.',
          ],
          note:'Scheduled assignments do not establish physical attendance; attendance remains unverified in the system.',
          links:[{label:'Open Duty Schedule',to:'/personnel/duty-schedule'}],
        }]
      :[]),
    ...(canManageAccounts
      ?[{
          id:'accounts',
          icon:UserCheck,
          label:'User accounts',
          description:'Roles, gate access, and credentials',
          title:'Manage system user accounts',
          stages:['Check eligibility','Create account','Set role & gates','Manage access'],
          steps:[
            'Ensure the person has an Active profile in the Personnel Directory before creating a linked system account.',
            'Open User Accounts and select + Create Account, then link the active personnel record.',
            'Assign the account role (Security Head, Detachment Officer, or Security Guard), configure gate permissions if applicable, and set the initial password or 6-digit PIN.',
            'Use the row menu to edit role/gate settings, reset credentials, or enable/disable an account without deleting historical activity.',
          ],
          note:'Deactivating a personnel record automatically suspends sign-in eligibility for its linked account.',
          links:[{label:'Open User Accounts',to:'/accounts'}],
        }]
      :[]),
    ...(hasPermission(user,'reports.read')
      ?[{
          id:'reports',
          icon:ChartNoAxesColumn,
          label:'Reports & analytics',
          description:'Review metrics and print previews',
          title:'View analytics and generate reports',
          stages:['Review analytics','Choose period','Preview report','Print or save PDF'],
          steps:[
            'Open Reports & Analytics to inspect live operational counts and trends derived directly from campus records.',
            'Filter by date range or module to compare visitor entries, incidents, and Lost & Found outcomes.',
            'Open the printable Reports view, select the reporting period and modules to include, and generate a preview.',
            'Use your browser\'s print dialog to print or save the aggregate operational report as a PDF.',
          ],
          links:[
            {label:'Open Analytics',to:'/analytics'},
            {label:'Open Reports',to:'/reports'},
          ],
        }]
      :[]),
    {
      id:'questions',
      icon:CircleHelp,
      label:'Common questions',
      description:'Answers to common issues',
      title:'Common questions',
      steps:[
        'Cannot find a record? Check the active status tabs (All, Inside, Exited, Open, Resolved), date range, and gate filters, or select Clear filters.',
        'What does * mean on a form? Fields marked with * are required before the record can be saved.',
        'Why is a button unavailable or read-only? Actions depend on your signed-in role and active gate duty authorization.',
        ...((canRecordOwn||hasPermission(user,'lostFound.record'))
          ?['Photo will not load? Choose an image no larger than 5 MB and use file upload if camera access is blocked or unavailable.']
          :[]),
      ],
    },
    {
      id:'session',
      icon:Info,
      label:'About this workspace',
      description:'Sign-in and session details',
      title:'About this workspace',
      steps:[
        user
          ?`You are signed in as ${user.name} (${user.role}). Navigation and actions are scoped automatically to your role permissions.`
          :'Sign in with your UNC ID and the credential for your assigned role.',
        demoMode
          ?'Demo mode is active with realistic presentation data. Use the sign-in screen to switch between Security Head, Detachment Officer, and Security Guard accounts.'
          :'Use your institutional UNC ID and password (or 6-digit PIN for Security Guard accounts) to sign in.',
        'Use Secure Logout in the sidebar or profile menu to end your session cleanly.',
      ],
    },
  ]
}

export default function Help(){
  const {currentUser,demoMode}=useDemo()
  const visibleTopics=helpTopics(currentUser,demoMode)
  const [search,setSearch]=useState('')
  const [selected,setSelected]=useState('start')
  const guideHeading=useRef<HTMLHeadingElement>(null)
  const query=search.trim().toLowerCase()
  const matches=visibleTopics.filter(topic=>[topic.title,topic.label,topic.description,...topic.steps,topic.note||''].join(' ').toLowerCase().includes(query))
  const active=matches.find(topic=>topic.id===selected)||matches[0]
  const accessibleLinks=active?.links?.filter(link=>canAccessPath(currentUser,link.to))??[]

  return <div className="help-page">
    {currentUser?.role!=='Security Guard'&&<Heading title="Help & Guide" subtitle="Choose a topic to follow step-by-step instructions for your workspace."/>}

    <div className="help-workspace">
      <aside className="panel help-rail" aria-label="Help topics">
        <div className="help-rail-search">
          <label htmlFor="help-search">What do you need help with?</label>
          <div className="help-search-field">
            <Search size={16} aria-hidden="true"/>
            <input id="help-search" type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search topics or steps..."/>
            {search&&<button type="button" className="text-button help-search-clear" onClick={()=>setSearch('')}>Clear</button>}
          </div>
          <p className="muted" role="status">{matches.length} {matches.length===1?'topic':'topics'} available</p>
        </div>

        {matches.length>0
          ?<nav className="help-topic-list" aria-label="Choose a help topic">
              {matches.map(topic=>{
                const Icon=topic.icon
                return <button
                  type="button"
                  className="help-task"
                  key={topic.id}
                  aria-current={active?.id===topic.id?'true':undefined}
                  onClick={()=>{setSelected(topic.id);requestAnimationFrame(()=>guideHeading.current?.focus())}}
                >
                  <span className="help-task-icon"><Icon size={19} aria-hidden="true"/></span>
                  <span className="help-task-copy">
                    <strong>{topic.label}</strong>
                    <small>{topic.description}</small>
                  </span>
                  <ChevronRight size={16} className="help-task-chevron" aria-hidden="true"/>
                </button>
              })}
            </nav>
          :<div className="help-rail-empty">
              <p className="muted">No matching help topics.</p>
              <button type="button" className="outline" onClick={()=>setSearch('')}>Reset search</button>
            </div>}
      </aside>

      <div className="help-main">
        {active
          ?<section className="panel help-guide" aria-labelledby="guide-title">
              <header className="help-guide-header">
                <div className="help-guide-heading">
                  <span className="help-guide-icon"><active.icon size={24} aria-hidden="true"/></span>
                  <div>
                    <p className="muted">{active.stages?'Step-by-step guide':'Reference guide'}</p>
                    <h2 id="guide-title" tabIndex={-1} ref={guideHeading}>{active.title}</h2>
                  </div>
                </div>
                {accessibleLinks.length>0&&<div className="help-links">
                  {accessibleLinks.map(link=><Link className="outline" key={link.to} to={link.to}>{link.label}<ArrowRight size={15} aria-hidden="true"/></Link>)}
                </div>}
              </header>

              {active.stages&&<div className="help-flow" aria-hidden="true">
                {active.stages.map((label,index)=><span key={label}>
                  <b>{index+1}</b>
                  {label}
                  {index<active.stages!.length-1&&<ArrowRight size={14}/>}
                </span>)}
              </div>}

              <ol className={active.stages?`help-step-cards${active.steps.length>=4?' is-two-col':''}`:'help-answer-cards'}>
                {active.steps.map((step,index)=><li key={step}>
                  {active.stages&&<span className="help-step-number" aria-hidden="true">{index+1}</span>}
                  <div>
                    {active.stages&&<h3>{active.stages[index]}</h3>}
                    <p>{step}</p>
                  </div>
                </li>)}
              </ol>

              {active.note&&<aside className="help-note">
                <Info size={18} aria-hidden="true"/>
                <p>{active.note}</p>
              </aside>}
            </section>
          :<div className="panel empty help-empty-state">
              <strong>No matching help topics</strong>
              <p className="muted">Try another keyword such as visitor, incident, photo, schedule, or account.</p>
              <button type="button" className="outline" onClick={()=>setSearch('')}>Clear search</button>
            </div>}
      </div>
    </div>
  </div>
}
