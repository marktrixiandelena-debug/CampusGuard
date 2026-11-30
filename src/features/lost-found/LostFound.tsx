import { ChevronRight, GitCompare, Link2 } from 'lucide-react'
import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { useSummaryHref } from '../../shared/hooks/useSummaryHref'
import { usePhotoAttachment } from '../../shared/hooks/usePhotoAttachment'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { FormEvent } from 'react'
import { useDemo } from '../../app/store'
import { dateLabel, periodMatches } from '../../data/data'
import type { Item } from '../../data/data'
import { ItemMatchReview } from './ItemMatchReview'
import ItemDetails, { OwnershipFacts, ReleaseFacts } from './ItemDetails'
import { UNCItemForm } from './LostFoundDocumentTemplates'
import type { SampleTemplate } from './SampleDocumentEditor'
import { hasPermission } from '../auth/auth-data'
import { canEditItem, canVerify, canRelease, canRecover, itemMatchState, itemStatuses, linkedReport, suggestMatches } from './item-matching'
import { itemDocumentPrefill, itemDocumentTemplate, reciprocalLostReport } from './item-documents'
import type { ItemDocument, ItemDocumentTemplate } from './item-documents'
import { itemCategories as categories, itemReporterTypes } from './item-intake'
import { campusDateTime } from '../visitors/visitor-data'
import './lost-found-grid.css'
import { FilterControl, FilterResults, FilterChips, MoreFiltersButton, QuickFilters } from '../../shared/ui/RecordFilters'
import type { ActiveFilter } from '../../shared/ui/RecordFilters'
import { Badge, Field, Footer, Heading, Modal, Panel, SearchBox, Segments, Select, Stats } from '../../shared/ui/ui'
import { DashboardContext } from '../dashboard/DashboardContext'
import { useDashboardEntry, useLogbookFilters } from '../../shared/hooks/useLogbookFilters'
import { itemFilterDefaults, itemPresets, matchesItemStatus } from '../dashboard/dashboard-data'

const identificationTypes=['National ID','Student ID',"Driver's License"]
const SampleDocumentEditor=lazy(()=>import('./SampleDocumentEditor').then(module=>({default:module.SampleDocumentEditor})))
const LostFoundDocuments=lazy(()=>import('./LostFoundDocuments').then(module=>({default:module.LostFoundDocuments})))
const staticImages=import.meta.glob('/public/design/*',{eager:true,query:'?url',import:'default'}) as Record<string,string>

