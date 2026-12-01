import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, FileText, History, ImageOff, Search, ZoomIn } from 'lucide-react'
import type { Item } from '../../data/data'
import type { ItemDocument } from './item-documents'
import { itemDocumentTemplate, itemDocumentTitles } from './item-documents'
import { dateLabel } from '../../data/data'
import { campusDateTime } from '../visitors/visitor-data'
import { Badge } from '../../shared/ui/ui'

function ActionTime({at}:{at:string}){
  const instant=new Date(at)
  if(!Number.isFinite(instant.getTime()))return null
  const {date,seconds}=campusDateTime(instant)
  return <time dateTime={at}>{dateLabel(date)} · {seconds} (Asia/Manila)</time>
}

export function OwnershipFacts({item}:{item:Item}){
  const {claimant,verification}=item
  return <dl className="lost-item-facts">
    {claimant&&<div><dt>Verified claimant</dt><dd>{claimant}</dd></div>}
    {verification?.idType&&<div><dt>ID type checked</dt><dd>{verification.idType}</dd></div>}
    {verification?.actorName&&<div><dt>Verified by</dt><dd>{verification.actorName}</dd></div>}
    {verification?.at&&<div><dt>Verified on</dt><dd><ActionTime at={verification.at}/></dd></div>}
  </dl>
}

export function ReleaseFacts({item}:{item:Item}){
  const {recipient,releaseLocation,release}=item
  return <dl className="lost-item-facts">
    {recipient&&<div><dt>Received by</dt><dd>{recipient}</dd></div>}
    {releaseLocation&&<div><dt>Release location</dt><dd>{releaseLocation}</dd></div>}
    {release?.actorName&&<div><dt>Handover confirmed by</dt><dd>{release.actorName}</dd></div>}
    {release?.at&&<div><dt>Released on</dt><dd><ActionTime at={release.at}/></dd></div>}
  </dl>
}

