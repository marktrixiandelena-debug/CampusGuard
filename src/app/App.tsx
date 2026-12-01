import { useEffect, useRef, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, Outlet, useNavigate, useLocation } from 'react-router'
import { Menu, LogOut, PanelLeftClose, PanelLeftOpen, ShieldCheck, X } from 'lucide-react'
import '../styles/App.css'
import '../styles/modules.css'
import '../styles/refinements.css'
import Dashboard from '../features/dashboard/Dashboard'
import Help from '../features/help/Help'
import Visitors, { GuardVisitors } from '../features/visitors/Visitors'
import LostFound from '../features/lost-found/LostFound'
import Personnel from '../features/personnel/Personnel'
import Incidents from '../features/incidents/Incidents'
import MyIncidents from '../features/incidents/MyIncidents'
import IncidentReports from '../features/incidents/IncidentReports'
import { lazy, Suspense, useLayoutEffect } from 'react'
const Analytics=lazy(()=>import('../features/reporting/Analytics'))
const Reports=lazy(()=>import('../features/reporting/Reports'))
import { DemoProvider } from './DemoProvider'
import { useDemo } from './store'
import { canAccessPath, hasPermission } from '../features/auth/auth-data'
import { appNavigation } from './navigation'
import Login from '../features/auth/Login'
import GuardAccounts from '../features/auth/GuardAccounts'
import GuardDashboard, { GuardShell, GuardDuty, GuardActivity, GuardAccount } from '../features/dashboard/GuardDashboard'
import OfficerDashboard from '../features/dashboard/OfficerDashboard'
import '../styles/interactions.css'
import '../styles/modal-density.css'
import '../styles/modal-typography.css'
import '../styles/page-hierarchy.css'