const itemSorts=['Newest First','Oldest First','Item Name A-Z','Item Name Z-A','Category A-Z','Category Z-A','Location A-Z','Location Z-A']
const logbookDefaults={...itemFilterDefaults,display:'Table',page:'1',pageSize:'10'}
type DocumentSession={id:string;itemId:string;template:SampleTemplate;fields:Readonly<Record<string,string>>;mode:'attached'|'saved'|'turnover';autoPrint?:boolean;revision?:1}
type Stage='record'|'edit'|'view'|'matches'|'linked'|'verify'|'verified'|'release'|'returned'|'recover'
export default function LostFound(){
  const summaryHref=useSummaryHref()
  const {items,changeItem,itemDocuments,saveItemDocument,createItemRecord,editItemRecord,confirmItemRelease,currentUser,isCurrentSession}=useDemo()
  const mayRelease=hasPermission(currentUser,'lostFound.release')
  const mayPreviewTurnover=hasPermission(currentUser,'lostFound.turnover.preview')
  const [params,setParams]=useSearchParams()
  const documentsTab=params.get('tab')==='documents'
  const recordsParams=new URLSearchParams(params);recordsParams.delete('tab')
  const documentsParams=new URLSearchParams(params);documentsParams.set('tab','documents')
  const {filters,setFilter}=useLogbookFilters<typeof logbookDefaults>(logbookDefaults,itemPresets,{type:['All','Lost','Found'],status:['All',...itemStatuses],match:['All','Possible Match','Confirmed Match'],period:['Today','Week','Month','All'],category:['All Categories',...categories],sort:itemSorts,display:['Table','Grid'],pageSize:['10','25','50']},{resetPageOnChange:['search','type','status','match','period','category','sort','pageSize']})
  const {search,type,status,match,period,category,sort}=filters
  const setSearch=(value:string)=>setFilter('search',value),setType=(value:string)=>setFilter('type',value),setStatus=(value:string)=>setFilter('status',value),setPeriod=(value:string)=>setFilter('period',value),setCategory=(value:string)=>setFilter('category',value),setSort=(value:string)=>setFilter('sort',value)
  const view=filters.display,setView=(value:string)=>setFilter('display',value)
  const clearFilters=()=>{const next=new URLSearchParams(params);for(const key of ['search','type','status','match','period','category','view','page'])next.delete(key);setParams(next,{replace:true})}
  const [stage,setStage]=useState<Stage|null>(null),[selectedId,setSelectedId]=useState(''),[recordType,setRecordType]=useState('Lost'),[error,setError]=useState('')
  const editing=stage==='edit'
  const recordWorkspace=useRef<HTMLElement>(null)
  useEffect(()=>{if(stage==='record'||stage==='edit')recordWorkspace.current?.focus()},[stage])
  const [recordMode,setRecordMode]=useState<'Record Mode'|'Document Mode'>('Record Mode')
  const [completion,setCompletion]=useState<('category'|'reporterType')[]>([])
  const documentMode=!editing&&recordMode==='Document Mode'
  const {photo,loading:photoLoading,error:photoError,selectPhoto,resetPhoto:removePhoto}=usePhotoAttachment(isCurrentSession)
  const [reportStamp,setReportStamp]=useState(campusDateTime)
  useEffect(()=>{
    if(stage!=='record')return
    const timer=window.setInterval(()=>setReportStamp(campusDateTime()),1000)
    return ()=>window.clearInterval(timer)
  },[stage])
  const [recordFields,setRecordFields]=useState<Record<string,string>>({})
  const [recordDirty,setRecordDirty]=useState(false)
  const [discardRecord,setDiscardRecord]=useState<'cancel'|'record-only'>()
  const [preparedId,setPreparedId]=useState('')
  const recordForm=useRef<HTMLFormElement>(null),recordSaved=useRef(false)
  const previewViewport=useRef<HTMLDivElement>(null)
  const [previewZoom,setPreviewZoom]=useState(0)
  useEffect(()=>{
    const viewport=previewViewport.current
    if(!viewport)return
    const fit=()=>setPreviewZoom(Math.min(1,Math.max(0,viewport.clientWidth-16)/(8.5*96)))
    const observer=new ResizeObserver(fit)
    observer.observe(viewport)
    fit()
    return ()=>observer.disconnect()
  },[documentMode])
  const [releaseFields,setReleaseFields]=useState<Record<string,string>>({})
  const [picker,setPicker]=useState<SampleTemplate>()
  const [editorSession,setDocumentEditor]=useState<DocumentSession>()
  const prepared=itemDocuments.find(document=>document.id===preparedId)
  const availableEditor=editorSession?.mode==='saved'&&!itemDocuments.some(document=>document.id===editorSession.id)?undefined:editorSession
  const documentEditor=availableEditor??(prepared?{...prepared,mode:'saved' as const}:undefined)
  const workflowOrigin=useRef<HTMLElement|null>(null)
  const quickId=useRef('')
  function rememberOrigin(){
    workflowOrigin.current=document.activeElement instanceof HTMLElement?document.activeElement:null
  }
  function restoreOrigin(record=false){
    const origin=workflowOrigin.current
    workflowOrigin.current=null
    requestAnimationFrame(()=>{if(!isCurrentSession())return;if(origin?.isConnected)origin.focus();else if(record&&!document.querySelector(".lf-document-editor[open]"))document.querySelector<HTMLElement>(".page-heading button")?.focus()})
  }
  function closeDocument(){
    setPreparedId('')
    setDocumentEditor(undefined)
    removePhoto()
    restoreOrigin()
  }
  function openQuick(type='Lost',preview=false){
    setRecordType(type)
    setRecordMode(preview?'Document Mode':'Record Mode')
    setCompletion([])
    setReportStamp(campusDateTime())
    setRecordFields(preview?{}:{reporterType:itemReporterTypes[0]})
    setRecordDirty(false)
    recordSaved.current=false
    removePhoto()
    quickId.current='LF-'+crypto.randomUUID().slice(0,8)
    setStage('record')
    setError('')
  }
  const confirmationSubmitted=useRef(false)
  const entry=useDashboardEntry(items,item=>{setSelectedId(item.id);setStage('view');setError('')},()=>{setSelectedId('');openQuick()},()=>{
    setSelectedId('')
    setStage(null)
    setPicker(undefined)
    setDocumentEditor(undefined)
    setPreparedId('')
    removePhoto()
  })
  const selected=items.find(i=>i.id===selectedId)
  const linked=selected?linkedReport(items,selected):undefined
  const matches=new Map(items.map(item=>[item.id,itemMatchState(items,item)]))
  const rows=items.filter(i=>(type==='All'||i.type===type)&&matchesItemStatus(i,status)&&(match==='All'||matches.get(i.id)===match)&&(category==='All Categories'||i.category===category)&&periodMatches(i.date,period)&&`${i.id} ${i.name} ${i.category} ${i.location} ${i.description}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>{
    const descending=sort==='Newest First'||sort.endsWith('Z-A')
    const field=sort.startsWith('Item Name')?'name':sort.startsWith('Category')?'category':sort.startsWith('Location')?'location':null
    const compared=field?a[field].localeCompare(b[field],undefined,{sensitivity:'base',numeric:true}):(a.date+'T'+a.time).localeCompare(b.date+'T'+b.time)
    return (descending?-compared:compared)||a.id.localeCompare(b.id)
  })
  const pageSize=Number(filters.pageSize),pageCount=Math.max(1,Math.ceil(rows.length/pageSize))
  const requestedPage=/^[1-9][0-9]*$/.test(filters.page)&&Number.isSafeInteger(Number(filters.page))?Number(filters.page):1
  const page=Math.min(requestedPage,pageCount),pageRows=rows.slice((page-1)*pageSize,page*pageSize)
  useEffect(()=>{if(filters.page!==String(page))setFilter('page',String(page))},[filters.page,page,setFilter])
  const sortableColumns:Record<string,[string,string]>={'Item Name':['Item Name A-Z','Item Name Z-A'],Category:['Category A-Z','Category Z-A'],Location:['Location A-Z','Location Z-A'],'Date / Time':['Newest First','Oldest First']}
  const emptyState=<div className="empty item-empty"><strong>{items.length?'No items match your search or filters.':'No lost or found items recorded yet.'}</strong><p>{items.length?'Try another search or clear the filters to see more records.':'Select Record Item to add the first report.'}</p>{(search.trim()||type!=='All'||status!=='All'||category!=='All Categories'||period!=='All')&&<button className="outline" onClick={clearFilters}>Clear filters</button>}</div>

  const close=()=>{removePhoto();setStage(null);setError('');setDocumentEditor(undefined);restoreOrigin(stage==='record')}
  const [moreFilters,setMoreFilters]=useState(false)
  const activeFilters:ActiveFilter[]=[
    ...(search.trim()?[{key:'search',label:`Search: ${search.trim()}`,remove:()=>setSearch('')}]:[]),
    ...(type!=='All'?[{key:'type',label:`Record type: ${type}`,remove:()=>setType('All')}]:[]),
    ...(match!=='All'?[{key:'match',label:match,remove:()=>setFilter('match','All')}]:[]),
    ...(status!=='All'?[{key:'status',label:`Status: ${status}`,remove:()=>setStatus('All')}]:[]),
    ...(period!=='All'?[{key:'period',label:`Time period: ${period}`,remove:()=>setPeriod('All')}]:[]),
    ...(category!=='All Categories'?[{key:'category',label:`Category: ${category}`,remove:()=>setCategory('All Categories')}]:[]),
  ]
  const open=(item:Item)=>{setSelectedId(item.id);setStage('view')}
  function openEdit(item:Item){
    if(!hasPermission(currentUser,'lostFound.edit')||!canEditItem(items,item))return
    const {name,category,location,reporter,reporterType,contact,description,brand='',model='',color='',eventAt=''}=item
    setRecordFields({name,category,location,reporter,reporterType,contact,description,brand,model,color,eventAt})
    setRecordDirty(false)
    setReportStamp({...campusDateTime(),date:item.date,time:item.time})
    setRecordType(item.type)
    removePhoto(item.photo)
    setError('')
    setStage('edit')
  }
  function finishEdit(){
    removePhoto()
    setError('')
    setStage('view')
  }
  function prepareDocument(item:Item){
    const template=itemDocumentTemplate(item)
    if(template)setDocumentEditor({id:crypto.randomUUID(),itemId:item.id,template,fields:itemDocumentPrefill(item),mode:'attached'})
  }
  function openSaved({id,itemId,template,fields,revision}:ItemDocument,autoPrint=false){
    if(template==='turnover'&&!mayRelease)return
    rememberOrigin()
    setDocumentEditor({id,itemId,template,fields,revision,mode:'saved',autoPrint})
  }
  function newFromForm(template:ItemDocumentTemplate){openQuick(template==='found'?'Found':'Lost',true)}
  function turnOverEligible(item:Item){
    if(!mayPreviewTurnover)return false
    return mayRelease?item.type==='Found'&&(item.status==='Returned'?!!item.release:!!item.ownershipVerified):canRelease(item)
  }
  const pickerItems=picker?items.filter(item=>picker==='turnover'?turnOverEligible(item):itemDocumentTemplate(item)===picker):[]
  function chooseExisting(item:Item){
    if(picker==='turnover'){
      if(!turnOverEligible(item))return
      const saved=itemDocuments.find(document=>document.itemId===item.id&&document.template==='turnover')
      if(saved){setPicker(undefined);setDocumentEditor({...saved,mode:'saved'});return}
      const release=item.release
      const at=release?campusDateTime(new Date(release.at)):undefined
      const fields={itemReference:item.id,itemName:item.name,itemDescription:item.description,
        recipientName:(release?item.recipient:item.claimant)??'',recipientVerification:item.verification?.idType??'',
        itemLocation:item.location,turnoverAt:at?at.date+'T'+at.time:'',releasingPersonnel:release?.actorName??''}
      setDocumentEditor({id:crypto.randomUUID(),itemId:item.id,template:'turnover',fields,mode:'turnover'})
    }else prepareDocument(item)
    setPicker(undefined)
  }
  function updateRecordPreview(event:FormEvent<HTMLFormElement>){
    const values=Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>
    setRecordFields(previous=>({...previous,...values}))
    setRecordDirty(true)
  }
  const recordTemplate:ItemDocumentTemplate=recordType==='Found'?'found':'lost'
  const documentFields=(fields:Record<string,string>)=>({
    itemName:fields.name??'',itemDescription:fields.description??'',contact:fields.contact??'',
    reportedAt:fields.date&&fields.time?fields.date+'T'+fields.time:'',
    brandModelColor:[fields.brand,fields.model,fields.color].filter(Boolean).join(', '),academicDetails:fields.academicDetails??'',
    ...(recordTemplate==='found'?{finderName:fields.reporter??'',foundLocation:fields.location??'',foundAt:fields.eventAt??''}:
      {reporterName:fields.reporter??'',lastKnownLocation:fields.location??'',lostAt:fields.eventAt??''})
  })
  function commitRecord(prepare:boolean,draft=recordFields){
    if(photoLoading||recordSaved.current)return
    const fields:Record<string,string>={...draft,...campusDateTime()}
    const id=quickId.current
    const form=prepare?{id:crypto.randomUUID(),itemId:id,template:recordTemplate,revision:1 as const,fields:documentFields(fields)}:undefined
    recordSaved.current=true
    if(createItemRecord(id,{type:recordTemplate==='found'?'Found':'Lost',name:fields.name,category:fields.category,
      location:fields.location,date:fields.date,time:fields.time,reporterType:fields.reporterType,
      reporter:fields.reporter,contact:fields.contact,description:fields.description,brand:fields.brand,model:fields.model,color:fields.color,eventAt:fields.eventAt,photo},form)){
      close()
      if(documentsTab)setParams(recordsParams)
      if(form)setPreparedId(form.id)
    }else{
      recordSaved.current=false
      setError('Enter all required details and use a valid campus reporting date.')
    }
  }
  function saveRecord(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const prepare=documentMode||(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='prepare'
    const draft={...recordFields,...Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>}
    setRecordFields(draft)
    const emptyText=['name','location','description','reporter'].find(key=>!draft[key]?.trim())
    if(emptyText){
      setError('Enter the required item and declarant details.')
      recordForm.current?.querySelector<HTMLElement>('[name="'+emptyText+'"]')?.focus()
      return
    }
    if(editing){
      if(photoLoading)return
      const {name,category,location,reporter,reporterType,contact,description,brand,model,color,eventAt}=draft
      if(selected&&editItemRecord(selected.id,{name,category,location,reporter,reporterType,contact,description,brand,model,color,eventAt,photo}))finishEdit()
      else setError('This report could not be updated. Check the details and whether it is still eligible for editing.')
      return
    }
    const missing=(['category','reporterType'] as const).filter(key=>!draft[key])
    if(documentMode&&missing.length){setCompletion(missing);return}
    if(!prepare&&draft.academicDetails?.trim())setDiscardRecord('record-only')
    else commitRecord(prepare,draft)
  }
  function saveDocument(values:Record<string,string>){
    if(!documentEditor||documentEditor.template==='turnover')return false
    const {id,itemId,template}=documentEditor
    return saveItemDocument({id,itemId,template,revision:1,fields:values})
  }
  const found=selected?.type==='Found'?selected:
    linked?.type==='Found'&&reciprocalLostReport(items,linked)?.id===selected?.id?linked:undefined
  function beginConfirmation(next:'verify'|'release'){
    if(next==='release')setReleaseFields({})
    confirmationSubmitted.current=false
    setError('')
    setStage(next)
  }
  function verifyOwnership(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(confirmationSubmitted.current||!hasPermission(currentUser,'lostFound.verify')||!canVerify(found))return
    const fields=new FormData(event.currentTarget)
    const claimant=String(fields.get('claimant')??'').trim()
    const evidence=String(fields.get('evidence')??'').trim()
    const idType=String(fields.get('idType')??'')
    if(!claimant||!evidence||!identificationTypes.includes(idType)||!fields.has('ownershipChecked')){
      setError('Enter the claimant, ID type, and evidence notes, then confirm the checks.')
      return
    }
    if(!changeItem({kind:'verify',id:found.id,claimant,evidence,idType,confirmed:fields.has('ownershipChecked')}))return
    confirmationSubmitted.current=true
    setSelectedId(found.id)
    setError('')
    setStage('verified')
  }
  function releaseItem(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(confirmationSubmitted.current||!hasPermission(currentUser,'lostFound.release')||!canRelease(found))return
    const fields=new FormData(event.currentTarget)
    const recipient=String(fields.get('recipient')??'').trim()
    const releaseLocation=String(fields.get('location')??'').trim()
    if(!recipient||!releaseLocation||!fields.has('handoverConfirmed')){
      setError('Enter the recipient and release location, then confirm the physical handover.')
      return
    }
    if(!confirmItemRelease({itemId:found.id,recipient,location:releaseLocation,remarks:releaseFields.remarks??'',formFields:releaseFields,
      confirmed:fields.has('handoverConfirmed'),recoverLinked:fields.has('recoverLinked')})){
      setError('Release could not be recorded. Review the verification and linked report.')
      return
    }
    confirmationSubmitted.current=true
    setSelectedId(found.id)
    setError('')
  }
  useEffect(()=>{
    if(stage==='release'&&confirmationSubmitted.current&&selected?.status==='Returned'&&selected.release)setStage('returned')
  },[stage,selected])
  function advanceItem(){
    if(hasPermission(currentUser,'lostFound.release')&&canRelease(found)){
      setSelectedId(found.id)
      setStage('verified')
    }else setStage(selected?.matchedId?'linked':'matches')
  }
  function reviewMatch(item:Item){
    rememberOrigin()
    setSelectedId(item.id)
    setStage(matches.get(item.id)==='Confirmed Match'?'linked':'matches')
  }
  const statusIndicator=(item:Item)=><span className="lf-item-status" data-status={item.status}>{item.status}</span>
  function matchIndicator(item:Item){
    const state=matches.get(item.id)
    if(!state)return <span className="lf-match-empty">{item.status==='Returned'||item.status==='Recovered'?'\u2014':'No match'}</span>
    const confirmed=state==='Confirmed Match'
    const count=confirmed?0:suggestMatches(items,item).length
    const Icon=confirmed?Link2:GitCompare
    return <button type="button" className="text-button lf-match-indicator" onClick={()=>reviewMatch(item)}>
      <Icon size={15} aria-hidden="true"/>
      <span>{confirmed?'Confirmed match':count+' possible '+(count===1?'match':'matches')}</span>
      <ChevronRight size={14} aria-hidden="true"/>
    </button>
  }
  function linkReports(candidate:Item){
    if(selected&&changeItem({kind:'match',id:selected.id,candidateId:candidate.id}))setStage('linked')
  }
  const photoFields=<PhotoAttachment label="Item Photo" loading={photoLoading} error={photoError} isCurrentSession={isCurrentSession} onSelect={file=>{if(editing)setRecordDirty(true);selectPhoto(file)}} photo={photo} onRemove={()=>{if(editing)setRecordDirty(true);removePhoto()}}/>
  const input=(name:string,label:string,type='text',required=false)=><Field label={label}><input name={name} type={type}
    defaultValue={recordFields[name]??''} required={required} max={name==='eventAt'?reportStamp.date+'T'+reportStamp.time:undefined}/></Field>
  const operationalField=(name:'category'|'reporterType')=><Field label={name==='category'?'Category *':'Reported by *'}>
    <select name={name} required defaultValue={recordFields[name]??''}><option value="">Select an option</option>
      {(name==='category'?categories:itemReporterTypes).map(value=><option key={value}>{value}</option>)}</select>
  </Field>
  const stamp=<div className="form-grid">
    <Field label={editing?'Original report date':'Report date (automatic)'}><input name="date" type="date" value={reportStamp.date} readOnly/></Field>
    <Field label="Report time (Manila)"><input name="time" type="time" value={reportStamp.time} readOnly/></Field>
  </div>
  const declarant=<div className="form-grid">
    {!documentMode&&operationalField('reporterType')}
    {input('reporter','Declarant name *','text',true)}
    {!editing&&input('academicDetails','Year & Section / Strand / Course')}
    {input('contact','Contact number (optional)','tel')}
  </div>
  const itemFields=<>
    <div className="form-grid">{input('name',documentMode?'Kind of item *':'Item name *','text',true)}
      {!documentMode&&operationalField('category')}
    </div>
    {documentMode&&<h4>Brand, Model and Color</h4>}
    <div className="form-grid lf-intake-characteristics">{input('brand','Brand')}{input('model','Model')}{input('color','Color')}</div>
    <div className="form-grid">{input('location',recordType==='Lost'?'Last seen at *':'Found at *','text',true)}
      {input('eventAt',recordType==='Found'?'Date and time found':'Date and time lost','datetime-local')}
    </div>
    <Field label="Distinguishing features *"><textarea name="description" required defaultValue={recordFields.description??''}/></Field>
  </>

  if(stage==='record'||editing)return <section className="lf-record-workspace" ref={recordWorkspace} tabIndex={-1} aria-label={editing?'Edit Report':'Record Item'}>
    <Heading title={editing?'Edit Report':'Record Item'} subtitle={editing?`${recordType} report · ${selectedId}`:'Lost & Found / Item Records'}/>
    {!editing&&<Segments label="Record workspace mode" options={['Record Mode','Document Mode']} value={recordMode} change={value=>setRecordMode(value==='Document Mode'?'Document Mode':'Record Mode')}/>}
    <div className="lf-record-layout" data-preview={documentMode}>
      <form key={recordMode} id="lf-record-form" ref={recordForm} onSubmit={saveRecord} onChange={updateRecordPreview}>
        {!editing&&<Field label="Record type"><Segments label="New record type" options={['Found','Lost']} value={recordType}
          change={value=>{setRecordType(value);setRecordDirty(true)}}/></Field>}
        {documentMode?<><h3>Report Date and Time</h3>{stamp}<h3>Declarant Information</h3>{declarant}<h3>Item Description</h3>{itemFields}</>:
          <><h3>Item Details</h3>{itemFields}<h3>Declarant Information</h3>{declarant}<h3>Item Photo</h3>{photoFields}
            <h3>System Information</h3>{stamp}{!editing&&<p className="muted">Initial status: {recordType==='Found'?'In Custody':'Unresolved'}</p>}
          </>}
      </form>
      {documentMode&&<section className="lf-record-preview" aria-label="Document Preview">
        <h2>Document Preview <small className="muted">Letter</small></h2>
        <div className="lf-record-paper" ref={previewViewport}>
          <div style={{width:'8.5in',zoom:previewZoom||0.4}}><UNCItemForm template={recordTemplate} fields={documentFields({...recordFields,...reportStamp})}/></div>
        </div>
      </section>}
    </div>
    {error&&<p role="alert" className="error-text">{error}</p>}
    <footer className="lf-record-actions">
      <button type="button" className="outline" onClick={()=>recordDirty||(!editing&&photo)||photoLoading?setDiscardRecord('cancel'):editing?finishEdit():close()}>Cancel</button>
      {!editing&&<button type="submit" value="prepare" form="lf-record-form" className={documentMode?'primary':'outline'} disabled={photoLoading}>Save &amp; Prepare Form</button>}
      {!documentMode&&<button type="submit" form="lf-record-form" className="primary" disabled={photoLoading}>{editing?'Save Changes':'Save Record'}</button>}
    </footer>
    {!!completion.length&&<Modal title="Complete item record" subtitle="Enter the required details for the item logbook." close={()=>setCompletion([])}>
      {dismiss=><form onChange={updateRecordPreview} onSubmit={event=>{
        event.preventDefault()
        const draft={...recordFields,...Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>}
        setRecordFields(draft)
        setCompletion([])
        commitRecord(true,draft)
      }}>
        {completion.map(name=><div key={name}>{operationalField(name)}</div>)}
        <Footer close={dismiss}><button type="submit" className="primary" disabled={photoLoading}>Save &amp; Prepare Form</button></Footer>
      </form>}
    </Modal>}
    {discardRecord&&<Modal title={discardRecord==='cancel'?'Discard this record?':'Save without a form?'} close={()=>setDiscardRecord(undefined)}>
      {dismiss=><><p>{discardRecord==='cancel'?'Unsaved changes will be discarded.':'Form-only fields will be discarded. The item record will still be saved.'}</p>
      <Footer close={dismiss}><button type="button" className="primary" onClick={()=>{setDiscardRecord(undefined);if(discardRecord!=='cancel')commitRecord(false);else if(editing)finishEdit();else close()}}>{discardRecord==='cancel'?'Discard changes':'Save Record'}</button></Footer></>}
    </Modal>}
  </section>
  return <><DashboardContext {...entry}/><Heading title="Lost & Found" subtitle="Record, search, match, verify, and track lost and found property." action={!documentsTab&&
    <button type="button" className="primary" onClick={()=>{rememberOrigin();openQuick()}}>+ Record Item</button>}/>
  <nav className="tabs panel lf-workspace-tabs" aria-label="Lost and Found workspace">
    <Link className={!documentsTab?'primary':undefined} aria-current={!documentsTab?'page':undefined} to={{search:recordsParams.toString()}}>Item Records</Link>
    <Link className={documentsTab?'primary':undefined} aria-current={documentsTab?'page':undefined} to={{search:documentsParams.toString()}}>Documents</Link>
  </nav>
  {documentsTab?<Suspense fallback={<p role="status">Loading documents…</p>}><LostFoundDocuments items={items} documents={itemDocuments} showFinalRelease={mayRelease}
    onNew={template=>{rememberOrigin();newFromForm(template)}}
    onExisting={template=>{rememberOrigin();setPicker(template)}}
    onTurnover={()=>{rememberOrigin();setPicker('turnover')}}
    onViewItem={open} onOpen={openSaved}/></Suspense>:<><Stats title="Lost & found overview" metadata="All recorded dates" context="Match indicators are counted separately from item status." rows={[
{label:'Found Items In Custody',value:items.filter(i=>i.status==='In Custody').length,note:'Found reports not yet marked returned',emphasis:'attention',href:summaryHref('/lost-found',{type:'Found',status:'In Custody',period:'All'})},
{label:'Unresolved Lost Reports',value:items.filter(i=>i.status==='Unresolved').length,note:'Lost reports awaiting recovery',emphasis:'urgent',href:summaryHref('/lost-found',{type:'Lost',status:'Unresolved',period:'All'})},
{label:'Reports with Possible Matches',value:items.filter(i=>matches.get(i.id)==='Possible Match').length,note:'Reports with active suggestions',emphasis:'attention',href:summaryHref('/lost-found',{match:'Possible Match',period:'All'})},
{label:'Recovered Lost Reports',value:items.filter(i=>i.status==='Recovered').length,note:'Recovery confirmed',href:summaryHref('/lost-found',{type:'Lost',status:'Recovered',period:'All'})},{label:'Found Items Returned',value:items.filter(i=>i.type==='Found'&&i.status==='Returned').length,note:'Found records only; linked lost reports excluded',href:summaryHref('/lost-found',{type:'Found',status:'Returned',period:'All'})}]}/><Panel title="Item Records" className="record-filters record-results-panel" action={<FilterResults count={rows.length} total={items.length} unit="records" active={activeFilters.length>0} clear={clearFilters}/>} >
    <div className="record-toolbar">
      <QuickFilters label="Record type" options={['All','Lost','Found']} value={type} change={setType}/>
      <div className="record-toolbar-search"><SearchBox value={search} change={setSearch} placeholder="Search lost and found items..."/></div>
      <FilterControl label="Sort"><Select label="Sort items" value={sort} change={setSort} options={itemSorts}/></FilterControl><FilterControl label="View"><Segments responsiveTableLabel label="Display mode" options={['Table','Grid']} value={view} change={setView}/></FilterControl>
      <MoreFiltersButton expanded={moreFilters} toggle={()=>setMoreFilters(v=>!v)} active={Number(status!=='All')+Number(match!=='All')+Number(category!=='All Categories')+Number(period!=='All')} controls="item-extra-filters"/>
    </div>
    <div className="filter-row record-filter-row record-extra-filters" id="item-extra-filters" hidden={!moreFilters}>
      <FilterControl label="Status"><Select label="Item status" options={['All',...itemStatuses]} value={status} change={setStatus}/></FilterControl>
      <FilterControl label="Match"><Select label="Match state" options={['All','Possible Match','Confirmed Match']} value={match} change={value=>setFilter('match',value)}/></FilterControl>
      <FilterControl label="Category"><Select label="Category" value={category} change={setCategory} options={['All Categories',...categories]}/></FilterControl>
      <FilterControl label="Time period"><Select label="Item time period" options={['Today','Week','Month','All']} value={period} change={setPeriod}/></FilterControl>
    </div>
    <FilterChips filters={activeFilters}/>
    {view==='Table'?<ResponsiveRecords label="Item records" records={pageRows.map(i=>({id:i.id,title:i.name,badges:<Badge value={i.type}/>,metadata:[{label:'Date',value:dateLabel(i.date)+' '+i.time},{label:'Location',value:i.location},{label:'Status',value:statusIndicator(i)},{label:'Matching',value:matchIndicator(i)}],actions:<button className="outline" onClick={()=>open(i)} aria-label={`View details for ${i.name}`}>View details</button>}))} empty={emptyState}><div className="table-scroll"><table className="record-table-headers lf-logbook-table"><thead><tr>{['Item Name','Category','Location','Date / Time','Type','Status','Matching','Actions'].map(h=>{const pair=sortableColumns[h],active=pair?.includes(sort);return <th key={h} scope="col" aria-sort={pair?(active?((sort==='Newest First'||sort.endsWith('Z-A'))?'descending':'ascending'):'none'):undefined}>{pair?<button className="item-sort-button" onClick={()=>setSort(active&&sort===pair[0]?pair[1]:pair[0])}>{h}<span aria-hidden="true">{active?(sort==='Newest First'||sort.endsWith('Z-A')?' \u2193':' \u2191'):' \u2195'}</span></button>:h}</th>})}</tr></thead><tbody>{rows.length?pageRows.map(i=><tr key={i.id} data-record-id={i.id}><td>{i.name}</td><td>{i.category}</td><td>{i.location}</td><td>{dateLabel(i.date)} · {i.time}</td><td>{i.type}<small className="muted block">By {i.reporterType}</small></td><td>{statusIndicator(i)}</td><td>{matchIndicator(i)}</td><td><button className="text-button" onClick={()=>open(i)}>View</button></td></tr>):<tr><td colSpan={8}>{emptyState}</td></tr>}</tbody></table></div></ResponsiveRecords>:<div className="item-grid lost-found-grid">{pageRows.map(i=><article className="item-card" key={i.id}><div className="item-photo">{(i.photo||staticImages['/public/design/item-placeholder.png'])&&<img src={i.photo||staticImages['/public/design/item-placeholder.png']} alt={i.name}/>}</div><div className="item-info"><div className="module-heading"><h3>{i.name}</h3><Badge value={i.type}/></div><p>{i.category}</p><dl className="details-grid"><div><dt>Recorded By</dt><dd>{i.reporterType}</dd></div><div><dt>Location</dt><dd>{i.location}</dd></div><div><dt>Date / Time</dt><dd>{dateLabel(i.date)} · {i.time}</dd></div><div><dt>Status</dt><dd>{statusIndicator(i)}</dd></div><div><dt>Matching</dt><dd>{matchIndicator(i)}</dd></div></dl><button className="text-button" onClick={()=>open(i)}>VIEW</button></div></article>)}{!rows.length&&emptyState}</div>}<div className="item-pagination" aria-label="Item record pages"><span role="status">{rows.length?`Showing ${(page-1)*pageSize+1} to ${Math.min(page*pageSize,rows.length)} of ${rows.length} records`:'Showing 0 records'}</span><label>Records per page <select aria-label="Records per page" value={filters.pageSize} onChange={e=>setFilter('pageSize',e.target.value)}>{[10,25,50].map(size=><option key={size}>{size}</option>)}</select></label><div><button className="outline" disabled={page===1} onClick={()=>setFilter('page',String(page-1))}>Previous</button><span>Page {page} of {pageCount}</span><button className="outline" disabled={page===pageCount||!rows.length} onClick={()=>setFilter('page',String(page+1))}>Next</button></div></div></Panel>
  </>}

  {picker&&<Modal title={picker==='turnover'?'Choose a Found item for Turn-over':'Choose an existing item'} close={()=>{setPicker(undefined);restoreOrigin()}}>
    {dismiss=>pickerItems.length?<form onSubmit={event=>{
      event.preventDefault()
      const item=pickerItems.find(item=>item.id===new FormData(event.currentTarget).get('item'))
      if(item)chooseExisting(item)
    }}>
      {picker==='turnover'&&<p className="muted">{mayRelease?'Choose a verified item or an item with a recorded release. This form is preview-only.':'Choose a verified item still in custody to preview the form.'}</p>}
      <Field label="Item reference"><select name="item" required defaultValue=""><option value="">Select an item</option>
        {pickerItems.map(item=><option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}
      </select></Field>
      <Footer close={dismiss}><button type="submit" className="primary">Open form</button></Footer>
    </form>:<><p className="muted">{picker==='turnover'?'No Found items have verified ownership or a recorded release.':'No matching item records are available.'}</p><Footer close={dismiss}/></>}
  </Modal>}
  {selected&&stage&&<Modal key={stage} title={({view:'Item Details',matches:'Possible Matches',linked:'Linked Reports',verify:'Verify Ownership',verified:'Ownership Verified',release:'Record Physical Release',returned:'Item Returned',recover:'Confirm Recovery'})[stage]} className={stage==='view'?'lost-item-dialog':stage==='matches'?'match-dialog':undefined} close={close} subtitle={stage==='verify'?'The claimant must appear in person for verification.':stage==='release'?'Only proceed after handing the item to the verified claimant.':undefined}>{dismiss=><>
    {stage!=='matches'&&stage!=='view'&&<div className="detail-heading"><div><h3>{selected.name}</h3><Badge value={selected.type}/></div><Badge value={selected.status}/></div>}
    {stage==='view'&&<ItemDetails key={selected.id} item={selected} linked={linked} handover={found} close={dismiss} matchCount={suggestMatches(items,selected).length} onMatch={()=>{
      if(!linked){reviewMatch(selected);return}
      open(linked)
      requestAnimationFrame(()=>document.querySelector<HTMLElement>('.lost-item-heading h3')?.focus())
    }}
      onRecover={hasPermission(currentUser,'lostFound.recover')&&canRecover(items,selected)?()=>{setError('');setStage('recover')}:undefined}
      onEdit={hasPermission(currentUser,'lostFound.edit')&&canEditItem(items,selected)?()=>openEdit(selected):undefined} showRelease={mayRelease}
      actionLabel={hasPermission(currentUser,'lostFound.release')&&canRelease(found)?'Record Physical Release':undefined} advance={advanceItem}
      documents={itemDocuments.filter(document=>document.itemId===selected.id)} verifyDirect={hasPermission(currentUser,'lostFound.verify')&&selected.type==='Found'&&canVerify(selected)?()=>beginConfirmation('verify'):undefined}
      onPrepare={()=>{rememberOrigin();prepareDocument(selected)}}
      onOpenDocument={document=>openSaved(document)}/>}
    {stage==='matches'&&<ItemMatchReview selected={selected} items={items} link={linkReports} dismissMatch={candidate=>changeItem({kind:'dismiss',id:selected.id,candidateId:candidate.id})} close={dismiss}/>}
    {stage==='linked'&&<><div className="callout amber"><strong>Confirmed Match</strong><p>The found item and lost report are linked for Security Office review.</p></div><h3>Linked Records</h3><div className="form-grid">{[selected,linked].filter(Boolean).map(i=><div className="callout" key={i!.id}><button type="button" className="text-button" onClick={()=>open(i!)}>{i!.type} report {i!.id}</button><p>{i!.name}</p><p>{i!.location} · {dateLabel(i!.date)}</p></div>)}</div><p>Compare unique details and confirm identity and ownership in person. Do not release yet.</p><Footer close={dismiss}>{hasPermission(currentUser,'lostFound.verify')&&canVerify(found)&&<button className="primary" onClick={()=>beginConfirmation('verify')}>Verify Ownership</button>}</Footer></>}
    {stage==='recover'&&<form onSubmit={event=>{
      event.preventDefault()
      if(changeItem({kind:'recover',id:selected.id,confirmed:new FormData(event.currentTarget).has('recoveryConfirmed')}))setStage('view')
      else setError('Recovery could not be recorded.')
    }}>
      <label className="checks"><input type="checkbox" name="recoveryConfirmed" required/> I confirm that the lost item was recovered.</label>
      {error&&<p role="alert" className="error-text">{error}</p>}
      <Footer close={dismiss}><button className="primary" type="submit">Confirm Recovery</button></Footer>
    </form>}
    {stage==='verify'&&<form onSubmit={verifyOwnership}>
      <div className="callout amber">Linking reports does not confirm that the claimant owns the item.</div>
      <h3>Claimant and Item Checks</h3>
      <div className="form-grid">
        <Field label="Claimant Name *"><input name="claimant" required pattern=".*\S.*"/></Field>
        <Field label="ID Type Checked *"><select name="idType" required defaultValue=""><option value="">Select identification type</option>{identificationTypes.map(type=><option key={type}>{type}</option>)}</select></Field>
      </div>
      <Field label="Ownership Evidence Notes *"><textarea name="evidence" required/></Field>
      <div className="checks"><label><input name="ownershipChecked" type="checkbox" required/>Identity checked, item details compared, and ownership evidence reviewed.</label></div>
      {error&&<p role="alert" className="error-text">{error}</p>}
      <Footer close={dismiss}><button className="primary" type="submit">Confirm Verification</button></Footer>
    </form>}
    {stage==='verified'&&<>
      <div className="callout green">Ownership Verified &mdash; Item Still Held</div>
      <OwnershipFacts item={selected}/>
      <p>Physical release requires a separate confirmation and record.</p>
      <Footer close={dismiss}>{hasPermission(currentUser,'lostFound.release')&&canRelease(selected)&&<button className="primary" onClick={()=>beginConfirmation('release')}>Record Physical Release</button>}</Footer>
    </>}
    {mayRelease&&stage==='release'&&<form onSubmit={releaseItem}>
      <div className="callout amber">Verification Complete &mdash; Release Still Pending</div>
      <h3>Handover Details</h3>
      <div className="form-grid">
        <Field label="Recipient Name *"><input name="recipient" defaultValue={selected.claimant} required pattern=".*\S.*"/></Field>
        <Field label="Release Location *"><input name="location" required placeholder="e.g., UNC Security Office"/></Field>
        <Field label="Released By"><input disabled value={currentUser?.name??''}/></Field>
        <Field label="Release Date / Time"><input disabled value="Recorded on confirmation (Asia/Manila)"/></Field>
      </div>
      <div className="checks"><label><input name="handoverConfirmed" type="checkbox" required/>I confirm the item was physically handed to the verified claimant.</label></div>
      {found&&reciprocalLostReport(items,found)?.status==='Unresolved'&&
        <label className="checks"><span><input name="recoverLinked" type="checkbox"/> I confirm recovery for the linked Lost report.</span></label>}
      <button type="button" className="outline" onClick={event=>{
        const fields=new FormData(event.currentTarget.form!)
        rememberOrigin()
        setDocumentEditor({id:crypto.randomUUID(),itemId:selected.id,template:'turnover',mode:'turnover',fields:{
          itemLocation:selected.location,...releaseFields,
          itemReference:selected.id,itemName:selected.name,itemDescription:selected.description,
          recipientName:String(fields.get('recipient')||selected.claimant||''),
          recipientVerification:selected.verification?.idType??'',releasingPersonnel:currentUser?.name??'',turnoverAt:'',
        }})
      }}>Prepare Turn-over Form</button>
      {error&&<p role="alert" className="error-text">{error}</p>}
      <Footer close={dismiss}><button className="primary" type="submit">Confirm Release</button></Footer>
    </form>}
    {stage==='returned'&&<>
      <div className="callout green">Returned &mdash; Process Complete</div>
      <ReleaseFacts item={selected}/>
      <p>Physical handover has been confirmed in this frontend demonstration.</p>
      <Footer close={dismiss}/>
    </>}
  </>}</Modal>}
  {documentEditor&&<Suspense fallback={<p role="status">Loading document…</p>}>
    <SampleDocumentEditor key={documentEditor.id} template={documentEditor.template} initialValues={documentEditor.fields} isCurrentSession={isCurrentSession}
      lockedFields={documentEditor.mode==='turnover'&&stage==='release'?
        ['referenceNumber','itemReference','itemName','itemDescription','recipientName','recipientVerification','releasingPersonnel','turnoverAt']:
        Object.keys(documentEditor.fields).filter(name=>documentEditor.mode!=='turnover'||name==='itemReference'||name==='itemName'||name==='itemDescription')}
      legacy={documentEditor.mode==='saved'&&!documentEditor.revision} readOnly={documentEditor.mode==='saved'||documentEditor.mode==='turnover'&&!mayRelease} autoPrint={documentEditor.autoPrint} previewOnly={documentEditor.mode==='turnover'&&stage!=='release'}
      pendingRelease={documentEditor.mode==='turnover'&&stage==='release'} close={closeDocument}
      onSave={documentEditor.mode==='attached'?saveDocument:
        documentEditor.mode==='turnover'&&stage==='release'?fields=>{setReleaseFields(fields);return true}:undefined}/>
  </Suspense>}</>
}
