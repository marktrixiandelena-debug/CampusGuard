import { useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router'
import { AlertCircle, Eye, EyeOff, IdCard, Lock, ShieldCheck } from 'lucide-react'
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
    if(result.ok)return
    if(result.errors.form&&credentialInput.current)credentialInput.current.value=''
    if(result.errors.uncId)uncIdInput.current?.focus()
    else credentialInput.current?.focus()
  },[result])

  if(db.currentUser)return <Navigate to="/dashboard" replace/>

  return <main className="login-page">
    <section className="panel login-panel" aria-labelledby="login-title">
      <div className="login-identity">
        <div className="login-brand">
          <ShieldCheck size={28} className="login-brand-icon" aria-hidden="true"/>
          <div>
            <strong>CampusGuard</strong>
            <span>University Security Office</span>
          </div>
        </div>

        <figure className="login-campus-frame">
          <img className="login-campus-photo" src={campusEntrance} width={720} height={445}
            alt="University of Nueva Caceres campus entrance arch"/>
        </figure>

        <div className="login-statement">
          <p>Campus Security Operations</p>
          <span>Visitor access, incident reporting, lost &amp; found, and personnel scheduling.</span>
        </div>

        <div className="login-affiliation">
          <strong>University of Nueva Caceres</strong>
          <span>Office of University Security</span>
        </div>
      </div>

      <div className="login-form-panel">
        <header className="login-form-heading">
          <p className="login-eyebrow">Authorized Personnel Portal</p>
          <h1 id="login-title">Sign in to CampusGuard</h1>
          <p className="login-intro">Use your official UNC account credentials.</p>
        </header>

        {db.bootstrapStatus==='ready'?<form className="login-standard-form" noValidate aria-busy={busy}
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
            <div className={`login-input-wrap${result?.errors.uncId?' is-invalid':''}`}>
              <IdCard size={17} className="login-input-icon" aria-hidden="true"/>
              <input ref={uncIdInput} id="username" name="username" type="text" placeholder="e.g., 00-00990"
                autoComplete="username" autoCapitalize="none" spellCheck={false} required
                aria-invalid={!!result?.errors.uncId} aria-describedby={result?.errors.uncId?'login-id-error':undefined}/>
            </div>
            {result?.errors.uncId&&<small className="error-text" id="login-id-error">{result.errors.uncId}</small>}
          </div>

          <div className="field">
            <label htmlFor="current-password">Password or PIN</label>
            <div className={`login-input-wrap${(result?.errors.credential||result?.errors.form)?' is-invalid':''}`}>
              <Lock size={17} className="login-input-icon" aria-hidden="true"/>
              <input ref={credentialInput} id="current-password" name="password" type={visible?'text':'password'}
                placeholder="Enter your credential" autoComplete="current-password"
                autoCapitalize="none" spellCheck={false} required aria-invalid={!!(result?.errors.credential||result?.errors.form)}
                aria-describedby={result?.errors.credential?'login-credential-error':result?.errors.form?'login-error':'login-credential-hint'}/>
              <button type="button" className="login-toggle-visibility" aria-controls="current-password"
                aria-label={visible?'Hide password or PIN':'Show password or PIN'}
                onClick={()=>setVisible(value=>!value)}>
                {visible?<EyeOff size={17} aria-hidden="true"/>:<Eye size={17} aria-hidden="true"/>}
              </button>
            </div>
            {result?.errors.credential
              ?<small className="error-text" id="login-credential-error">{result.errors.credential}</small>
              :<small className="login-field-hint" id="login-credential-hint">Guards: 6-digit PIN. Officers and administrators: password.</small>}
          </div>

          {result?.errors.form&&<p className="error-text login-form-error" id="login-error" role="alert">
            <AlertCircle size={16} aria-hidden="true"/><span>{result.errors.form}</span>
          </p>}

          <button type="submit" className="primary login-submit" disabled={busy}>
            {busy?'Signing in…':'Sign in'}
          </button>
        </form>:<p className="login-config-notice" role="status">
          {db.bootstrapStatus==='invalid'?'The initial Security Head configuration is invalid.':'Initial Security Head setup required.'}
        </p>}

        <footer className="login-access">
          <p>Need account assistance? Contact the Security Office.</p>
        </footer>
      </div>
    </section>
  </main>
}