function ProtectedShell({historyOwners}:{historyOwners:Map<string,string>}){
  const {currentUser,sessionKey}=useDemo(),location=useLocation()
  const owner=historyOwners.get(location.key)
  const stale=!!owner&&owner!==sessionKey
  const accessible=!!sessionKey&&canAccessPath(currentUser,location.pathname)
  useLayoutEffect(()=>{
    if(sessionKey&&accessible&&!stale&&location.key!=='default')historyOwners.set(location.key,sessionKey)
  },[accessible,historyOwners,location.key,sessionKey,stale])
  if(!sessionKey)return <Navigate to="/login" replace/>
  if(!accessible)return <Navigate to="/dashboard" replace state={
    currentUser?.role==='Security Guard'&&location.pathname.replace(/\/+$/,'')==='/visitors'?{gateDutyRequired:true}:{accessDenied:true}
  }/>
  if(stale)return <Navigate to={{pathname:location.pathname,search:'',hash:''}} replace state={null}/>
  return currentUser?.role==='Security Guard'?<GuardShell key={sessionKey}/>:<Shell key={sessionKey}/>
}
function VisitorWorkspace(){
  const {gateDutyId,currentUser}=useDemo()
  return currentUser?.role==='Security Guard'?<GuardVisitors key={gateDutyId}/>:<Visitors key={gateDutyId}/>
}
function RoleDashboard(){
  const {currentUser}=useDemo()
  if(hasPermission(currentUser,'dashboard.overview'))return <Dashboard/>
  if(hasPermission(currentUser,'dashboard.ownDuties'))return <GuardDashboard/>
  return currentUser?.role==='Detachment Officer'?<OfficerDashboard/>:null
}
function Shell(){
  const navigate=useNavigate(), location=useLocation()
  const db=useDemo(),user=db.currentUser!
  const navigation=appNavigation.map(group=>({...group,links:group.links.filter(link=>canAccessPath(user,link.to))})).filter(group=>group.links.length)
  const initials=user.name.split(' ').filter(Boolean).map(part=>part[0]).filter((_,index,parts)=>index===0||index===parts.length-1).join('')
  const [drawer,setDrawer]=useState(false),[collapsed,setCollapsed]=useState(false)
  const [mobile,setMobile]=useState(()=>matchMedia('(max-width:1023px)').matches)
  const sidebar=useRef<HTMLElement>(null),menu=useRef<HTMLButtonElement>(null),main=useRef<HTMLElement>(null)
  useEffect(()=>{const media=matchMedia('(max-width:1023px)');const change=()=>{setMobile(media.matches);if(!media.matches)setDrawer(false)};media.addEventListener('change',change);return()=>media.removeEventListener('change',change)},[])
  useEffect(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const animation=main.current?.animate([{opacity:.65},{opacity:1}],{duration:200,easing:'ease-out'})
    return()=>animation?.cancel()
  },[location.pathname])
  useEffect(()=>{const title=location.pathname.startsWith('/personnel')?'Security Personnel':({'/dashboard':'Security Dashboard','/visitors':'Gate & Visitor Management','/incidents':'Incidents','/incident-reports':'Prepare Reports','/my-incidents':'My Incidents','/lost-found':'Lost & Found','/analytics':'Security Analytics','/reports':'Security Reports','/help':'Help & Guide','/accounts':'User Accounts'} as Record<string,string>)[location.pathname]||'Dashboard';document.title=`CampusGuard | ${title}`},[location.pathname])
  useEffect(()=>{
    if(!drawer||!mobile)return
    const overflow=document.body.style.overflow,opener=menu.current
    document.body.style.overflow='hidden'
    sidebar.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();setDrawer(false)}
      if(event.key==='Tab'){
        const buttons=sidebar.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
        if(!buttons?.length)return
        const first=buttons[0],last=buttons[buttons.length-1]
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
      }
    }
    window.addEventListener('keydown',onKey)
    return()=>{document.body.style.overflow=overflow;window.removeEventListener('keydown',onKey);opener?.focus()}
  },[drawer,mobile])
  return <div className={'application'+(collapsed?' sidebar-collapsed':'')}>
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <button className={'scrim'+(drawer?' visible':'')} tabIndex={-1} aria-label="Close navigation" aria-hidden={!drawer} onClick={()=>setDrawer(false)}/>
    <aside id="main-navigation" ref={sidebar} className={drawer?'sidebar open':'sidebar'} inert={mobile&&!drawer} role={mobile&&drawer?'dialog':undefined} aria-modal={mobile&&drawer?true:undefined} aria-label="University Security Office navigation">
      <div className="university"><span className="university-mark"><ShieldCheck size={28} aria-hidden="true"/></span><div className="university-copy"><strong>University Security Office</strong><small>University of Nueva Caceres</small></div><button type="button" className="drawer-close" aria-label="Close navigation" onClick={()=>setDrawer(false)}><X size={20}/></button></div>
      <nav aria-label="Main navigation">{navigation.map(group=><section key={group.title}><h2>{group.title}</h2>{group.links.map(link=><button key={link.to} aria-label={link.label} aria-current={(location.pathname===link.to||(link.to==='/analytics'&&location.pathname==='/reports')||(link.to==='/personnel'&&location.pathname.startsWith('/personnel/')))?'page':undefined} onClick={()=>{navigate(link.to);setDrawer(false)}}><link.icon className="sidebar-icon" aria-hidden="true"/><span className="nav-label">{link.label}</span></button>)}</section>)}</nav>
      <div className="sidebar-footer"><button aria-label="Secure Logout" onClick={()=>{db.logout();navigate('/login',{replace:true})}}><LogOut className="sidebar-icon" aria-hidden="true"/><span className="nav-label">Secure Logout</span></button></div>
    </aside>
    <div className="workspace" inert={mobile&&drawer}><header className="app-header"><button ref={menu} className="menu-button" aria-label="Open navigation" aria-expanded={drawer} aria-controls="main-navigation" onClick={()=>setDrawer(true)}><Menu size={20}/></button><button className="sidebar-toggle" aria-label={collapsed?'Expand sidebar':'Collapse sidebar'} aria-expanded={!collapsed} aria-controls="main-navigation" onClick={()=>setCollapsed(value=>!value)}>{collapsed?<PanelLeftOpen size={20}/>:<PanelLeftClose size={20}/>}</button><div className="brand"><div><strong>CampusGuard</strong><small>University Security Office MIS</small></div></div><div className="account"><div className="avatar" aria-hidden="true">{initials}</div><div className="identity"><strong title={user.name}>{user.name}</strong><small>{user.role}</small></div></div></header>
    <main id="main-content" ref={main} tabIndex={-1}>{location.state?.accessDenied&&<p className="route-notice" role="status">Your account does not have access to that page.</p>}<Outlet/></main></div></div>
}
export default function App(){
  const [historyOwners]=useState(()=>new Map<string,string>())
  return <DemoProvider><BrowserRouter><Suspense fallback={<p className="empty">Loading CampusGuard…</p>}><Routes><Route path="/login" element={<Login/>}/><Route element={<ProtectedShell historyOwners={historyOwners}/>}><Route path="/dashboard" element={<RoleDashboard/>}/><Route path="/visitors" element={<VisitorWorkspace/>}/><Route path="/lost-found" element={<LostFound/>}/><Route path="/personnel/*" element={<Personnel/>}/><Route path="/incidents" element={<Incidents/>}/><Route path="/incident-reports" element={<IncidentReports/>}/><Route path="/my-incidents" element={<MyIncidents/>}/><Route path="/my-duty" element={<GuardDuty/>}/><Route path="/my-activity" element={<GuardActivity/>}/><Route path="/my-account" element={<GuardAccount/>}/><Route path="/analytics" element={<Analytics/>}/><Route path="/reports" element={<Reports/>}/><Route path="/help" element={<Help/>}/><Route path="/accounts" element={<GuardAccounts/>}/><Route path="*" element={<Navigate to="/dashboard" replace/>}/></Route></Routes></Suspense></BrowserRouter></DemoProvider>
}

