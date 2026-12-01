import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Field, Modal } from '../../shared/ui/ui'
import { UNCItemForm, ReportedFoundForm, ReportedLostForm, TurnoverForm } from './LostFoundDocumentTemplates'
import type { ReportedFoundFields, ReportedLostFields, TurnoverFields } from './LostFoundDocumentTemplates'
import { DocumentPreview } from './DocumentPreview'

type TemplateFields = { lost: ReportedLostFields; found: ReportedFoundFields; turnover: TurnoverFields }
export type SampleTemplate = keyof TemplateFields
type TemplateInput = {
  [K in SampleTemplate]: { template: K; initialValues?: Partial<TemplateFields[K]> }
}[SampleTemplate]
type InputField<Key extends string> = readonly [name: Key, label: string, input?: 'datetime-local' | 'tel' | 'multiline']
type FieldGroup<Key extends string> = readonly [legend: string, fields: readonly InputField<Key>[]]

const reportFields = [
  ['Report information', [['referenceNumber','Reference number'],['reportedAt','Reporting date and time','datetime-local']]],
] satisfies readonly FieldGroup<keyof ReportedLostFields>[]
const remarks = ['Notes', [['remarks','Additional remarks','multiline']]] as const

const sampleTemplates = {
  lost: {title:'Reported Lost Form', Sheet:ReportedLostForm, groups:[
    ...reportFields,
    ['Item Information', [
      ['itemName','Item Name'],['itemDescription','Distinguishing Features','multiline'],
      ['lostAt','Date and time last seen (if known)','datetime-local'],['lastKnownLocation','Last seen at'],
    ]],
    ['Reporter Information', [['reporterName','Full Name'],['contact','Contact Number (optional)','tel'],['receivingPersonnel','Recording personnel']]],
    remarks,
  ]},
  found: {title:'Reported Found Form', Sheet:ReportedFoundForm, groups:[
    ...reportFields,
    ['Item Information', [
      ['itemName','Item Name'],['itemDescription','Distinguishing Features','multiline'],
      ['foundAt','Date and time found (if known)','datetime-local'],['foundLocation','Found at'],['itemCondition','Item condition'],
    ]],
    ['Reporter Information', [['finderName','Full Name'],['contact','Contact Number (optional)','tel'],['receivingPersonnel','Recording personnel']]],
    remarks,
  ]},
  turnover: {title:'Turn-over Form', Sheet:TurnoverForm, groups:[
    ['Document information', [['referenceNumber','Reference number'],['itemReference','Associated item reference']]],
    ['Item Information', [['itemName','Item Name'],['itemDescription','Distinguishing Features','multiline']]],
    ['Handover information', [
      ['recipientName','Recipient’s name'],['recipientVerification','Recipient verification details','multiline'],
      ['turnoverAt','Date and time of turn-over','datetime-local'],['releasingPersonnel','Releasing security personnel'],
    ]],
    remarks,
  ]},
} satisfies {
  [K in SampleTemplate]: {
    title: string
    Sheet: (props: { fields?: Partial<TemplateFields[K]> }) => React.JSX.Element
    groups: readonly FieldGroup<keyof TemplateFields[K] & string>[]
  }
}

type Confirmation = {title:string; confirmLabel:string; apply:()=>void}

