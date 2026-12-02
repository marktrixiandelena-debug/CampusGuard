import { Camera, Package, Search } from 'lucide-react'
import { PhotoAttachment } from '../../shared/ui/PhotoAttachment'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { RecordPagination, SortHeading } from '../../shared/ui/RecordTableTools'
import { compareLogbookRecords, useRecordPage } from '../../shared/hooks/useRecordPage'
import { usePhotoAttachment } from '../../shared/hooks/usePhotoAttachment'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { FormEvent } from 'react'
import { useDemo } from '../../app/store'
import { dateLabel, periodMatches } from '../../data/data'
import type { Item } from '../../data/data'
import { ItemMatchReview } from './ItemMatchReview'
import ItemDetails, { OwnershipFacts, ReleaseFacts } from './ItemDetails'
import { DocumentPreview } from './DocumentPreview'
import { UNCItemForm } from './LostFoundDocumentTemplates'
import type { SampleTemplate } from './SampleDocumentEditor'
import { hasPermission } from '../auth/auth-data'
import { canEditItem, canVerify, canRelease, canRecover, itemMatchState, itemStatuses, linkedReport, suggestMatches } from './item-matching'
import { itemDocumentPrefill, itemDocumentTemplate, reciprocalLostReport, turnoverItemFields } from './item-documents'
import type { ItemDocument, ItemDocumentTemplate } from './item-documents'
import { itemCategories as categories, itemReporterTypes, validItemOccurrence } from './item-intake'
import { campusDateTime } from '../visitors/visitor-data'
import './lost-found-grid.css'
import { FilterChips, QuickFilters } from '../../shared/ui/RecordFilters'
import { Badge, Field, Footer, Heading, Modal, SearchBox, Select } from '../../shared/ui/ui'
import { DashboardContext } from '../dashboard/DashboardContext'
import { useDashboardEntry, useLogbookFilters } from '../../shared/hooks/useLogbookFilters'
import { itemFilterDefaults, itemPresets, matchesItemStatus } from '../dashboard/dashboard-data'

const identificationTypes=['National ID','Student ID',"Driver's License"]
const SampleDocumentEditor=lazy(()=>import('./SampleDocumentEditor').then(module=>({default:module.SampleDocumentEditor})))
const LostFoundDocuments=lazy(()=>import('./LostFoundDocuments').then(module=>({default:module.LostFoundDocuments})))

