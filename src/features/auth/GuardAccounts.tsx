import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Navigate } from 'react-router'
import { KeyRound, MoreHorizontal, ShieldBan, ShieldCheck, UserRound } from 'lucide-react'
import { useDemo } from '../../app/store'
import { accountName, hasPermission } from './auth-data'
import type { AccountChange, AccountSummary } from './auth-data'
import { Badge, Field, Footer, Heading, Modal, Panel, SearchBox, Select } from '../../shared/ui/ui'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import './accounts.css'

type AccountStage='create'|'edit'|'reset'|'disable'|null
type ProvisionedRole=Extract<AccountChange,{kind:'create'}>['role']

function initialsOf(name:string){
  return name.split(' ').filter(Boolean).map(part=>part[0]).filter((_,index,parts)=>index===0||index===parts.length-1).join('').toUpperCase()
}

export default function GuardAccounts(){
  const db=useDemo()
  const [stage,setStage]=useState<AccountStage>(null)
  const [selectedId,setSelectedId]=useState('')
  const [search,setSearch]=useState('')
  const [roleFilter,setRoleFilter]=useState('All Roles')
  const [statusFilter,setStatusFilter]=useState('All Status')
  const [menuId,setMenuId]=useState<string|null>(null)
  const [menuPos,setMenuPos]=useState<{top:number;right:number;above:boolean}|null>(null)
  const [request,setRequest]=useState('')
  const [createRole,setCreateRole]=useState<ProvisionedRole>('Security Guard')
  const [editFormalReport,setEditFormalReport]=useState(false)
  const [editEnabled,setEditEnabled]=useState(true)
  const [dismissedRequest,setDismissedRequest]=useState('')
  const locked=useRef(false),handled=useRef(''),formRef=useRef<HTMLFormElement>(null)
  const menuContainer=useRef<HTMLDivElement>(null),menuList=useRef<HTMLDivElement>(null),menuTrigger=useRef<HTMLButtonElement|null>(null)

  const result=db.authResult?.requestId===request?db.authResult:null
  const successfulRequest=result?.ok?request:''
  const busy=!!request&&!result
  const errors=result?.errors||{}
  const selected=db.accounts.find(account=>account.id===selectedId)
  const selectedPerson=db.people.find(person=>person.id===selected?.personId)

  const accountStatus=(account:AccountSummary)=>{
    const person=db.people.find(row=>row.id===account.personId)
    return !account.enabled?'Disabled':person?.status!=='Active'?'Personnel inactive':'Active'
  }
  const canPrepareReports=(account:AccountSummary)=>
    hasPermission({role:account.role,prepareFormalReport:account.prepareFormalReport},'incidents.prepareFormalReport')

  const query=search.trim().toLowerCase()
  const accounts=db.accounts.filter(account=>{
    const person=db.people.find(row=>row.id===account.personId)
    const status=accountStatus(account)
    return (roleFilter==='All Roles'||account.role===roleFilter)
      &&(statusFilter==='All Status'||status===statusFilter)
      &&`${accountName(account,db.people)} ${account.role} ${person?.uncId??''}`.toLowerCase().includes(query)
  })
  const eligible=db.people.filter(person=>person.status==='Active'&&!db.accounts.some(account=>account.personId===person.id))
  const isPin=(stage==='create'?createRole:selected?.role)==='Security Guard'
  const isHead=selected?.role==='Security Head'
  const credentialLabel=isPin?'PIN':'Password'
  const resetTitle=isHead?'Change Own Password':isPin?'Reset PIN':'Reset Password'

  useEffect(()=>{
    if(!request||!result||handled.current===request)return
    handled.current=request;locked.current=false
    if(!result.ok)requestAnimationFrame(()=>formRef.current?.querySelector<HTMLElement>('[aria-invalid=true],.account-form-error')?.focus())
  },[request,result])
  useEffect(()=>{
    if(!successfulRequest)return
    const timer=window.setTimeout(()=>setDismissedRequest(successfulRequest),2500)
    return ()=>window.clearTimeout(timer)
  },[successfulRequest])
  useEffect(()=>{
    if(!menuId)return
    const first=menuList.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')
    first?.focus()
    const onPointer=(event:PointerEvent)=>{
      const target=event.target as Node
      if(!menuContainer.current?.contains(target)&&!menuList.current?.contains(target))setMenuId(null)
    }
    const onViewport=()=>setMenuId(null)
    const onKey=(event:KeyboardEvent)=>{
      const items=Array.from(menuList.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')??[])
      if(!items.length)return
      const index=items.indexOf(document.activeElement as HTMLButtonElement)
      if(event.key==='Escape'){event.preventDefault();setMenuId(null);menuTrigger.current?.focus()}
      else if(event.key==='ArrowDown'){event.preventDefault();items[(index+1+items.length)%items.length]?.focus()}
      else if(event.key==='ArrowUp'){event.preventDefault();items[(index-1+items.length)%items.length]?.focus()}
      else if(event.key==='Home'){event.preventDefault();items[0]?.focus()}
      else if(event.key==='End'){event.preventDefault();items[items.length-1]?.focus()}
      else if(event.key==='Tab'){setMenuId(null)}
    }
    document.addEventListener('pointerdown',onPointer)
    window.addEventListener('keydown',onKey)
    window.addEventListener('resize',onViewport)
    window.addEventListener('scroll',onViewport,true)
    return()=>{
      document.removeEventListener('pointerdown',onPointer)
      window.removeEventListener('keydown',onKey)
      window.removeEventListener('resize',onViewport)
      window.removeEventListener('scroll',onViewport,true)
    }
  },[menuId])

  if(!hasPermission(db.currentUser,'accounts.manage'))return <Navigate to="/dashboard" replace/>

  function open(next:AccountStage,id=''){
    const target=db.accounts.find(account=>account.id===id)
    setMenuId(null)
    setSelectedId(id)
    setRequest('')
    locked.current=false
    setStage(next)
    setCreateRole('Security Guard')
    if(next==='edit'&&target){
      setEditFormalReport(target.prepareFormalReport)
      setEditEnabled(target.enabled)
    }
  }
  function commit(change:AccountChange){
    if(locked.current)return
    locked.current=true
    setRequest(db.manageAccount(change))
  }
  function saveEdit(){
    if(!selected||locked.current)return
    const formalChanged=selected.role==='Detachment Officer'&&editFormalReport!==selected.prepareFormalReport
    const enabledChanged=selected.role!=='Security Head'&&editEnabled!==selected.enabled
    if(!formalChanged&&!enabledChanged){setStage(null);return}
    locked.current=true
    let lastRequest=''
    if(formalChanged)lastRequest=db.manageAccount({kind:'formalReport',accountId:selected.id,granted:editFormalReport})
    if(enabledChanged)lastRequest=db.manageAccount({kind:'enabled',accountId:selected.id,enabled:editEnabled})
    setRequest(lastRequest)
  }

  const filtered=!!(query||roleFilter!=='All Roles'||statusFilter!=='All Status')
  const countLabel=filtered?`${accounts.length} of ${db.accounts.length} accounts`:`${db.accounts.length} ${db.accounts.length===1?'account':'accounts'}`
  const clearFilters=()=>{setSearch('');setRoleFilter('All Roles');setStatusFilter('All Status')}
  const empty=<div className="empty"><strong>No user accounts match your filters.</strong>{filtered&&<button className="outline" type="button" onClick={clearFilters}>Clear filters</button>}</div>

  const rowActions=(account:AccountSummary,surface:'table'|'card')=>{
    const name=accountName(account,db.people)
    const key=`${surface}:${account.id}`
    const openMenu=menuId===key
    const resetLabel=account.role==='Security Head'?'Change Own Password':account.role==='Security Guard'?'Reset PIN':'Reset Password'
    return <div className="account-actions-cell" ref={openMenu?menuContainer:undefined}>
      <button type="button" className="outline account-edit-btn" aria-label={`Edit ${name}`} onClick={()=>open('edit',account.id)}>Edit</button>
      <div className="account-more-wrap">
        <button type="button" className="outline account-more-btn" aria-label={`More actions for ${name}`} aria-haspopup="menu" aria-expanded={openMenu}
          onClick={event=>{
            menuTrigger.current=event.currentTarget
            if(openMenu){setMenuId(null);return}
            const rect=event.currentTarget.getBoundingClientRect()
            const above=rect.bottom+116>window.innerHeight&&rect.top>120
            setMenuPos({top:above?rect.top-4:rect.bottom+4,right:Math.max(8,window.innerWidth-rect.right),above})
            setMenuId(key)
          }}><MoreHorizontal size={16} aria-hidden="true"/></button>
        {openMenu&&menuPos&&createPortal(<div ref={menuList} className={'account-action-menu'+(menuPos.above?' account-action-menu-above':'')}
          style={{top:menuPos.top,right:menuPos.right}} role="menu" aria-label={`Actions for ${name}`}>
          <button type="button" role="menuitem" onClick={()=>open('reset',account.id)}><KeyRound size={15} aria-hidden="true"/>{resetLabel}</button>
          {account.role!=='Security Head'&&(account.enabled
            ?<button type="button" role="menuitem" className="account-menu-danger" onClick={()=>open('disable',account.id)}><ShieldBan size={15} aria-hidden="true"/>Disable Account</button>
            :<button type="button" role="menuitem" onClick={()=>{setMenuId(null);commit({kind:'enabled',accountId:account.id,enabled:true})}}><ShieldCheck size={15} aria-hidden="true"/>Enable Account</button>)}
        </div>,document.body)}
      </div>
    </div>
  }

  const editDirty=!!selected&&((selected.role==='Detachment Officer'&&editFormalReport!==selected.prepareFormalReport)||(selected.role!=='Security Head'&&editEnabled!==selected.enabled))

  return <div className="guard-accounts">
    <Heading title="User Accounts" subtitle="Manage personnel sign-in and permissions." action={<button className="primary" type="button" onClick={()=>open('create')}>+ Create Account</button>}/>
    {result?.ok&&dismissedRequest!==request&&<p className="visitor-success" role="status">{result.message}</p>}
    <Panel title="Account Directory" action={<span className="account-count" role="status">{countLabel}</span>}>
      <div className="account-toolbar">
        <div className="account-toolbar-search"><SearchBox value={search} change={setSearch} placeholder="Search name, role or UNC ID..."/></div>
        <Select label="Filter by role" value={roleFilter} change={setRoleFilter} options={['All Roles','Security Head','Detachment Officer','Security Guard']}/>
        <Select label="Filter by status" value={statusFilter} change={setStatusFilter} options={['All Status','Active','Disabled','Personnel inactive']}/>
      </div>
      <ResponsiveRecords label="User accounts" records={accounts.map(account=>{
        const person=db.people.find(row=>row.id===account.personId)
        const name=accountName(account,db.people)
        const status=accountStatus(account)
        const prepare=canPrepareReports(account)
        return {
          id:account.id,
          title:name,
          badges:<Badge value={status}/>,
          metadata:[
            ...(person?.uncId?[{label:'UNC ID',value:person.uncId}]:[]),
            {label:'Account Role',value:account.role},
            {label:'Can Prepare Reports',value:prepare?'Yes':'No'},
          ],
          actions:rowActions(account,'card'),
        }
      })} empty={empty}>
        <div className="table-scroll account-table-wrap">
          <table className="record-table-compact record-table-headers account-directory-table" aria-label="User accounts">
            <thead>
              <tr>
                <th scope="col">Personnel</th>
                <th scope="col">Account Role</th>
                <th scope="col">Can Prepare Reports</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts.length?accounts.map(account=>{
                const person=db.people.find(row=>row.id===account.personId)
                const name=accountName(account,db.people)
                const status=accountStatus(account)
                const prepare=canPrepareReports(account)
                return <tr key={account.id} data-account-id={account.id}>
                  <td>
                    <div className="account-person-cell">
                      <span className="account-avatar" aria-hidden="true">
                        {person?.photo?<img src={person.photo} alt=""/>:initialsOf(name)}
                      </span>
                      <div className="account-person-copy">
                        <strong>{name}</strong>
                        {person?.uncId&&<span>{person.uncId}</span>}
                      </div>
                    </div>
                  </td>
                  <td>{account.role}</td>
                  <td><span className={prepare?'account-perm-yes':'account-perm-no'}>{prepare?'Yes':'No'}</span></td>
                  <td><Badge value={status}/></td>
                  <td>{rowActions(account,'table')}</td>
                </tr>
              }):<tr><td colSpan={5}>{empty}</td></tr>}
            </tbody>
          </table>
        </div>
      </ResponsiveRecords>
    </Panel>
    {!stage&&result&&!result.ok&&<p className="error-text" role="alert">{Object.values(errors).join(' ')}</p>}

    {stage&&!result?.ok&&<Modal
      key={stage+'|'+selectedId}
      title={stage==='create'?'Create Account':stage==='edit'?'Edit Account':stage==='reset'?resetTitle:'Disable Account'}
      className={stage==='edit'||stage==='create'?'account-form-modal':''}
      close={()=>setStage(null)}
    >{dismiss=><>
      {stage==='create'&&!eligible.length?<><p>No active personnel without an account are available. Add an active personnel profile first, then return here.</p><Footer close={dismiss}/></>:<form noValidate ref={formRef} onSubmit={event=>{
        event.preventDefault()
        if(stage==='edit'){saveEdit();return}
        const data=new FormData(event.currentTarget),credential=String(data.get('credential')??'')
        if(stage==='create')commit({kind:'create',role:createRole,personId:String(data.get('personId')??''),credential})
        else if(selected&&stage==='reset')commit({kind:'reset',accountId:selected.id,credential,confirmation:String(data.get('confirmation')??''),
          currentCredential:isHead?String(data.get('currentCredential')??''):undefined})
        else if(selected&&stage==='disable')commit({kind:'enabled',accountId:selected.id,enabled:false})
      }}>
        {selected&&<div className="account-profile-card">
          <span className="account-avatar" aria-hidden="true">
            {selectedPerson?.photo?<img src={selectedPerson.photo} alt=""/>:<UserRound size={18}/>}
          </span>
          <div className="account-person-copy">
            <strong>{accountName(selected,db.people)}</strong>
            {selectedPerson?.uncId&&<span>UNC ID: {selectedPerson.uncId}</span>}
          </div>
        </div>}

        {stage==='create'&&<>
          <Field label="Account Role *"><select name="role" value={createRole} onChange={event=>{setCreateRole(event.target.value as ProvisionedRole);setRequest('')}}>
            <option>Security Guard</option><option>Detachment Officer</option>
          </select></Field>
          <Field label="Personnel Profile *"><select name="personId" required defaultValue="" aria-invalid={!!errors.personId} aria-describedby={errors.personId?'account-person-error':undefined}>
            <option value="">Select active personnel</option>{eligible.map(person=><option key={person.id} value={person.id}>{person.name} ({person.uncId})</option>)}
          </select>{errors.personId&&<small className="error-text" id="account-person-error">{errors.personId}</small>}</Field>
        </>}

        {stage==='edit'&&selected&&<>
          <Field label="Account Role">
            <select aria-label="Account Role" value={selected.role} disabled>
              <option value={selected.role}>{selected.role}</option>
            </select>
          </Field>
          <fieldset className="account-form-group">
            <legend>Permissions</legend>
            <label className="account-checkbox-row">
              <input type="checkbox"
                checked={selected.role==='Security Head'?true:selected.role==='Detachment Officer'?editFormalReport:false}
                disabled={selected.role!=='Detachment Officer'}
                onChange={event=>setEditFormalReport(event.target.checked)}/>
              <span>Can prepare formal incident reports</span>
            </label>
            <p className="account-field-hint">
              {selected.role==='Security Head'?'Included with the Security Head role.':
                selected.role==='Detachment Officer'?'Allows report preparation subject to existing authorization and assignment rules.':
                'Not available for Security Guard accounts.'}
            </p>
          </fieldset>
          <fieldset className="account-form-group">
            <legend>Account Status</legend>
            <div className="account-radio-group">
              <label className="account-radio-option">
                <input type="radio" name="accountStatus" checked={editEnabled}
                  disabled={isHead||(selectedPerson?.status!=='Active'&&!selected.enabled)}
                  onChange={()=>setEditEnabled(true)}/>
                <span>Active</span>
              </label>
              <label className="account-radio-option">
                <input type="radio" name="accountStatus" checked={!editEnabled}
                  disabled={isHead}
                  onChange={()=>setEditEnabled(false)}/>
                <span>Disabled</span>
              </label>
            </div>
            {isHead&&<p className="account-field-hint">The Security Head account must remain active.</p>}
            {!isHead&&selectedPerson?.status!=='Active'&&<p className="account-field-hint">Activate the personnel profile before enabling this account.</p>}
          </fieldset>
        </>}

        {stage==='reset'&&isHead&&<>
          <p className="muted">Changing your password signs you out. Sign in again with the new password.</p>
          <Field label="Current Password *">
            <input name="currentCredential" type="password" required autoComplete="current-password"
              aria-invalid={!!errors.currentCredential} aria-describedby={errors.currentCredential?'account-current-credential-error':undefined}/>
            {errors.currentCredential&&<small className="error-text" id="account-current-credential-error">{errors.currentCredential}</small>}
          </Field>
        </>}
        {(stage==='create'||stage==='reset')&&<Field label={(stage==='create'?'Initial ':'New ')+credentialLabel+' *'}>
          <input key={isPin?'pin':'password'} name="credential" type="password" required inputMode={isPin?'numeric':undefined} autoComplete="new-password"
            pattern={isPin?'[0-9]{6}':undefined} maxLength={isPin?6:undefined} minLength={isPin?6:8}
            aria-invalid={!!errors.credential} aria-describedby={errors.credential?'account-credential-error':undefined}/>
          {errors.credential&&<small className="error-text" id="account-credential-error">{errors.credential}</small>}
        </Field>}
        {stage==='reset'&&<Field label={'Confirm New '+credentialLabel+' *'}>
          <input name="confirmation" type="password" required autoComplete="new-password" inputMode={isPin?'numeric':undefined}
            maxLength={isPin?6:undefined} aria-invalid={!!errors.confirmation} aria-describedby={errors.confirmation?'account-confirmation-error':undefined}/>
          {errors.confirmation&&<small className="error-text" id="account-confirmation-error">{errors.confirmation}</small>}
        </Field>}
        {stage==='disable'&&<p>This person will lose access while their account is disabled. Existing records and duty assignments will be preserved.</p>}
        {errors.form&&<p className="error-text account-form-error" role="alert" tabIndex={-1}>{errors.form}</p>}
        <Footer close={dismiss}><button type="submit" className="primary" disabled={busy||(stage==='edit'&&!editDirty)}>
          {busy?'Saving...':stage==='create'?'Create Account':stage==='edit'?'Save Changes':stage==='reset'?resetTitle:'Disable Account'}
        </button></Footer>
      </form>}
    </>}</Modal>}
  </div>
}