// Values for date/time controls are Manila wall-clock strings in datetime-local format.
export function SampleDocumentEditor({template,initialValues,createdAt,close,lockedFields=[],readOnly=false,onSave,previewOnly=false,pendingRelease=false,legacy=false,isCurrentSession}:TemplateInput&{
  createdAt?:string
  close:()=>void
  lockedFields?:readonly string[]
  readOnly?:boolean
  onSave?:(values:Record<string,string>)=>boolean
  previewOnly?:boolean
  isCurrentSession:()=>boolean
  legacy?:boolean
  pendingRelease?:boolean
}){
  const spec=sampleTemplates[template]
  const extra:readonly FieldGroup<string>[]=[
    ['Item characteristics', [['brandModelColor','Brand, Model, Color (optional)'],...(template==='turnover'?
      [['itemLocation','Found at'],['itemEventAt','Date and time found (if known)','datetime-local']] as const:[])]],
    template==='turnover'?['Security officer', [['officerDuty','Designation, post and TOD'],['officerContact','Officer contact (optional)','tel']]]:
      ['Reporter details', [['academicDetails','Year / Section / Strand / Course (if applicable)']]],
  ]
  const groups:readonly FieldGroup<string>[]=[...spec.groups,...(!legacy?extra:[])]
  const Sheet=spec.Sheet
  const formId=useId()
  const [baseline]=useState<Record<string,string>>(()=>({...initialValues}))
  const [values,setValues]=useState(baseline)
  const [invalidFields,setInvalidFields]=useState<string[]>([])
  const [expanded,setExpanded]=useState(false)
  const [confirmation,setConfirmation]=useState<Confirmation>()
  const [saveError,setSaveError]=useState(false)
  const saving=useRef(false)
  const form=useRef<HTMLFormElement>(null)
  const expandButton=useRef<HTMLButtonElement>(null)
  const changed=groups.some(([,fields])=>fields.some(([name])=>(values[name]??'')!==(baseline[name]??'')))||
    invalidFields.length>0

  useEffect(()=>{
    if(!changed)return
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=''}
    window.addEventListener('beforeunload',warn)
    return()=>window.removeEventListener('beforeunload',warn)
  },[changed])


  function change(name:string,value:string,badInput:boolean){
    if(readOnly||lockedFields.includes(name))return
    setValues(previous=>({...previous,[name]:value}))
    setInvalidFields(previous=>badInput?[...new Set([...previous,name])]:previous.filter(field=>field!==name))
  }
  function discard(finish:()=>void){
    if(changed)setConfirmation({title:'Discard document changes?',confirmLabel:'Discard changes', apply:finish})
    else finish()
  }
  function reset(){
    setConfirmation({title:'Reset document fields?',confirmLabel:'Reset fields',apply:()=>{
      setValues(baseline)
      setInvalidFields([])
      form.current?.reset()
      requestAnimationFrame(()=>{
        const first=form.current?.querySelector('input')
        if(first?.getClientRects().length)first.focus()
        else expandButton.current?.focus()
      })
    }})
  }
  function leaveExpanded(){
    setExpanded(false)
    requestAnimationFrame(()=>expandButton.current?.focus())
  }
  function focusInvalidField(){
    const field=invalidFields[0]
    if(!field)return false
    setExpanded(false)
    requestAnimationFrame(()=>{
      const input=form.current?.elements.namedItem(field)
      if(input instanceof HTMLInputElement)input.focus()
    })
    return true
  }
  function save(){
    if(!onSave||saving.current||focusInvalidField())return
    saving.current=true
    if(onSave({...values}))close()
    else{
      setSaveError(true)
      saving.current=false
    }
  }

  const sheetValues=Object.fromEntries(groups.flatMap(([,fields])=>fields.map(([name,,type])=>[
    name,type==='datetime-local'?values[name]?.replace('T',' '):values[name],
  ])))
  const sheet=legacy?<Sheet fields={sheetValues}/>:<UNCItemForm template={template} fields={values} createdAt={createdAt}/>
  const editorFields=<form className="lf-editor-fields" ref={form} aria-labelledby={formId+'-information'} onSubmit={event=>event.preventDefault()}>
    <h3 id={formId+'-information'}>Document Information</h3>
    <p className="muted">{readOnly?(previewOnly?'Review the verified item and claimant details.':'This snapshot shows the values saved with the document.'):onSave?
      'Recorded item facts are read-only. Optional dates and times use Asia/Manila.':
      'All sample fields are optional. Enter dates and times in Asia/Manila.'}</p>
    {groups.map(([legend,fields])=><fieldset key={legend}>
      <legend>{legend}</legend>
      {fields.map(([name,label,type])=>{
        if(name==='reportedAt'||name==='turnoverAt'){
          const value=values[name]
          return <div className="field lf-editor-timestamp" key={name}><span>{label}</span>
            {value?<time data-field={name} dateTime={value}>{value.replace('T',' ')} (Asia/Manila)</time>:
              <p data-field={name}>{pendingRelease?'Recorded on physical release.':'Not recorded'}</p>}
          </div>
        }
        const invalid=invalidFields.includes(name)
        const errorId=formId+'-'+name
        const locked=readOnly||lockedFields.includes(name)
        return <Field label={label} key={name}>
          {type==='multiline'?<textarea name={name} rows={3} value={values[name]??''} readOnly={locked} onChange={e=>change(name,e.target.value,false)}/>:
            <input name={name} type={type??'text'} value={values[name]??''} readOnly={locked} aria-invalid={invalid||undefined}
              aria-describedby={invalid?errorId:undefined}
              onChange={e=>change(name,e.target.value,e.target.validity.badInput)}
              onBlur={e=>change(name,e.target.value,e.target.validity.badInput)}/>}
          {invalid&&<small id={errorId} className="error-text">Enter a complete date and time, or clear the field.</small>}
        </Field>
      })}
    </fieldset>)}
  </form>
  const preview=<DocumentPreview expanded={expanded} onExpand={()=>setExpanded(!expanded)} expandControl={expandButton}>
    {sheet}
  </DocumentPreview>
  return <>
    <Modal title={spec.title} subtitle={readOnly?(previewOnly?'Preview only':'Saved document'):undefined} className="lf-document-editor"
      close={close} onDismissRequest={finish=>expanded?leaveExpanded():discard(finish)}>
      {dismiss=><>
        {template==='turnover'&&<p className="lf-editor-notice callout info">Record physical handover separately after verifying ownership.</p>}
        <p className="lf-editor-notice muted">{template==='turnover'?'Template verification pending for the original paper size.':
          'Template verification pending. Reported Lost and Reported Found share UNC-FM-SO-02 in the available sample templates. The official form code and paper size are unverified.'}</p>
        <div className="lf-editor-layout" data-read-only={readOnly} data-expanded={expanded}>
          {readOnly?<>{preview}{editorFields}</>:<>{editorFields}{preview}</>}
        </div>
        {saveError&&<p className="error-text" role="alert">{'This form could not be saved. Check that the item record is still available.'}</p>}
        <footer className="lf-editor-footer">
          <button type="button" className="outline" onClick={()=>expanded?discard(close):dismiss()}>{readOnly?'Close':'Cancel'}</button>
          {!readOnly&&<button type="button" className="outline" disabled={!changed} onClick={reset}>Reset fields</button>}
          {onSave&&<button type="button" className="primary" onClick={save}>{pendingRelease?'Use form notes':'Save document'}</button>}
          {(!onSave||pendingRelease)&&!previewOnly&&<button type="button" className={pendingRelease?'outline':'primary'} onClick={()=>{if(isCurrentSession()&&!focusInvalidField())window.print()}}>Print / Save as PDF</button>}
        </footer>
      </>}
    </Modal>
    {confirmation&&<Modal title={confirmation.title} subtitle="Your changes to this sample form will be discarded."
      close={()=>setConfirmation(undefined)}>{dismiss=><footer>
      <button type="button" className="outline" onClick={dismiss}>Keep editing</button>
      <button type="button" className="danger" onClick={()=>{setConfirmation(undefined);confirmation.apply()}}>{confirmation.confirmLabel}</button>
    </footer>}</Modal>}
    {(!onSave||pendingRelease)&&!previewOnly&&createPortal(<div className="lf-editor-print-root" data-pending-release={pendingRelease}>{sheet}</div>,document.body)}
  </>
}

