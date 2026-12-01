import { useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { useDemo } from '../../app/store'
import { usePhotoAttachment } from '../../shared/hooks/usePhotoAttachment'
import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { Field, Footer, Modal } from '../../shared/ui/ui'

export function InitialIncidentForm({close,complete,inline=false}:{close:()=>void;complete?:()=>void;inline?:boolean}){
  const {submitInitialIncident,isCurrentSession}=useDemo()
  const attachment=usePhotoAttachment(isCurrentSession,true)
  const submitted=useRef(false)
  const [error,setError]=useState('')
  const photo=<PhotoAttachment label={inline?'Attach Photo':'Evidence photo'} photo={attachment.photo} loading={attachment.loading} error={attachment.error}
    isCurrentSession={isCurrentSession} onSelect={attachment.selectPhoto} onRemove={()=>attachment.resetPhoto()}/>
  const renderForm=(dismiss:()=>void)=>
    <form className={inline?'guard-incident-form':undefined} onSubmit={event=>{
      event.preventDefault()
      if(submitted.current||attachment.loading)return
      const data=new FormData(event.currentTarget)
      const location=String(data.get('location')??'').trim()
      const description=String(data.get('description')??'').trim()
      if(!location||!description){setError('Enter the location and what happened.');return}
      if(!submitInitialIncident({location,description,photo:attachment.photo})){
        setError('The incident could not be saved. Try again.');return
      }
      submitted.current=true
      complete?.()
      dismiss()
    }}>
      {inline&&<details className="guard-photo"><summary><Camera size={18} aria-hidden="true"/>{attachment.photo?'Photo attached':'Attach Photo (optional)'}</summary>{photo}</details>}
      <Field label="Location"><input name="location" required/></Field>
      <Field label="What Happened"><textarea name="description" required/></Field>
      {!inline&&photo}
      {error&&<p className="error-text" role="alert">{error}</p>}
      {inline?<button className="primary guard-full" type="submit" disabled={attachment.loading}>Submit Report</button>:
        <Footer close={dismiss}><button className="primary" type="submit" disabled={attachment.loading}>Save Incident</button></Footer>}
    </form>
  return inline?renderForm(close):<Modal title="Report Incident" className="initial-incident" instant close={close}>{renderForm}</Modal>
}
