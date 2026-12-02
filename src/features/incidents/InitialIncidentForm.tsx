import { useId, useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { useDemo } from '../../app/store'
import { usePhotoAttachment } from '../../shared/hooks/usePhotoAttachment'
import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { Field, Footer, Modal } from '../../shared/ui/ui'

const requiredErrors={location:'Enter the location.',description:'Describe what happened.'}
type RequiredField=keyof typeof requiredErrors

export function InitialIncidentForm({close,complete,inline=false}:{close:()=>void;complete?:()=>void;inline?:boolean}){
  const id=useId()
  const {submitInitialIncident,isCurrentSession}=useDemo()
  const attachment=usePhotoAttachment(isCurrentSession,true)
  const submitted=useRef(false)
  const [error,setError]=useState('')
  const [invalid,setInvalid]=useState({location:false,description:false})
  const fieldProps=(name:RequiredField)=>({
    name,required:true,
    'aria-invalid':invalid[name]||undefined,
    'aria-describedby':invalid[name]?`${id}-${name}-error`:undefined,
    onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>{
      if(invalid[name]&&event.currentTarget.value.trim())setInvalid({...invalid,[name]:false})
    },
  })
  const fieldError=(name:RequiredField)=>invalid[name]&&<p id={`${id}-${name}-error`} className="error-text" role="alert">{requiredErrors[name]}</p>
  const photo=<PhotoAttachment label="Evidence Photo" photo={attachment.photo} loading={attachment.loading} error={attachment.error}
    isCurrentSession={isCurrentSession} onSelect={attachment.selectPhoto} onRemove={()=>attachment.resetPhoto()}/>
  const submit=<button className={inline?'primary guard-full':'primary'} type="submit" disabled={attachment.loading}>Submit Report</button>
  const renderForm=(dismiss:()=>void)=>
    <form className={inline?'guard-incident-form':undefined} noValidate aria-describedby={`${id}-required`} onSubmit={event=>{
      event.preventDefault()
      if(submitted.current||attachment.loading)return
      const data=new FormData(event.currentTarget)
      const location=String(data.get('location')??'').trim()
      const description=String(data.get('description')??'').trim()
      setError('')
      setInvalid({location:!location,description:!description})
      if(!location||!description){
        event.currentTarget.querySelector<HTMLInputElement|HTMLTextAreaElement>(location?'[name=description]':'[name=location]')?.focus()
        return
      }
      if(!submitInitialIncident({location,description,photo:attachment.photo})){
        setError('The report could not be submitted. Try again.');return
      }
      submitted.current=true
      complete?.()
      dismiss()
    }}>
      <p id={`${id}-required`} className="muted">Fields marked * are required.</p>
      <Field label="Location *"><input {...fieldProps('location')} placeholder="e.g., Library, second-floor hallway"/></Field>
      {fieldError('location')}
      <Field label="What Happened *"><textarea {...fieldProps('description')} placeholder="e.g., Water spilled near the stairs and made the floor slippery."/></Field>
      {fieldError('description')}
      {inline?<details className="guard-photo"><summary><Camera size={18} aria-hidden="true"/>{attachment.photo?'Evidence Photo attached':'Evidence Photo (optional)'}</summary>{photo}</details>:photo}
      {error&&<p className="error-text" role="alert">{error}</p>}
      {inline?submit:<Footer close={dismiss}>{submit}</Footer>}
    </form>
  return inline?renderForm(close):<Modal title="Report Incident" className="initial-incident" instant close={close}>{renderForm}</Modal>
}