const itemSorts=['Newest First','Oldest First','Item Name A-Z','Item Name Z-A','Location A-Z','Location Z-A']
const logbookDefaults={...itemFilterDefaults,page:'1',pageSize:'10'}
type DocumentSession={id:string;itemId:string;template:SampleTemplate;fields:Readonly<Record<string,string>>;mode:'attached'|'saved'|'turnover';revision?:1;createdAt?:string}
type Stage='record'|'edit'|'view'|'matches'|'linked'|'verify'|'verified'|'release'|'returned'|'recover'
export default function LostFound(){
  const {items,changeItem,itemDocuments,saveItemDocument,createItemRecord,editItemRecord,confirmItemRelease,currentUser,isCurrentSession}=useDemo()
  const mayRelease=hasPermission(currentUser,'lostFound.release')
  const mayPreviewTurnover=hasPermission(currentUser,'lostFound.turnover.preview')
  const [params,setParams]=useSearchParams()
  const documentsTab=params.get('tab')==='documents'
  const recordsParams=new URLSearchParams(params);recordsParams.delete('tab')
  const documentsParams=new URLSearchParams(params);documentsParams.set('tab','documents')
  const {filters,setFilter}=useLogbookFilters<typeof logbookDefaults>(logbookDefaults,itemPresets,{type:['All','Lost','Found'],status:['All',...itemStatuses],match:['All','Possible Match','Confirmed Match'],period:['Today','Week','Month','All'],category:['All Categories',...categories],sort:itemSorts,pageSize:['10','25','50']},{resetPageOnChange:['search','type','status','match','period','category','sort','pageSize']})
  const {search,type,status,match,period,category,sort}=filters
  const setSearch=(value:string)=>setFilter('search',value),setType=(value:string)=>setFilter('type',value),setStatus=(value:string)=>setFilter('status',value),setPeriod=(value:string)=>setFilter('period',value),setCategory=(value:string)=>setFilter('category',value),setSort=(value:string)=>setFilter('sort',value)
  const clearFilters=()=>{const next=new URLSearchParams(params);for(const key of ['search','type','status','match','period','category','view','page'])next.delete(key);setParams(next,{replace:true})}
  const [stage,setStage]=useState<Stage|null>(null),[selectedId,setSelectedId]=useState(''),[recordType,setRecordType]=useState('Lost'),[error,setError]=useState('')
  const editing=stage==='edit'
  const recordWorkspace=useRef<HTMLElement>(null)
  useEffect(()=>{if(stage==='record'||stage==='edit')recordWorkspace.current?.focus()},[stage])
  const {photo,loading:photoLoading,error:photoError,selectPhoto,resetPhoto:removePhoto}=usePhotoAttachment(isCurrentSession)
  const [photoOpen,setPhotoOpen]=useState(false)
  const [recordFields,setRecordFields]=useState<Record<string,string>>({})
  const [previewDraft,setPreviewDraft]=useState<Record<string,string>>({})
  const [previewExpanded,setPreviewExpanded]=useState(false)
  const [fieldErrors,setFieldErrors]=useState<Record<string,string>>({})
  const [recordDirty,setRecordDirty]=useState(false)
  const [discardRecord,setDiscardRecord]=useState(false)
  const [preparedId,setPreparedId]=useState('')
  const recordSaved=useRef(false)
  const [releaseFields,setReleaseFields]=useState<Record<string,string>>({})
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
  function openQuick(type='Lost'){
    setRecordType(type)
    setPreviewDraft({})
    setPreviewExpanded(false)
    setPhotoOpen(false)
    setRecordFields({})
    setFieldErrors({})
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
    setDocumentEditor(undefined)
    setPreparedId('')
    removePhoto()
  })
  const selected=items.find(i=>i.id===selectedId)
  const linked=selected?linkedReport(items,selected):undefined
  const rows=items.filter(item=>
    (type==='All'||item.type===type)&&matchesItemStatus(item,status)&&
    (match==='All'||itemMatchState(items,item)===match)&&(category==='All Categories'||item.category===category)&&
    periodMatches(item.date,period)&&
    `${item.id} ${item.name} ${item.category} ${item.location} ${item.description}`.toLowerCase().includes(search.trim().toLowerCase())
  ).sort((a,b)=>compareLogbookRecords(a,b,sort,item=>sort.startsWith('Item Name')?item.name:sort.startsWith('Location')?item.location:item.date+'T'+item.time))
  const pagination=useRecordPage(rows,filters.page,filters.pageSize,setFilter)
  const emptyState=<div className="empty item-empty">
    <strong>{items.length?'No items match your search or filters.':'No lost or found items recorded yet.'}</strong>
    {items.length?<button className="outline" onClick={clearFilters}>Clear filters</button>:<p>Select Record Item to add the first report.</p>}
  </div>

  const close=()=>{removePhoto();setStage(null);setError('');setDocumentEditor(undefined);restoreOrigin(stage==='record')}
  const open=(item:Item)=>{setSelectedId(item.id);setStage('view')}
  function openEdit(item:Item){
    if(!hasPermission(currentUser,'lostFound.edit')||!canEditItem(items,item))return
    setPhotoOpen(false)
    const {name,category,location,reporter,reporterType,contact,description,brand='',model='',color='',eventAt='',academicDetails=''}=item
    setRecordFields({name,category,location,reporter,reporterType,contact,description,brand,model,color,eventAt,academicDetails})
    setFieldErrors({})
    setRecordDirty(false)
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
  function openSaved({id,itemId,template,fields,revision,createdAt}:ItemDocument){
    if(template==='turnover'&&!mayRelease)return
    rememberOrigin()
    setDocumentEditor({id,itemId,template,fields,revision,createdAt,mode:'saved'})
  }
  function turnOverEligible(item:Item){
    return mayPreviewTurnover&&item.type==='Found'&&((mayRelease&&item.status==='Returned'&&!!item.release)||canRelease(item))
  }
  function previewTurnover(item:Item){
    if(!turnOverEligible(item))return
    rememberOrigin()
    const saved=itemDocuments.find(document=>document.itemId===item.id&&document.template==='turnover')
    if(saved){openSaved(saved);return}
    const release=item.release
    const at=release?campusDateTime(new Date(release.at)):undefined
    setDocumentEditor({id:crypto.randomUUID(),itemId:item.id,template:'turnover',mode:'turnover',fields:{
      ...turnoverItemFields(item),recipientName:(release?item.recipient:item.claimant)??'',recipientVerification:item.verification?.idType??'',
      turnoverAt:at?at.date+'T'+at.time:'',releasingPersonnel:release?.actorName??'',
    }})
  }
  function recordChanged(event:FormEvent<HTMLFormElement>){
    setRecordDirty(true)
    if(!editing)setPreviewDraft(Object.fromEntries(new FormData(event.currentTarget)) as Record<string,string>)
    const name=(event.target as HTMLInputElement).name
    if(fieldErrors[name])setFieldErrors({...fieldErrors,[name]:''})
  }
  const recordTemplate:ItemDocumentTemplate=recordType==='Found'?'found':'lost'
  function saveRecord(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(photoLoading||(!editing&&recordSaved.current))return
    const form=event.currentTarget
    const prepare=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='prepare'
    const draft=Object.fromEntries(new FormData(form)) as Record<string,string>
    const {name,category,location,description,reporter,reporterType,contact,brand,model,color,eventAt,academicDetails}=draft
    const report=editing&&selected?selected:campusDateTime()
    const occurrence=form.elements.namedItem('eventAt') as HTMLInputElement
    const errors={
      name:name.trim()?'':'Enter the item name.',
      category:categories.includes(category)?'':'Select a category.',
      location:location.trim()?'':'Enter the location.',
      eventAt:!occurrence.validity.badInput&&validItemOccurrence(eventAt,report.date+'T'+report.time)?'':'Enter a valid occurrence date and time on or before the report, or leave it blank.',
      description:description.trim()?'':'Enter the distinguishing features.',
      reporter:reporter.trim()?'':'Enter the reporter’s full name.',
      reporterType:itemReporterTypes.includes(reporterType)?'':'Select a reporter type.',
    }
    setFieldErrors(errors)
    setError('')
    const invalid=Object.keys(errors).find(key=>errors[key as keyof typeof errors])
    if(invalid){
      requestAnimationFrame(()=>form.querySelector<HTMLElement>('[name="'+invalid+'"]')?.focus())
      return
    }

    const details={name,category,location,description,reporter,reporterType,contact,brand,model,color,eventAt,academicDetails,photo}
    if(editing){
      if(selected&&editItemRecord(selected.id,details))finishEdit()
      else setError('This report could not be updated. Check whether it is still eligible for editing.')
      return
    }
    const id=quickId.current
    const document=prepare?{id:crypto.randomUUID(),itemId:id,template:recordTemplate,revision:1 as const,fields:{}}:undefined
    recordSaved.current=true
    if(createItemRecord(id,{...details,type:recordType==='Found'?'Found':'Lost'},document)){
      close()
      if(documentsTab)setParams(recordsParams)
      if(document)setPreparedId(document.id)
    }else{
      recordSaved.current=false
      setError('This item could not be recorded. Check your permissions and try again.')
    }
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
    setStage(linkedReport(items,item)?'linked':'matches')
  }
  const pageRows=pagination.rows.map(item=>({item,matchCount:suggestMatches(items,item).length}))
  const statusCell=(item:Item,count:number)=><>
    <span className="lf-item-status" data-status={item.status}>{item.status}</span>
    {count>0&&<small className="lf-possible-match">{count} possible {count===1?'match':'matches'}</small>}
  </>
  const reportTime=(item:Item)=><time dateTime={item.date+'T'+item.time}>{dateLabel(item.date)} &middot; {item.time}</time>
  const viewItem=(item:Item)=><button type="button" className="outline lf-view-item" onClick={()=>open(item)} aria-label={`View details for ${item.name}`}>View</button>
  function linkReports(candidate:Item){
    if(selected&&changeItem({kind:'match',id:selected.id,candidateId:candidate.id}))setStage('linked')
  }
  const fieldError=(name:string)=>fieldErrors[name]&&<small className="error-text" id={'lf-error-'+name}>{fieldErrors[name]}</small>
  const validation=(name:string)=>({'aria-invalid':!!fieldErrors[name],'aria-describedby':fieldErrors[name]?'lf-error-'+name:undefined})
  const input=(name:string,label:string,type='text',required=false)=><Field label={label}>
    <input name={name} type={type} defaultValue={recordFields[name]??''} required={required} {...validation(name)}/>
    {fieldError(name)}
  </Field>
  const choice=(name:string,label:string,placeholder:string,options:string[])=><Field label={label}>
    <select name={name} required defaultValue={recordFields[name]??''} {...validation(name)}>
      <option value="">{placeholder}</option>{options.map(value=><option key={value}>{value}</option>)}
    </select>
    {fieldError(name)}
  </Field>

  const {name='',description='',location='',reporter='',contact='',brand,model,color,eventAt,academicDetails}=previewDraft

  if(stage==='record'||editing)return <section className="lf-record-workspace" ref={recordWorkspace} tabIndex={-1} aria-label={editing?'Edit Report':'Record Item'}>
    <div className="lf-record-layout" data-preview={!editing} data-expanded={previewExpanded}
      onKeyDown={event=>{if(!editing&&previewExpanded&&event.key==='Escape')setPreviewExpanded(false)}}>
      <form id="lf-record-form" noValidate onSubmit={saveRecord} onChange={recordChanged}>
        <Heading title={editing?'Edit Report':'Record Item'} subtitle={editing?`${recordType} report \u00b7 ${selectedId}`:'Lost & Found / Item Records'}/>
        {!editing&&<fieldset className="lf-record-type">
          <legend>Record type</legend>
          {([{type:'Lost',Icon:Search},{type:'Found',Icon:Package}] as const).map(({type,Icon})=><label key={type}>
            <input type="radio" name="recordType" value={type} checked={recordType===type} onChange={()=>{setRecordType(type);setRecordDirty(true)}}/>
            <span><Icon size={18} aria-hidden="true"/>{type} Item</span>
          </label>)}
        </fieldset>}
        <h3>Item Information</h3>
        <div className="form-grid">
          {input('name','Item Name *','text',true)}
          {choice('category','Category *','Select category',categories)}
        </div>
        <div className="form-grid lf-intake-characteristics">
          {input('brand','Brand (optional)')}{input('model','Model (optional)')}{input('color','Color (optional)')}
        </div>
        <div className="form-grid">
          {input('location',recordType==='Found'?'Found at *':'Last seen at *','text',true)}
          {input('eventAt',recordType==='Found'?'Date and time found (if known)':'Date and time last seen (if known)','datetime-local')}
        </div>
        <Field label="Distinguishing Features *">
          <textarea name="description" required defaultValue={recordFields.description??''} {...validation('description')}/>
          {fieldError('description')}
        </Field>
        <details className="lf-record-photo" open={photoOpen} onToggle={event=>setPhotoOpen(event.currentTarget.open)}>
          <summary><Camera size={18} aria-hidden="true"/>{photo?'Photo attached':'Attach photo (optional)'}</summary>
          {photoOpen&&<PhotoAttachment label="Item Photo" loading={photoLoading} error={photoError} isCurrentSession={isCurrentSession}
            onSelect={file=>{if(editing)setRecordDirty(true);selectPhoto(file)}} photo={photo} onRemove={()=>{if(editing)setRecordDirty(true);removePhoto()}}/>}
        </details>
        <h3>Reporter Information</h3>
        <div className="form-grid">
          {input('reporter','Full Name *','text',true)}
          {choice('reporterType','Reporter Type *','Select reporter type',itemReporterTypes)}
          {input('academicDetails','Year / Section / Strand / Course (if applicable)')}
          {input('contact','Contact Number (optional)','tel')}
        </div>
        <p className="muted lf-report-metadata">{editing&&selected?
          <>Reported {dateLabel(selected.date)} at {selected.time}{selected.recordedBy&&' by '+selected.recordedBy.actorName}.</>:
          'Reporting date, time, and recording personnel are recorded automatically.'}</p>
        {error&&<p role="alert" className="error-text">{error}</p>}
        <footer className="lf-record-actions">
          <button type="button" className="outline" onClick={()=>recordDirty||(!editing&&photo)||photoLoading?setDiscardRecord(true):editing?finishEdit():close()}>Cancel</button>
          {!editing&&<button type="submit" value="prepare" className="outline" disabled={photoLoading}>Save &amp; Prepare Form</button>}
          <button type="submit" className="primary" disabled={photoLoading}>{editing?'Save Changes':'Save Record'}</button>
        </footer>
      </form>
      {!editing&&<div className="lf-intake-preview">
        <DocumentPreview expanded={previewExpanded} onExpand={()=>{
          if(!previewExpanded)setPhotoOpen(false)
          setPreviewExpanded(!previewExpanded)
        }}>
          <UNCItemForm template={recordTemplate} fields={itemDocumentPrefill({
            type:recordType,name,description,location,reporter,contact,brand,model,color,eventAt,academicDetails,
          })}/>
        </DocumentPreview>
      </div>}
    </div>
    {discardRecord&&<Modal title="Discard this record?" close={()=>setDiscardRecord(false)}>
      {dismiss=><><p>Unsaved changes will be discarded.</p>
      <Footer close={dismiss}><button type="button" className="primary" onClick={()=>{setDiscardRecord(false);if(editing)finishEdit();else close()}}>Discard changes</button></Footer></>}
    </Modal>}
  </section>
  return <><DashboardContext {...entry}/><Heading title="Lost & Found" subtitle="Track lost and found items, matches, and custody records." action={!documentsTab&&
    <button type="button" className="primary" onClick={()=>{rememberOrigin();openQuick()}}>+ Record Item</button>}/>
  <nav className="tabs panel lf-workspace-tabs" aria-label="Lost and Found workspace">
    <Link className={!documentsTab?'primary':undefined} aria-current={!documentsTab?'page':undefined} to={{search:recordsParams.toString()}}>Item Records</Link>
    <Link className={documentsTab?'primary':undefined} aria-current={documentsTab?'page':undefined} to={{search:documentsParams.toString()}}>Documents</Link>
  </nav>
  {documentsTab?<Suspense fallback={<p role="status">Loading documents…</p>}><LostFoundDocuments items={items} documents={itemDocuments} showFinalRelease={mayRelease} onViewItem={open} onOpen={openSaved}/></Suspense>:<section className="panel content-panel record-filters lf-item-records" aria-label="Item Records">
    <div className="lf-record-summary">
      <QuickFilters label="Record type" options={['All','Lost','Found']} value={type} change={setType}/>
      <small className="muted" role="status">{rows.length} {rows.length===1?'record':'records'}</small>
    </div>
    <div className="record-toolbar">
      <div className="record-toolbar-search"><SearchBox value={search} change={setSearch} placeholder="Search lost and found items..."/></div>
      <Select label="Category" value={category} change={setCategory} options={['All Categories',...categories]}/>
      <select aria-label="Item status" value={status} onChange={event=>setStatus(event.target.value)}>
        <option value="All">All Statuses</option>{itemStatuses.map(option=><option key={option}>{option}</option>)}
      </select>
      <select aria-label="Item time period" value={period} onChange={event=>setPeriod(event.target.value)}>
        <option value="All">All Dates</option>{['Today','Week','Month'].map(option=><option key={option}>{option}</option>)}
      </select>
    </div>
    {match!=='All'&&<FilterChips filters={[{key:'match',label:match,remove:()=>setFilter('match','All')}]}/>}
    <ResponsiveRecords label="Item records" records={pageRows.map(({item,matchCount})=>({
      id:item.id,title:item.name,badges:<Badge value={item.type}/>,
      metadata:[{label:'Location',value:item.location},{label:'Date / Time',value:reportTime(item)},{label:'Status',value:statusCell(item,matchCount)}],
      actions:viewItem(item),
    }))} empty={emptyState}>
      <div className="table-scroll" role="region" aria-label="Item records table" tabIndex={0}>
        <table className="record-table-compact record-table-headers lf-logbook-table" aria-label="Item Records">
          <thead><tr>
            <SortHeading label="Item Name" pair={['Item Name A-Z','Item Name Z-A']} value={sort} change={setSort}/>
            <SortHeading label="Location" pair={['Location A-Z','Location Z-A']} value={sort} change={setSort}/>
            <SortHeading label="Date / Time" pair={['Newest First','Oldest First']} value={sort} change={setSort}/>
            <th scope="col">Type</th><th scope="col">Status</th><th scope="col">Actions</th>
          </tr></thead>
          <tbody>{pageRows.length?pageRows.map(({item,matchCount})=><tr key={item.id} data-record-id={item.id}>
            <td>{item.name}</td><td>{item.location}</td><td>{reportTime(item)}</td>
            <td>{item.type}</td><td>{statusCell(item,matchCount)}</td><td>{viewItem(item)}</td>
          </tr>):<tr><td colSpan={6}>{emptyState}</td></tr>}</tbody>
        </table>
      </div>
    </ResponsiveRecords>
    {pagination.pages>1&&<RecordPagination {...pagination} total={rows.length} change={setFilter}/>}
  </section>}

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
      onOpenDocument={openSaved} onTurnover={turnOverEligible(selected)?()=>previewTurnover(selected):undefined}/>}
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
      <Footer close={dismiss}>{turnOverEligible(selected)&&<button type="button" className="outline" onClick={()=>previewTurnover(selected)}>Preview Turn-over Form</button>}
        {mayRelease&&canRelease(selected)&&<button className="primary" onClick={()=>beginConfirmation('release')}>Record Physical Release</button>}</Footer>
    </>}
    {mayRelease&&stage==='release'&&<form onSubmit={releaseItem}>
      <div className="callout amber">Verification Complete &mdash; Release Still Pending</div>
      <h3>Handover Details</h3>
      <div className="form-grid">
        <Field label="Recipient Name *"><input name="recipient" defaultValue={selected.claimant} required pattern=".*\S.*"/></Field>
        <Field label="Release Location *"><input name="location" required placeholder="e.g., UNC Security Office"/></Field>
        <div className="field"><span>Released By</span><p>{currentUser?.name}</p></div>
        <div className="field"><span>Release Date / Time</span><p>Recorded on confirmation (Asia/Manila)</p></div>
      </div>
      <div className="checks"><label><input name="handoverConfirmed" type="checkbox" required/>I confirm the item was physically handed to the verified claimant.</label></div>
      {found&&reciprocalLostReport(items,found)?.status==='Unresolved'&&
        <label className="checks"><span><input name="recoverLinked" type="checkbox"/> I confirm recovery for the linked Lost report.</span></label>}
      <button type="button" className="outline" onClick={event=>{
        const fields=new FormData(event.currentTarget.form!)
        rememberOrigin()
        setDocumentEditor({id:crypto.randomUUID(),itemId:selected.id,template:'turnover',mode:'turnover',fields:{
          ...turnoverItemFields(selected),...releaseFields,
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
    <SampleDocumentEditor key={documentEditor.id} template={documentEditor.template} initialValues={documentEditor.fields} createdAt={documentEditor.createdAt} isCurrentSession={isCurrentSession}
      lockedFields={documentEditor.mode==='turnover'&&stage==='release'?
        ['referenceNumber','itemReference','itemName','itemDescription','recipientName','recipientVerification','releasingPersonnel','turnoverAt']:
        Object.keys(documentEditor.fields).filter(name=>documentEditor.mode!=='turnover'||name==='itemReference'||name==='itemName'||name==='itemDescription')}
      legacy={documentEditor.mode==='saved'&&!documentEditor.revision} readOnly={documentEditor.mode==='saved'||documentEditor.mode==='turnover'&&stage!=='release'} previewOnly={documentEditor.mode==='turnover'&&stage!=='release'}
      pendingRelease={documentEditor.mode==='turnover'&&stage==='release'} close={closeDocument}
      onSave={documentEditor.mode==='attached'?saveDocument:
        documentEditor.mode==='turnover'&&stage==='release'?fields=>{setReleaseFields(fields);return true}:undefined}/>
  </Suspense>}</>
}
