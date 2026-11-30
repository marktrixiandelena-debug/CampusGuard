import { useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router'
import { useDemo } from '../../app/store'
import { accountName,hasPermission,securityGates } from './auth-data'
import type { AccountChange } from './auth-data'
import { Badge,Field,Footer,Heading,Modal,Panel,SearchBox } from '../../shared/ui/ui'
import './accounts.css'

type AccountStage='create'|'access'|'reset'|'disable'|'formalReport'|null
type ProvisionedRole=Extract<AccountChange,{kind:'create'}>['role']

export default function GuardAccounts(){
  const db=useDemo()
  const [stage,setStage]=useState<AccountStage>(null),[selectedId,setSelectedId]=useState(''),[search,setSearch]=useState(''),[request,setRequest]=useState('')
  const [createRole,setCreateRole]=useState<ProvisionedRole>('Security Guard')
  const locked=useRef(false),handled=useRef(''),formRef=useRef<HTMLFormElement>(null)
  const result=db.authResult?.requestId===request?db.authResult:null
  const busy=!!request&&!result
  const errors=result?.errors||{}
  const selected=db.accounts.find(account=>account.id===selectedId)
  const selectedPerson=db.people.find(person=>person.id===selected?.personId)
  const query=search.trim().toLowerCase()
  const accounts=db.accounts.filter(account=>
    `${accountName(account,db.people)} ${account.role} ${db.people.find(person=>person.id===account.personId)?.uncId??''}`.toLowerCase().includes(query))
  const eligible=db.people.filter(person=>person.status==='Active'&&!db.accounts.some(account=>account.personId===person.id))
  const isPin=(stage==='create'?createRole:selected?.role)==='Security Guard'
  const isHead=selected?.role==='Security Head'
  const credentialLabel=isPin?'PIN':'Password'
  const resetTitle=isHead?'Change own password':isPin?'Reset PIN':'Reset Password'
  const grantAction=selected?.prepareFormalReport?'Revoke permission':'Grant permission'
  useEffect(()=>{
    if(!request||!result||handled.current===request)return
    handled.current=request;locked.current=false
    if(!result.ok)requestAnimationFrame(()=>formRef.current?.querySelector<HTMLElement>('[aria-invalid=true],.account-form-error')?.focus())
  },[request,result])
  if(!hasPermission(db.currentUser,'accounts.manage'))return <Navigate to="/dashboard" replace/>
  function open(next:AccountStage,id=''){setSelectedId(id);setRequest('');locked.current=false;setStage(next);setCreateRole('Security Guard')}
  function commit(change:AccountChange){if(locked.current)return;locked.current=true;setRequest(db.manageAccount(change))}
  return <div className="guard-accounts"><Heading title="User Accounts" subtitle="Manage personnel sign-in and account permissions." action={<button className="primary" onClick={()=>open('create')}>+ Create Account</button>}/>
    {result?.ok&&<p className="visitor-success" role="status">{result.message}</p>}
    <Panel title="User Accounts"><div className="filter-row"><SearchBox value={search} change={setSearch} placeholder="Search name, role or UNC ID..."/></div>
      {accounts.length?<ul className="account-list">{accounts.map(account=>{
        const person=db.people.find(row=>row.id===account.personId)
        return <li key={account.id}><div><h3>{accountName(account,db.people)}</h3><p>{account.role} &middot; UNC ID: {person?.uncId??'Not recorded'}</p>
          {account.role==='Security Guard'&&<p>Authorized gates: {account.gates.join(', ')||'None'}</p>}
          <p>Formal report preparation &middot; {account.role==='Security Head'?'Inherent':account.prepareFormalReport?'Granted':'No grant'}</p></div>
          <div className="account-row-actions"><Badge value={!account.enabled?'Disabled':person?.status!=='Active'?'Personnel inactive':'Active'}/>
            <select aria-label={`Actions for ${person?.uncId??accountName(account,db.people)}`} value="" onChange={event=>{
              const value=event.target.value
              if(value==='enable'){open(null);commit({kind:'enabled',accountId:account.id,enabled:true})}
              else open(value as AccountStage,account.id)
            }}><option value="" disabled>Actions</option>{account.role==='Security Guard'&&<option value="access">Edit Gate Access</option>}
              <option value="reset">{account.role==='Security Head'?'Change own password':account.role==='Security Guard'?'Reset PIN':'Reset Password'}</option>
              {account.role!=='Security Head'&&<><option value="formalReport">Formal report preparation</option>
                <option value={account.enabled?'disable':'enable'}>{account.enabled?'Disable Account':'Enable Account'}</option></>}
            </select>
          </div>
        </li>
      })}</ul>:<div className="empty"><strong>No user accounts match your search.</strong>{search&&<button className="outline" onClick={()=>setSearch('')}>Clear search</button>}</div>}
    </Panel>
    {!stage&&result&&!result.ok&&<p className="error-text" role="alert">{Object.values(errors).join(' ')}</p>}
    <p className="muted">Account access and scheduled duties are separate. Account and credential changes reset on refresh.</p>
    {stage&&!result?.ok&&<Modal key={stage+'|'+selectedId} title={stage==='create'?'Create Account':stage==='access'?'Edit Gate Access':stage==='reset'?resetTitle:stage==='formalReport'?'Formal report preparation':'Disable Account'} close={()=>setStage(null)}>{dismiss=><>
      {stage==='create'&&!eligible.length?<><p>No active personnel without an account are available. Add an active personnel profile first, then return here.</p><Footer close={dismiss}/></>:<form noValidate ref={formRef} onSubmit={event=>{
        event.preventDefault()
        const data=new FormData(event.currentTarget),credential=String(data.get('credential')??'')
        if(stage==='create')commit({kind:'create',role:createRole,personId:String(data.get('personId')??''),credential,gates:data.getAll('gates').map(String)})
        else if(selected&&stage==='access')commit({kind:'access',accountId:selected.id,gates:data.getAll('gates').map(String)})
        else if(selected&&stage==='reset')commit({kind:'reset',accountId:selected.id,credential,confirmation:String(data.get('confirmation')??''),
          currentCredential:isHead?String(data.get('currentCredential')??''):undefined})
        else if(selected&&stage==='formalReport')commit({kind:'formalReport',accountId:selected.id,granted:!selected.prepareFormalReport})
        else if(selected)commit({kind:'enabled',accountId:selected.id,enabled:false})
      }}>
        {selected&&<p className="account-selected">{accountName(selected,db.people)} &middot; {selected.role}{selectedPerson&&<> &middot; UNC ID: {selectedPerson.uncId}</>}</p>}
        {stage==='create'&&<>
          <Field label="Account Role"><select name="role" value={createRole} onChange={event=>{setCreateRole(event.target.value as ProvisionedRole);setRequest('')}}>
            <option>Security Guard</option><option>Detachment Officer</option>
          </select></Field>
          <Field label="Personnel Profile *"><select name="personId" required defaultValue="" aria-invalid={!!errors.personId} aria-describedby={errors.personId?'account-person-error':undefined}>
            <option value="">Select active personnel</option>{eligible.map(person=><option key={person.id} value={person.id}>{person.name} ({person.uncId})</option>)}
          </select>{errors.personId&&<small className="error-text" id="account-person-error">{errors.personId}</small>}</Field>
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
        {((stage==='create'&&isPin)||stage==='access')&&<fieldset className="account-gates"><legend>Authorized Gates (optional)</legend>
          {securityGates.map(gate=><label key={gate}><input name="gates" value={gate} type="checkbox" defaultChecked={stage==='access'&&selected?.gates.includes(gate)}/>{gate}</label>)}
          {errors.gates&&<small className="error-text" role="alert">{errors.gates}</small>}
        </fieldset>}
        {stage==='disable'&&<p>This person will lose access while their account is disabled. Existing records and duty assignments will be preserved.</p>}
        {stage==='formalReport'&&<p>{selected?.prepareFormalReport?'Remove the permission to prepare formal incident reports.':'Give this account permission to prepare formal incident reports.'} Their account role and workspace access will stay the same.</p>}
        {errors.form&&<p className="error-text account-form-error" role="alert" tabIndex={-1}>{errors.form}</p>}
        <Footer close={dismiss}><button type="submit" className="primary" disabled={busy}>{busy?'Saving...':stage==='create'?'Create Account':stage==='access'?'Save Gate Access':stage==='reset'?resetTitle:stage==='formalReport'?grantAction:'Disable Account'}</button></Footer>
      </form>}
    </>}</Modal>}
  </div>
}