export default function ItemDetails({item,linked,handover=item,close,actionLabel,advance,documents,onPrepare,onOpenDocument,onTurnover,verifyDirect,matchCount,onMatch,onRecover,onEdit,showRelease}:{
  item:Item; linked?:Item; handover?:Item; close:()=>void; actionLabel?:string; matchCount:number; onMatch:()=>void; onRecover?:()=>void; advance:()=>void
  documents:readonly ItemDocument[]; onPrepare:()=>void; onOpenDocument:(document:ItemDocument)=>void; onTurnover?:()=>void; verifyDirect?:()=>void; onEdit?:()=>void; showRelease:boolean
}){
  const [expanded,setExpanded]=useState(false),[failedPhoto,setFailedPhoto]=useState('')
  const body=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),photoHeading=useRef<HTMLHeadingElement>(null),itemHeading=useRef<HTMLHeadingElement>(null)
  const savedScroll=useRef(0),wasExpanded=useRef(false)
  const hasPhoto=!!item.photo&&failedPhoto!==item.photo
  const {verification,release}=handover
  const hasOwnershipFacts=!!(handover.claimant||verification)
  const hasReleaseFacts=!!(handover.recipient||handover.releaseLocation||release)
  const returned=item.status==='Returned'||handover.status==='Returned'
  const closed=item.status==='Returned'||item.status==='Recovered'
  const template=itemDocumentTemplate(item)
  const history=(item.history??[]).flatMap(entry=>{
    if(entry==='Ownership verified by sample Security Head.')return verification?[]:['Ownership verified. Actor and time not recorded.']
    if(entry==='Physical handover confirmed by sample Security Head.')return !showRelease||release?[]:['Physical handover confirmed. Actor and time not recorded.']
    return [entry]
  })
  useEffect(()=>{
    if(expanded){if(body.current)body.current.scrollTop=0;photoHeading.current?.focus({preventScroll:true})}
    else if(wasExpanded.current){if(body.current)body.current.scrollTop=trigger.current?savedScroll.current:0;(trigger.current||itemHeading.current)?.focus({preventScroll:true})}
    wasExpanded.current=expanded
  },[expanded])
  const image=hasPhoto?<img src={item.photo} alt={item.name} onError={()=>setFailedPhoto(item.photo||'')}/>:<span className="lost-item-photo-empty"><ImageOff size={22} aria-hidden="true"/>{item.photo?'Photo unavailable':'No photo provided'}</span>
  return <div className="lost-item-content">
    <div className="lost-item-body" ref={body}>
      {expanded?<>
        <h3 className="lost-item-photo-title" ref={photoHeading} tabIndex={-1}>Item photo &mdash; {item.name}</h3>
        <p className="muted">Record #{item.id}</p>
        <div className="lost-item-photo-full">{image}</div>
      </>:<>
        <div className="lost-item-heading"><div><h3 ref={itemHeading} tabIndex={-1}>{item.name}</h3><p>Record #{item.id} &middot; {item.type} report</p></div><Badge value={item.status}/></div>
        <div className="lost-item-overview">
          <div>
            {hasPhoto?<button type="button" className="lost-item-photo-trigger" ref={trigger} onClick={()=>{savedScroll.current=body.current?.scrollTop||0;setExpanded(true)}} aria-label={`View full photo of ${item.name}`}><span className="lost-item-photo-frame">{image}</span><span className="lost-item-photo-caption"><ZoomIn size={16} aria-hidden="true"/>View full photo</span></button>:<div className="lost-item-photo-frame">{image}</div>}
          </div>
          <dl className="lost-item-facts">
            <div><dt>Category</dt><dd>{item.category}</dd></div>
            <div><dt>{item.type==='Lost'?'Last Known Location':'Found At'}</dt><dd>{item.location}</dd></div>
            {[item.brand,item.model,item.color].some(Boolean)&&<div><dt>Brand, model, color</dt><dd>{[item.brand,item.model,item.color].filter(Boolean).join(', ')}</dd></div>}
            {item.eventAt&&<div><dt>{item.type==='Lost'?'Lost On':'Found On'}</dt><dd>{item.eventAt.replace('T',' ')}</dd></div>}
            <div><dt>Reported On</dt><dd>{dateLabel(item.date)} &middot; {item.time}</dd></div>
            <div><dt>Reported By</dt><dd>{item.reporter} &middot; {item.reporterType}</dd></div>
            {item.recordedBy&&<div><dt>Recorded By</dt><dd>{item.recordedBy.actorName}</dd></div>}
          </dl>
        </div>
        <section className="lost-item-section"><h3>Description</h3><p className="lost-item-description">{item.description||'No description provided.'}</p></section>
        {(!closed&&!returned||item.matchedId)&&<section className="lost-item-section"><h3>Matching</h3>
          <div className="lost-item-match-summary" data-active={!!linked||matchCount>0}>
            <Search size={18} aria-hidden="true"/>
            <div>
              {linked?<><Badge value="Confirmed Match"/><p>{linked.name} &middot; {linked.id} &middot; 1 linked report</p></>:
                matchCount?<><strong>{matchCount} possible {matchCount===1?'match':'matches'} found</strong><p>Compare this report with suggested {item.type==='Lost'?'found':'lost'} items.</p></>:
                <strong>{item.matchedId?'Linked report '+item.matchedId+' is unavailable.':'No linked report yet.'}</strong>}
            </div>
            {(linked||matchCount>0)&&<button type="button" className="outline lost-item-match-action" onClick={onMatch}>
              {linked?'View Linked Record':'Review Matches'} <ArrowRight size={14} aria-hidden="true"/>
            </button>}
          </div>
        </section>}
        {hasOwnershipFacts&&<section className="lost-item-section"><h3>Ownership verification</h3><OwnershipFacts item={handover}/></section>}
        {showRelease&&(hasReleaseFacts||returned)&&<section className="lost-item-section"><h3>Physical handover</h3>{hasReleaseFacts?<ReleaseFacts item={handover}/>:<p className="muted">Handover details not recorded.</p>}</section>}
        {item.type==='Lost'&&item.status==='Unresolved'&&handover.status==='Returned'&&<p className="muted">Recovery for this Lost report is still open for follow-up.</p>}
        {template&&<section className="lost-item-section lf-associated-documents">
          <h3>Associated Documents</h3>
          <ul>
            <li><FileText size={18} aria-hidden="true"/><div><strong>{itemDocumentTitles[template]}</strong>
              <p className="muted">UNC-FM-SO-02 &middot; {documents.some(document=>document.template===template)?'Saved forms below':'No saved form'}</p></div>
              <button type="button" className="outline" aria-label={'Prepare '+itemDocumentTitles[template]} onClick={onPrepare}>Prepare Form</button>
            </li>
            {onTurnover&&!documents.some(document=>document.template==='turnover')&&
              <li><FileText size={18} aria-hidden="true"/><div><strong>Turn-over Form</strong><p className="muted">Ownership verified</p></div>
                <button type="button" className="outline" onClick={onTurnover}>Preview Turn-over Form</button></li>}
            {documents.map((document,index)=><li key={document.id}><FileText size={18} aria-hidden="true"/>
            <div><strong>{itemDocumentTitles[document.template]}</strong>
              <p className="muted"><ActionTime at={document.createdAt}/> · {document.preparedBy.name}</p>
            </div>
            <button type="button" className="outline" aria-label={`Open ${itemDocumentTitles[document.template]} ${index+1}`}
              onClick={()=>onOpenDocument(document)}>Open form</button>
          </li>)}</ul>
        </section>}
        <details className="lost-item-history"><summary><History size={16} aria-hidden="true"/>Activity history<ChevronDown size={16} aria-hidden="true"/></summary>
          {history.map((entry,index)=><p key={index}>{entry}</p>)}
          {item.recovery&&<p><strong>Recovery confirmed</strong> &middot; {item.recovery.actorName} &middot; <ActionTime at={item.recovery.at}/></p>}
          {verification&&<p><strong>Ownership verified</strong> · {verification.actorName} · <ActionTime at={verification.at}/></p>}
          {release&&<p><strong>Physical handover confirmed</strong> · {release.actorName} · <ActionTime at={release.at}/></p>}
          {!history.length&&!verification&&!release&&!item.recovery&&<p>Sample record. No verified activity log has been provided.</p>}
        </details>
      </>}
    </div>
    <footer><button type="button" className="outline" onClick={close}>Close</button>{expanded?<button type="button" className="outline lost-item-photo-back" onClick={()=>setExpanded(false)}><ArrowLeft size={16} aria-hidden="true"/>Back to item details</button>:!closed&&<>
      {onEdit&&<button type="button" className="outline" onClick={onEdit}>Edit Report</button>}
      {actionLabel&&<button type="button" className={verifyDirect?'outline':'primary'} onClick={advance}>{actionLabel}</button>}
      {onRecover&&<button type="button" className="primary" onClick={onRecover}>Confirm Recovery</button>}
      {verifyDirect&&<button type="button" className="primary" onClick={verifyDirect}>Verify Ownership</button>}
    </>}</footer>
  </div>
}
