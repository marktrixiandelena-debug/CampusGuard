import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { useDemo } from '../../app/store'
import { hasPermission } from '../auth/auth-data'
import { Field, Footer, Modal } from '../../shared/ui/ui'
import { exactReturningProfiles, matchingVisitors, visitorName } from './visitor-data'
import type { CheckInInput } from './visitor-data'
import './visitor-registration.css'

const purposes=['Appointment','Delivery','Inquiry']
const headPurposes=['Inquiry','Enrollment','Payment','Documents','Meeting']

export default function VisitorRegistration({initialGate,close,complete,inline=false}:{initialGate:string;close:()=>void;complete:()=>void;inline?:boolean}){
  const db=useDemo()
  const fullLookup=hasPermission(db.currentUser,'visitors.identity.lookup.all')
  const gates=db.currentUser?.gates??[]
  const [form,setForm]=useState<CheckInInput>({fullName:'',purpose:'',idDeposited:'',gate:fullLookup?initialGate:undefined,identityVerified:false})
  const [lookedUp,setLookedUp]=useState('')
  const [guardMatch,setGuardMatch]=useState<ReturnType<typeof db.lookupReturningVisitor>>()
  const [open,setOpen]=useState(false)
  const [active,setActive]=useState(-1)
  const [pending,setPending]=useState('')
  const formRef=useRef<HTMLFormElement>(null)
  const nameInput=useRef<HTMLInputElement>(null)
  const submitting=useRef(false)
  const handledResult=useRef('')
  const listId=useId()
  const lookup=useRef(db.lookupReturningVisitor)
  const clearLookup=useRef(db.clearReturningLookup)
  const issuedToken=useRef<string|undefined>(undefined)
  const selected=!!(form.profileId||form.lookupToken)
  const result=db.visitorResult?.requestId===pending?db.visitorResult:null
  const errors=result?.errors??{}
  const busy=!!pending&&!result
  useEffect(()=>{if(!inline)nameInput.current?.focus({preventScroll:true})},[inline])

  useEffect(()=>{
    lookup.current=db.lookupReturningVisitor
    clearLookup.current=db.clearReturningLookup
  },[db.lookupReturningVisitor,db.clearReturningLookup])

  useEffect(()=>{
    if(selected||form.fullName.trim().length<2)return
    const timer=setTimeout(()=>{
      if(!fullLookup){
        const match=lookup.current(form.fullName)
        issuedToken.current=match.token
        setGuardMatch(match)
      }
      setLookedUp(form.fullName)
    },300)
    return ()=>clearTimeout(timer)
  },[form.fullName,fullLookup,selected])
  useEffect(()=>()=>clearLookup.current(issuedToken.current),[])

  const currentLookup=lookedUp===form.fullName&&!selected
  const headHasExact=fullLookup&&currentLookup&&exactReturningProfiles(db.visitorProfiles,form.fullName).length>0
  const options=fullLookup
    ? currentLookup?matchingVisitors(db.visitorProfiles,form.fullName).map(profile=>({name:visitorName(profile),profileId:profile.id,token:undefined})):[]
    : currentLookup&&guardMatch?.name?[{name:guardMatch.name,profileId:undefined,token:guardMatch.token}]:[]
  const expanded=open&&options.length>0&&!form.differentPerson

  useEffect(()=>{
    if(!result||handledResult.current===pending)return
    handledResult.current=pending
    submitting.current=false
    if(result.ok){complete();return}
    formRef.current?.querySelector<HTMLElement>('[aria-invalid=true],.visitor-form-error')?.focus()
  },[result,pending,complete])

  function change(patch:Partial<CheckInInput>){
    setForm(old=>({...old,...patch}))
    setPending('')
  }
  function changeName(fullName:string){
    db.clearReturningLookup(guardMatch?.token)
    setLookedUp('');setGuardMatch(undefined);setActive(-1);setOpen(true)
    change({fullName,profileId:undefined,lookupToken:undefined,differentPerson:false,identityVerified:false,idDeposited:''})
  }
  function select(option:typeof options[number]){
    change({fullName:option.name,profileId:option.profileId,lookupToken:option.token,differentPerson:false,identityVerified:false,idDeposited:''})
    setOpen(false);setActive(-1)
  }
  function searchKeys(event:KeyboardEvent<HTMLInputElement>){
    if(event.key==='Escape'&&expanded){
      event.preventDefault();event.stopPropagation();setOpen(false);setActive(-1)
    }
    if((event.key==='ArrowDown'||event.key==='ArrowUp')&&options.length&&!form.differentPerson){
      event.preventDefault();setOpen(true)
      const next=event.key==='ArrowDown'?(active+1)%options.length:active<=0?options.length-1:active-1
      setActive(next)
      document.getElementById(listId+'-'+next)?.scrollIntoView({block:'nearest'})
    }
    if(event.key==='Enter'&&expanded){
      event.preventDefault()
      if(options[active])select(options[active])
    }
  }
  function submit(event:FormEvent){
    event.preventDefault()
    if(submitting.current)return
    setOpen(false)
    submitting.current=true
    const request=db.checkInVisitor(form)
    if(!request)submitting.current=false
    setPending(request)
  }
  const error=(key:string)=>errors[key]?<small className="error-text" id={listId+'-'+key}>{errors[key]}</small>:null
  const invalid=(key:string)=>({'aria-invalid':!!errors[key],'aria-describedby':errors[key]?listId+'-'+key:undefined})
  const verifyIdentity=<div><label className="visitor-verification"><input type="checkbox" name="identityVerified" required checked={form.identityVerified}
    onChange={event=>change({identityVerified:event.target.checked})} {...invalid('identityVerified')}/>
    {fullLookup?'Identity verified against the visitor’s physical ID. *':'I verified the visitor’s identity against their physical ID. *'}</label>{error('identityVerified')}</div>

  const renderForm=(dismiss:()=>void)=><form noValidate onSubmit={submit} ref={formRef}>
    <div className="visitor-form-body visitor-registration-fields">
      {!fullLookup&&<p className="muted visitor-entry-gate">Entry gate <strong>{gates[0]}</strong></p>}
      <div className="visitor-autocomplete" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node)){setOpen(false);setActive(-1)}}}>
        <Field label="Full Name *"><input ref={nameInput} id="visitor-profile-search" name="fullName" autoComplete="off" required placeholder={fullLookup?"Enter visitor’s full name":undefined}
          role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded?listId:undefined}
          aria-activedescendant={expanded&&options[active]?listId+'-'+active:undefined} value={form.fullName}
          onFocus={()=>setOpen(true)} onChange={event=>changeName(event.target.value)} onKeyDown={searchKeys} {...invalid('fullName')}/>{error('fullName')}</Field>
        {expanded&&<ul id={listId} role="listbox" aria-label="Matching visitor profiles">{options.map((option,index)=>
          <li id={listId+'-'+index} role="option" aria-selected={active===index} key={option.profileId??option.token}
            onMouseDown={event=>event.preventDefault()} onClick={()=>select(option)}>
            <strong>{option.name}</strong>{option.profileId&&<small>{option.profileId}</small>}
          </li>)}</ul>}
        {selected&&<small className="muted" role="status">Existing profile selected{form.profileId&&' · '+form.profileId}</small>}
        {!fullLookup&&currentLookup&&guardMatch?.message&&<small className="error-text" role="status">{guardMatch.message}</small>}
      </div>
      {headHasExact&&<label className="visitor-verification"><input type="checkbox" name="differentPerson" checked={!!form.differentPerson}
        onChange={event=>change({differentPerson:event.target.checked,identityVerified:false})}/>Create a separate profile for a verified different person with this name</label>}
      <div>
        <Field label="Purpose of Visit *"><input name="purpose" required value={form.purpose} placeholder={fullLookup?'Enter purpose':undefined}
          onChange={event=>change({purpose:event.target.value})} {...invalid('purpose')}/>{error('purpose')}</Field>
        <div className="visitor-purpose-options" role="group" aria-label="Common visit purposes">{(fullLookup?headPurposes:purposes).map(purpose=><button type="button" className="outline" key={purpose}
          aria-pressed={form.purpose===purpose} onClick={()=>change({purpose})}>{purpose}</button>)}</div>
      </div>
      {fullLookup&&<Field label="Entry Gate *"><select name="gate" required value={form.gate} onChange={event=>change({gate:event.target.value})} {...invalid('gate')}>
        <option value="">Select entry gate</option>{gates.map(gate=><option key={gate}>{gate}</option>)}
      </select>{error('gate')}</Field>}
      {!fullLookup&&verifyIdentity}
      <fieldset className="visitor-radio"><legend>{fullLookup?'ID Received *':'ID custody *'}</legend><div>{[{value:'Yes',label:'Received'},{value:'No',label:'Not received'}].map(({value,label})=>
        <label key={value}><input type="radio" name="idDeposited" value={value} required checked={form.idDeposited===value}
          onChange={()=>change({idDeposited:value})} {...invalid('idDeposited')}/>{label}</label>)}</div>{error('idDeposited')}</fieldset>
      {fullLookup&&verifyIdentity}
      {(errors.form||errors.profile||(!fullLookup&&errors.gate))&&<p className="error-text visitor-form-error" role="alert" tabIndex={-1}>{errors.form||errors.profile||errors.gate}</p>}
    </div>
    {inline?<button type="submit" className="primary guard-full" disabled={busy}>Confirm Check-In</button>:
      <Footer close={dismiss}><button type="submit" className="primary" disabled={busy}>Confirm Check-In</button></Footer>}
  </form>
  return inline?renderForm(close):<Modal title="Register Visitor" className="visitor-transaction visitor-registration visitor-head-registration" instant close={close}>{renderForm}</Modal>
}
