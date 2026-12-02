import { useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router'
import { ShieldCheck } from 'lucide-react'
import { useDemo } from '../../app/store'
import campusEntrance from '../../assets/unc-campus-entrance.png'
import './accounts.css'

export default function Login(){
  const db=useDemo()
  useEffect(()=>{document.title='CampusGuard | Sign in'},[])
  const [request,setRequest]=useState('')
  const [visible,setVisible]=useState(false)
  const submitted=useRef(false)
  const uncIdInput=useRef<HTMLInputElement>(null)
  const credentialInput=useRef<HTMLInputElement>(null)
  const result=db.authResult?.requestId===request?db.authResult:null
  const busy=!!request&&!result
  useEffect(()=>{
    if(!result)return
    submitted.current=false
    if(result.ok||db.demoMode)return
    if(result.errors.form&&credentialInput.current)credentialInput.current.value=''
    if(result.errors.uncId)uncIdInput.current?.focus()
    else credentialInput.current?.focus()
  },[result,db.demoMode])
  if(db.currentUser)return <Navigate to="/dashboard" replace/>
  return <main className="login-page">
    <section className="panel login-panel" aria-labelledby="login-title">
      <div className="login-identity">
        <div className="login-brand"><ShieldCheck size={28} aria-hidden="true"/><strong>CampusGuard</strong></div>
        <img className="login-campus-photo" src={campusEntrance} width={720} height={445}
          alt="University of Nueva Caceres campus entrance arch" loading="lazy"/>
        <div className="login-statement">
          <p>Protecting our campus.</p>
          <span>University Security Operations Management System</span>
        </div>
        <div className="login-affiliation">
          <span className="login-affiliation-mark" aria-hidden="true">UNC</span>
          <div><strong>University of Nueva Caceres</strong><span>Security Office</span></div>
        </div>
      </div>
      <div className="login-form-panel">
        <header className="login-form-heading">
          <p className="login-eyebrow">{db.demoMode?'Security Operations Demo':'Security Personnel Portal'}</p>
          <h1 id="login-title">Welcome back</h1>
          {db.demoMode&&<p className="login-intro">Choose a demo account to sign in without credentials. Prototype changes stay in this session and reset when the page reloads.</p>}
        </header>
        {db.demoMode?<div className="login-demo-actions" aria-busy={busy}>
          {db.demoRoles.map(role=>
            <button key={role} type="button" className="primary" data-demo-role={role} disabled={busy}
              onClick={()=>setRequest(db.enterDemo(role))}>Continue as {role}</button>)}
          {result?.errors.form&&<p className="error-text login-form-error" role="alert">{result.errors.form}</p>}
        </div>:db.bootstrapStatus==='ready'?<form className="login-standard-form" noValidate aria-busy={busy}
          onInput={()=>{if(result)setRequest('')}} onSubmit={event=>{
          event.preventDefault()
          if(submitted.current)return
          submitted.current=true
          const data=new FormData(event.currentTarget)
          setVisible(false)
          setRequest(db.signIn(String(data.get('username')??''),String(data.get('password')??'')))
        }}>
          <div className="field">
            <label htmlFor="username">UNC ID Number</label>
            <input ref={uncIdInput} id="username" name="username" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required
              aria-invalid={!!result?.errors.uncId} aria-describedby={result?.errors.uncId?'login-id-error':undefined}/>
            {result?.errors.uncId&&<small className="error-text" id="login-id-error">{result.errors.uncId}</small>}
          </div>
          <div className="field">
            <label htmlFor="current-password">Password or PIN</label>
            <div className="login-credential-field">
              <input ref={credentialInput} id="current-password" name="password" type={visible?'text':'password'} autoComplete="current-password"
                autoCapitalize="none" spellCheck={false} required aria-invalid={!!(result?.errors.credential||result?.errors.form)}
                aria-describedby={result?.errors.credential?'login-credential-error':result?.errors.form?'login-error':undefined}/>
              <button type="button" className="outline" aria-controls="current-password" aria-label={visible?'Hide password or PIN':'Show password or PIN'}
                onClick={()=>setVisible(value=>!value)}>{visible?'Hide':'Show'}</button>
            </div>
            {result?.errors.credential&&<small className="error-text" id="login-credential-error">{result.errors.credential}</small>}
          </div>
          {result?.errors.form&&<p className="error-text login-form-error" id="login-error" role="alert">{result.errors.form}</p>}
          <button type="submit" className="primary" disabled={busy}>{busy?'Signing in…':'Sign in'}</button>
        </form>:<p role="status">{db.bootstrapStatus==='invalid'?'The initial Security Head configuration is invalid.':'Initial Security Head setup required.'}</p>}
        {db.demoMode&&<footer className="login-access"><p>Demo data resets when you refresh.</p></footer>}
      </div>
    </section>
  </main>
}
