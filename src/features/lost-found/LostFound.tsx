import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { useSummaryHref } from '../../shared/hooks/useSummaryHref'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { FormEvent } from 'react'
import { useDemo } from '../../app/store'
import { dateLabel, periodMatches } from '../../data/data'
import { useCampusDate } from '../../shared/hooks/useCampusDate'
import type { Item } from '../../data/data'
import { ItemMatchReview } from './ItemMatchReview'
import ItemDetails, { OwnershipFacts, ReleaseFacts } from './ItemDetails'
import { UNCItemForm } from './LostFoundDocumentTemplates'
import type { SampleTemplate } from './SampleDocumentEditor'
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
type Stage='record'|'view'|'matches'|'linked'|'verify'|'verified'|'release'|'returned'
function canVerify(item:Item|undefined):item is Item{
  return item?.type==='Found'&&item.status!=='Returned'&&!item.ownershipVerified&&!item.verification&&!item.release
}
function canRelease(item:Item|undefined):item is Item{
  return item?.type==='Found'&&item.status!=='Returned'&&!!item.ownershipVerified&&!item.release
}
export default function LostFound(){
  const summaryHref=useSummaryHref()
  const campusToday=useCampusDate()
  const {items,setItems,itemDocuments,saveItemDocument,createItemRecord,confirmItemRelease,currentUser}=useDemo()
  const [params,setParams]=useSearchParams()
  const documentsTab=params.get('tab')==='documents'
  const recordsParams=new URLSearchParams(params);recordsParams.delete('tab')
  const documentsParams=new URLSearchParams(params);documentsParams.set('tab','documents')
  const {filters,setFilter}=useLogbookFilters<typeof logbookDefaults>(logbookDefaults,itemPresets,{type:['All','Lost','Found'],status:['All','Awaiting Return','Possible Match','Unclaimed','Returned','Overdue'],period:['Today','Week','Month','All'],category:['All Categories',...categories],sort:itemSorts,display:['Table','Grid'],pageSize:['10','25','50']},{resetPageOnChange:['search','type','status','period','category','sort','pageSize']})
  const {search,type,status,period,category,sort}=filters
  const setSearch=(value:string)=>setFilter('search',value),setType=(value:string)=>setFilter('type',value),setStatus=(value:string)=>setFilter('status',value),setPeriod=(value:string)=>setFilter('period',value),setCategory=(value:string)=>setFilter('category',value),setSort=(value:string)=>setFilter('sort',value)
  const view=filters.display,setView=(value:string)=>setFilter('display',value)
  const clearFilters=()=>{const next=new URLSearchParams(params);for(const key of ['search','type','status','period','category','view','page'])next.delete(key);setParams(next,{replace:true})}
  const [stage,setStage]=useState<Stage|null>(null),[selectedId,setSelectedId]=useState(''),[recordType,setRecordType]=useState('Lost'),[photo,setPhoto]=useState<string>(),[error,setError]=useState('')
  const recordWorkspace=useRef<HTMLElement>(null)
  useEffect(()=>{if(stage==='record')recordWorkspace.current?.focus()},[stage])
  const [showPreview,setShowPreview]=useState(false),[recordView,setRecordView]=useState('Editor')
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
  },[showPreview,recordView])
  const [releaseFields,setReleaseFields]=useState<Record<string,string>>({})
  const [picker,setPicker]=useState<SampleTemplate>()
  const [editorSession,setDocumentEditor]=useState<DocumentSession>()
  const prepared=itemDocuments.find(document=>document.id===preparedId)
  const documentEditor=editorSession??(prepared?{...prepared,mode:'saved' as const}:undefined)
  const workflowOrigin=useRef<HTMLElement|null>(null)
  const quickId=useRef('')
  function rememberOrigin(){
    workflowOrigin.current=document.activeElement instanceof HTMLElement?document.activeElement:null
  }
  function restoreOrigin(record=false){
    const origin=workflowOrigin.current
    workflowOrigin.current=null
    requestAnimationFrame(()=>{if(origin?.isConnected)origin.focus();else if(record&&!document.querySelector(".lf-document-editor[open]"))document.querySelector<HTMLElement>(".page-heading button")?.focus()})
  }
  function closeDocument(){
    setPreparedId('')
    setDocumentEditor(undefined)
    removePhoto()
    restoreOrigin()
  }
  function openQuick(type='Lost',preview=false){
    setRecordType(type)
    setShowPreview(preview)
    setRecordView('Editor')
    setReportStamp(campusDateTime())
    setRecordFields({})
    setRecordDirty(false)
    recordSaved.current=false
    removePhoto()
    quickId.current='LF-'+crypto.randomUUID().slice(0,8)
    setStage('record')
    setError('')
  }
  const photoRead=useRef(0)
  const confirmationSubmitted=useRef(false)
  const [photoLoading,setPhotoLoading]=useState(false),[photoError,setPhotoError]=useState('')
  useEffect(()=>()=>{photoRead.current++},[])
  function selectPhoto(file:File){
    const request=++photoRead.current;setPhotoLoading(false);setPhotoError('')
    if(!file.type.startsWith('image/')||file.size>5_000_000){setPhotoError('Choose an image no larger than 5 MB.');return}
    setPhotoLoading(true);const reader=new FileReader()
    reader.onload=()=>{if(request!==photoRead.current)return;setPhoto(String(reader.result));setPhotoLoading(false)}
    reader.onerror=()=>{if(request!==photoRead.current)return;setPhotoError('The photo could not be read. Choose another image.');setPhotoLoading(false)}
    reader.readAsDataURL(file)
  }
  function removePhoto(){photoRead.current++;setPhoto(undefined);setPhotoLoading(false);setPhotoError('')}
  const entry=useDashboardEntry(items,item=>{setSelectedId(item.id);setStage('view');setError('')},()=>{setSelectedId('');setRecordType('Lost');setPhoto(undefined);openQuick()})
  const selected=items.find(i=>i.id===selectedId)
  const linked=items.find(i=>i.id===selected?.matchedId)
  const rows=items.filter(i=>(type==='All'||i.type===type)&&matchesItemStatus(i,status)&&(category==='All Categories'||i.category===category)&&periodMatches(i.date,period)&&`${i.id} ${i.name} ${i.category} ${i.location} ${i.description}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>{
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
    ...(status!=='All'?[{key:'status',label:`Status: ${status}`,remove:()=>setStatus('All')}]:[]),
    ...(period!=='All'?[{key:'period',label:`Time period: ${period}`,remove:()=>setPeriod('All')}]:[]),
    ...(category!=='All Categories'?[{key:'category',label:`Category: ${category}`,remove:()=>setCategory('All Categories')}]:[]),
  ]
  const open=(item:Item)=>{setSelectedId(item.id);setStage('view')}
  function prepareDocument(item:Item){
    const template=itemDocumentTemplate(item)
    if(template)setDocumentEditor({id:crypto.randomUUID(),itemId:item.id,template,fields:itemDocumentPrefill(item),mode:'attached'})
  }
  function openSaved({id,itemId,template,fields,revision}:ItemDocument,autoPrint=false){
    rememberOrigin()
    setDocumentEditor({id,itemId,template,fields,revision,mode:'saved',autoPrint})
  }
  function newFromForm(template:ItemDocumentTemplate){openQuick(template==='found'?'Found':'Lost',true)}
  function turnOverEligible(item:Item){
    return item.type==='Found'&&(item.status==='Returned'?!!item.release:!!item.ownershipVerified)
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
    setRecordFields(Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>)
    setRecordDirty(true)
  }
  const recordTemplate:ItemDocumentTemplate=recordType==='Found'?'found':'lost'
  const documentFields=(fields:Record<string,string>)=>({
    itemName:fields.name??'',itemDescription:fields.description??'',contact:fields.contact??'',
    reportedAt:fields.date&&fields.time?fields.date+'T'+fields.time:'',
    brandModelColor:fields.brandModelColor??'',academicDetails:fields.academicDetails??'',
    ...(recordTemplate==='found'?{finderName:fields.reporter??'',foundLocation:fields.location??'',foundAt:fields.eventAt??''}:
      {reporterName:fields.reporter??'',lastKnownLocation:fields.location??'',lostAt:fields.eventAt??''})
  })
  function commitRecord(prepare:boolean){
    if(photoLoading||recordSaved.current||!recordForm.current)return
    const fields:Record<string,string>={...Object.fromEntries(new FormData(recordForm.current)) as Record<string,string>,...campusDateTime()}
    const id=quickId.current
    const form=prepare?{id:crypto.randomUUID(),itemId:id,template:recordTemplate,revision:1 as const,fields:documentFields(fields)}:undefined
    recordSaved.current=true
    if(createItemRecord(id,{type:recordTemplate==='found'?'Found':'Lost',name:fields.name,category:fields.category,
      location:fields.location,date:fields.date,time:fields.time,reporterType:fields.reporterType,
      reporter:fields.reporter,contact:fields.contact,description:fields.description,photo},form)){
      close()
      if(documentsTab)setParams(recordsParams)
      if(form)setPreparedId(form.id)
    }else{
      recordSaved.current=false
      setRecordView('Editor')
      setError('Enter all required details and use a valid campus reporting date.')
    }
  }
  function saveRecord(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const prepare=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='prepare'
    if(!prepare&&['brandModelColor','academicDetails','eventAt'].some(key=>String(new FormData(event.currentTarget).get(key)??'').trim()))setDiscardRecord('record-only')
    else commitRecord(prepare)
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
    if(confirmationSubmitted.current||currentUser?.role!=='Security Head'||!canVerify(found))return
    const lost=reciprocalLostReport(items,found)
    if(found.matchedId&&(!lost||lost.status==='Returned')){setError('The linked lost report is unavailable for verification.');return}
    const fields=new FormData(event.currentTarget)
    const claimant=String(fields.get('claimant')??'').trim()
    const evidence=String(fields.get('evidence')??'').trim()
    const idType=String(fields.get('idType')??'')
    if(!claimant||!evidence||!identificationTypes.includes(idType)||!fields.has('ownershipChecked')){
      setError('Enter the claimant, ID type, and evidence notes, then confirm the checks.')
      return
    }
    const verification={idType,actorId:currentUser.accountId,actorName:currentUser.name,at:new Date().toISOString()}
    confirmationSubmitted.current=true
    setItems(records=>{
      const item=records.find(record=>record.id===found.id)
      if(!canVerify(item))return records
      const currentLost=reciprocalLostReport(records,item)
      if(item.matchedId!==found.matchedId||currentLost?.id!==lost?.id||currentLost?.status==='Returned')return records
      return records.map(record=>record.id===item.id?{...record,ownershipVerified:true,claimant,evidence,verification}:record)
    })
    setSelectedId(found.id)
    setError('')
    setStage('verified')
  }
  function releaseItem(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(confirmationSubmitted.current||currentUser?.role!=='Security Head'||!canRelease(found))return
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
    if(canRelease(found)){
      setSelectedId(found.id)
      setStage('verified')
    }else setStage(selected?.matchedId?'linked':'matches')
  }
  function linkReports(candidate:Item){
    if(!selected||selected.matchedId||selected.status==='Returned'||candidate.type===selected.type||candidate.category!==selected.category||candidate.status==='Returned'||candidate.matchedId)return
    setItems(old=>old.map(record=>record.id===selected.id?{...record,matchedId:candidate.id,status:'Possible Match'}:record.id===candidate.id?{...record,matchedId:selected.id,status:'Possible Match'}:record))
    setStage('linked')
  }
  const photoFields=<PhotoAttachment key={recordView} label="Item Photo" loading={photoLoading} error={photoError} onSelect={selectPhoto} photo={photo} onRemove={removePhoto}/>

  if(stage==='record')return <section className="lf-record-workspace" ref={recordWorkspace} tabIndex={-1} aria-label="Record Item">
    <Heading title="Record Item" subtitle="Lost & Found / Item Records" action={<button type="button" className="outline"
      aria-expanded={showPreview} onClick={()=>{setShowPreview(!showPreview);setRecordView('Editor')}}>{showPreview?'Hide Preview':'Show Preview'}</button>}/>
    {showPreview&&<div className="lf-record-tabs"><Segments label="Record workspace view" options={['Editor','Preview']} value={recordView} change={setRecordView}/></div>}
    <div className="lf-record-layout" data-preview={showPreview} data-view={recordView}>
      <form id="lf-record-form" ref={recordForm} onSubmit={saveRecord} onChange={updateRecordPreview} onInvalidCapture={()=>{if(recordView==='Preview'){setRecordView('Editor');requestAnimationFrame(()=>recordForm.current?.querySelector<HTMLElement>(':invalid')?.focus())}}}>
        <Field label="RECORD TYPE"><Segments label="New record type" options={['Found','Lost']} value={recordType} change={value=>{setRecordType(value);setRecordDirty(true)}}/></Field>
        <h3>Item Details</h3><div className="form-grid">
        <Field label="Item name *"><input name="name" required placeholder="e.g., Black leather wallet"/></Field>
        <Field label="Category *"><select name="category" required><option value="">Select category</option>{categories.map(c=><option key={c}>{c}</option>)}</select></Field>
        <Field label={recordType==='Lost'?'Last seen at *':'Found at *'}><input name="location" required placeholder="e.g., Gymnasium Lobby"/></Field>
        <div className="form-grid">
        <Field label="Report date (automatic)"><input name="date" type="date" value={reportStamp.date} readOnly/></Field>
        <Field label="Report time (Manila)"><input name="time" type="time" value={reportStamp.time} readOnly/></Field>
        </div></div>
        <Field label="Distinguishing features *"><textarea name="description" required placeholder="Describe the item: color, brand, features, or identifying details"/></Field>
        <div className="form-grid">
        <Field label="Brand, model and color"><input name="brandModelColor"/></Field>
        <Field label={recordType==='Found'?'Date and time found':'Date and time lost'}><input name="eventAt" type="datetime-local" max={campusToday+"T23:59"}/></Field>
        </div>
        <h3>Declarant Information</h3><div className="form-grid">
        <Field label="Reported by *"><select name="reporterType" required>{itemReporterTypes.map(v=><option key={v}>{v}</option>)}</select></Field>
        <Field label="Reporter name *"><input name="reporter" required placeholder="Full name"/></Field>
        <Field label="Contact number"><input name="contact" type="tel" placeholder="Contact for updates"/></Field>
        <Field label="Year & Section / Strand / Course"><input name="academicDetails"/></Field>{photoFields}</div>
      </form>
      {showPreview&&<section className="lf-record-preview">
        <h2>Document Preview <small className="muted">Letter</small></h2>
        <div className="lf-record-paper" ref={previewViewport}>
          <div style={{width:'8.5in',zoom:previewZoom||0.4}}><UNCItemForm template={recordTemplate} fields={documentFields({...recordFields,...reportStamp})}/></div>
        </div>
      </section>}
    </div>
    {error&&<p role="alert" className="error-text">{error}</p>}
    <footer className="lf-record-actions">
      <button type="button" className="outline" onClick={()=>recordDirty||photo||photoLoading?setDiscardRecord('cancel'):close()}>Cancel</button>
      <button type="submit" value="prepare" form="lf-record-form" className="outline" disabled={photoLoading}>Save &amp; Prepare Form</button>
      <button type="submit" form="lf-record-form" className="primary" disabled={photoLoading}>Save Record</button>
    </footer>
    {discardRecord&&<Modal title={discardRecord==='cancel'?'Discard this record?':'Save without a form?'} close={()=>setDiscardRecord(undefined)}>
      {dismiss=><><p>{discardRecord==='cancel'?'Unsaved changes will be discarded.':'Form-only fields will be discarded. The item record will still be saved.'}</p>
      <Footer close={dismiss}><button type="button" className="primary" onClick={()=>{setDiscardRecord(undefined);if(discardRecord==='cancel')close();else commitRecord(false)}}>{discardRecord==='cancel'?'Discard changes':'Save Record'}</button></Footer></>}
    </Modal>}
  </section>
  return <><DashboardContext {...entry}/><Heading title="Lost & Found" subtitle="Record, search, match, verify, and track lost and found property." action={!documentsTab&&
    <button type="button" className="primary" onClick={()=>{rememberOrigin();openQuick()}}>+ Record Item</button>}/>
  <nav className="tabs panel lf-workspace-tabs" aria-label="Lost and Found workspace">
    <Link className={!documentsTab?'primary':undefined} aria-current={!documentsTab?'page':undefined} to={{search:recordsParams.toString()}}>Item Records</Link>
    <Link className={documentsTab?'primary':undefined} aria-current={documentsTab?'page':undefined} to={{search:documentsParams.toString()}}>Documents</Link>
  </nav>
  {documentsTab?<Suspense fallback={<p role="status">Loading documents…</p>}><LostFoundDocuments items={items} documents={itemDocuments}
    onNew={template=>{rememberOrigin();newFromForm(template)}}
    onExisting={template=>{rememberOrigin();setPicker(template)}}
    onTurnover={()=>{rememberOrigin();setPicker('turnover')}}
    onViewItem={open} onOpen={openSaved}/></Suspense>:<><Stats title="Lost & found overview" metadata="All recorded dates" context="Overdue items and possible-match reports may overlap other counts." rows={[
{label:'Found Items Awaiting Return',value:items.filter(i=>i.type==='Found'&&i.status!=='Returned').length,note:'Found reports not yet marked returned',emphasis:'attention',href:summaryHref('/lost-found',{type:'Found',status:'Awaiting Return',period:'All'})},
{label:'Overdue Found Items',value:items.filter(i=>i.type==='Found'&&i.status==='Overdue').length,note:'Found reports marked overdue',emphasis:'urgent',href:summaryHref('/lost-found',{type:'Found',status:'Overdue',period:'All'})},
{label:'Reports with Possible Matches',value:items.filter(i=>i.status==='Possible Match').length,note:'Flagged reports, not unique matched pairs',emphasis:'attention',href:summaryHref('/lost-found',{status:'Possible Match',period:'All'})},
{label:'Found Items Returned',value:items.filter(i=>i.type==='Found'&&i.status==='Returned').length,note:'Found records only; linked lost reports excluded',href:summaryHref('/lost-found',{type:'Found',status:'Returned',period:'All'})}]}/><Panel title="Item Records" className="record-filters record-results-panel" action={<FilterResults count={rows.length} total={items.length} unit="records" active={activeFilters.length>0} clear={clearFilters}/>} >
    <div className="record-toolbar">
      <QuickFilters label="Record type" options={['All','Lost','Found']} value={type} change={setType}/>
      <div className="record-toolbar-search"><SearchBox value={search} change={setSearch} placeholder="Search lost and found items..."/></div>
      <FilterControl label="Sort"><Select label="Sort items" value={sort} change={setSort} options={itemSorts}/></FilterControl><FilterControl label="View"><Segments responsiveTableLabel label="Display mode" options={['Table','Grid']} value={view} change={setView}/></FilterControl>
      <MoreFiltersButton expanded={moreFilters} toggle={()=>setMoreFilters(v=>!v)} active={Number(status!=='All')+Number(category!=='All Categories')+Number(period!=='All')} controls="item-extra-filters"/>
    </div>
    <div className="filter-row record-filter-row record-extra-filters" id="item-extra-filters" hidden={!moreFilters}>
      <FilterControl label="Status"><Select label="Item status" options={['All','Awaiting Return','Possible Match','Unclaimed','Returned','Overdue']} value={status} change={setStatus}/></FilterControl>
      <FilterControl label="Category"><Select label="Category" value={category} change={setCategory} options={['All Categories',...categories]}/></FilterControl>
      <FilterControl label="Time period"><Select label="Item time period" options={['Today','Week','Month','All']} value={period} change={setPeriod}/></FilterControl>
    </div>
    <FilterChips filters={activeFilters}/>
    {view==='Table'?<ResponsiveRecords label="Item records" records={pageRows.map(i=>({id:i.id,title:i.name,badges:<><Badge value={i.type}/><Badge value={i.status}/></>,metadata:[{label:'Date',value:dateLabel(i.date)+' '+i.time},{label:'Location',value:i.location}],actions:<button className="outline" onClick={()=>open(i)} aria-label={`View details for ${i.name}`}>View details</button>}))} empty={emptyState}><div className="table-scroll"><table className="record-table-headers"><thead><tr>{['Item Name','Category','Location','Date / Time','Type','Status','Actions'].map(h=>{const pair=sortableColumns[h],active=pair?.includes(sort);return <th key={h} scope="col" aria-sort={pair?(active?((sort==='Newest First'||sort.endsWith('Z-A'))?'descending':'ascending'):'none'):undefined}>{pair?<button className="item-sort-button" onClick={()=>setSort(active&&sort===pair[0]?pair[1]:pair[0])}>{h}<span aria-hidden="true">{active?(sort==='Newest First'||sort.endsWith('Z-A')?' \u2193':' \u2191'):' \u2195'}</span></button>:h}</th>})}</tr></thead><tbody>{rows.length?pageRows.map(i=><tr key={i.id} data-record-id={i.id}><td>{i.name}</td><td>{i.category}</td><td>{i.location}</td><td>{dateLabel(i.date)} · {i.time}</td><td>{i.type}<small className="muted block">By {i.reporterType}</small></td><td><Badge value={i.status}/></td><td><button className="text-button" onClick={()=>open(i)}>View</button></td></tr>):<tr><td colSpan={7}>{emptyState}</td></tr>}</tbody></table></div></ResponsiveRecords>:<div className="item-grid lost-found-grid">{pageRows.map(i=><article className="item-card" key={i.id}><div className="item-photo">{(i.photo||staticImages['/public/design/item-placeholder.png'])&&<img src={i.photo||staticImages['/public/design/item-placeholder.png']} alt={i.name}/>}</div><div className="item-info"><div className="module-heading"><h3>{i.name}</h3><Badge value={i.type}/></div><p>{i.category}</p><dl className="details-grid"><div><dt>Recorded By</dt><dd>{i.reporterType}</dd></div><div><dt>Location</dt><dd>{i.location}</dd></div><div><dt>Date / Time</dt><dd>{dateLabel(i.date)} · {i.time}</dd></div><div><dt>Status</dt><dd><Badge value={i.status}/></dd></div></dl><button className="text-button" onClick={()=>open(i)}>VIEW</button></div></article>)}{!rows.length&&emptyState}</div>}<div className="item-pagination" aria-label="Item record pages"><span role="status">{rows.length?`Showing ${(page-1)*pageSize+1} to ${Math.min(page*pageSize,rows.length)} of ${rows.length} records`:'Showing 0 records'}</span><label>Records per page <select aria-label="Records per page" value={filters.pageSize} onChange={e=>setFilter('pageSize',e.target.value)}>{[10,25,50].map(size=><option key={size}>{size}</option>)}</select></label><div><button className="outline" disabled={page===1} onClick={()=>setFilter('page',String(page-1))}>Previous</button><span>Page {page} of {pageCount}</span><button className="outline" disabled={page===pageCount||!rows.length} onClick={()=>setFilter('page',String(page+1))}>Next</button></div></div></Panel>
  </>}

  {picker&&<Modal title={picker==='turnover'?'Choose a Found item for Turn-over':'Choose an existing item'} close={()=>{setPicker(undefined);restoreOrigin()}}>
    {dismiss=>pickerItems.length?<form onSubmit={event=>{
      event.preventDefault()
      const item=pickerItems.find(item=>item.id===new FormData(event.currentTarget).get('item'))
      if(item)chooseExisting(item)
    }}>
      {picker==='turnover'&&<p className="muted">Choose a verified item or an item with a recorded release. This form is preview-only.</p>}
      <Field label="Item reference"><select name="item" required defaultValue=""><option value="">Select an item</option>
        {pickerItems.map(item=><option key={item.id} value={item.id}>{item.id} · {item.name}</option>)}
      </select></Field>
      <Footer close={dismiss}><button type="submit" className="primary">Open form</button></Footer>
    </form>:<><p className="muted">{picker==='turnover'?'No Found items have verified ownership or a recorded release.':'No matching item records are available.'}</p><Footer close={dismiss}/></>}
  </Modal>}
  {selected&&stage&&<Modal key={stage} title={({view:'Item Details',matches:'Possible Matches',linked:'Linked Reports',verify:'Verify Ownership',verified:'Ownership Verified',release:'Record Physical Release',returned:'Item Returned'})[stage]} className={stage==='view'?'lost-item-dialog':undefined} close={close} subtitle={stage==='verify'?'The claimant must appear in person for verification.':stage==='release'?'Only proceed after handing the item to the verified claimant.':undefined}>{dismiss=><>
    {stage!=='matches'&&stage!=='view'&&<div className="detail-heading"><div><h3>{selected.name}</h3><Badge value={selected.type}/></div><Badge value={selected.status}/></div>}
    {stage==='view'&&<ItemDetails key={selected.id} item={selected} linked={linked} handover={found} close={dismiss} actionLabel={canRelease(found)?'Record Physical Release':selected.matchedId?'View Linked Reports':'Review Matches'} advance={advanceItem}
      documents={itemDocuments.filter(document=>document.itemId===selected.id)} verifyDirect={selected.type==='Found'&&canVerify(selected)?()=>beginConfirmation('verify'):undefined}
      onPrepare={()=>{rememberOrigin();prepareDocument(selected)}}
      onOpenDocument={document=>openSaved(document)}/>}
    {stage==='matches'&&<ItemMatchReview selected={selected} items={items} link={linkReports} close={dismiss}/>}
    {stage==='linked'&&<><div className="callout amber"><strong>Possible Match &mdash; Awaiting Review</strong><p>The found item and lost report are linked for Security Office review.</p></div><h3>Reports Linked for Review</h3><div className="form-grid">{[selected,linked].filter(Boolean).map(i=><div className="callout" key={i!.id}><strong>{i!.type.toUpperCase()} REPORT</strong><p>{i!.name}</p><p>{i!.location} · {dateLabel(i!.date)}</p></div>)}</div><p>Compare unique details and confirm identity and ownership in person. Do not release yet.</p><Footer close={dismiss}>{canVerify(found)&&<button className="primary" onClick={()=>beginConfirmation('verify')}>Verify Ownership</button>}</Footer></>}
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
      <Footer close={dismiss}>{canRelease(selected)&&<button className="primary" onClick={()=>beginConfirmation('release')}>Record Physical Release</button>}</Footer>
    </>}
    {stage==='release'&&<form onSubmit={releaseItem}>
      <div className="callout amber">Verification Complete &mdash; Release Still Pending</div>
      <h3>Handover Details</h3>
      <div className="form-grid">
        <Field label="Recipient Name *"><input name="recipient" defaultValue={selected.claimant} required pattern=".*\S.*"/></Field>
        <Field label="Release Location *"><input name="location" required placeholder="e.g., UNC Security Office"/></Field>
        <Field label="Released By"><input disabled value={currentUser?.name??''}/></Field>
        <Field label="Release Date / Time"><input disabled value="Recorded on confirmation (Asia/Manila)"/></Field>
      </div>
      <div className="checks"><label><input name="handoverConfirmed" type="checkbox" required/>I confirm the item was physically handed to the verified claimant.</label></div>
      {found&&reciprocalLostReport(items,found)?.status==='Returned'?null:found&&reciprocalLostReport(items,found)&&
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
    <SampleDocumentEditor key={documentEditor.id} template={documentEditor.template} initialValues={documentEditor.fields}
      lockedFields={documentEditor.mode==='turnover'&&stage==='release'?
        ['referenceNumber','itemReference','itemName','itemDescription','recipientName','recipientVerification','releasingPersonnel','turnoverAt']:
        Object.keys(documentEditor.fields).filter(name=>documentEditor.mode!=='turnover'||name==='itemReference'||name==='itemName'||name==='itemDescription')}
      legacy={documentEditor.mode==='saved'&&!documentEditor.revision} readOnly={documentEditor.mode==='saved'} autoPrint={documentEditor.autoPrint} previewOnly={documentEditor.mode==='turnover'&&stage!=='release'}
      pendingRelease={documentEditor.mode==='turnover'&&stage==='release'} close={closeDocument}
      onSave={documentEditor.mode==='attached'?saveDocument:
        documentEditor.mode==='turnover'&&stage==='release'?fields=>{setReleaseFields(fields);return true}:undefined}/>
  </Suspense>}</>
}
