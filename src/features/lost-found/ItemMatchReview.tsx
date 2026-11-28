import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CalendarDays, Info, MapPin, Package, ChevronLeft, ChevronRight, ImageOff, ZoomIn } from 'lucide-react'
import type { Item } from '../../data/data'
import { dateLabel } from '../../data/data'
import { Badge, Footer } from '../../shared/ui/ui'
import './item-matches.css'

import { suggestMatches } from './item-matching'

const fields=[
  ['Category',(item:Item)=>item.category],
  ['Brand',(item:Item)=>item.brand],
  ['Model',(item:Item)=>item.model],
  ['Color',(item:Item)=>item.color],
  ['Location',(item:Item)=>item.location],
  ['Occurrence',(item:Item)=>item.eventAt?.replace('T',' ')],
  ['Report date',(item:Item)=>dateLabel(item.date)+' \u00b7 '+item.time],
  ['Distinguishing features',(item:Item)=>item.description],
] as const
const comparable=(value?:string)=>value?.trim().replace(/\s+/g,' ').toLowerCase()

function ComparisonTable({found,lost}:{found:Item;lost:Item}){
  return <section aria-labelledby="match-details">
    <h3 id="match-details">Compare details</h3>
    <table className="match-attribute-table">
      <thead><tr><th scope="col">Attribute</th><th scope="col">Found</th><th scope="col">Lost</th></tr></thead>
      <tbody>{fields.map(([label,get])=>{
        const values=[get(found),get(lost)]
        const [left,right]=values.map(comparable)
        const tone=!left||!right?'neutral':left===right?'matching':'different'
        return <tr key={label}><th scope="row">{label}<span className="sr-only"> ({tone==='neutral'?'missing value':tone})</span></th>{values.map((value,index)=>
          <td key={index}><span data-tone={tone}>{value?.trim()||'Not recorded'}</span></td>)}</tr>
      })}</tbody>
    </table>
    <p className="match-legend"><span data-tone="matching">Matching</span><span data-tone="different">Different</span><span data-tone="neutral">Missing value</span></p>
    <p className="match-intro">Differences are details to review.</p>
  </section>
}

export function ItemMatchReview({selected,items,link,dismissMatch,close}:{selected:Item;items:Item[];link:(candidate:Item)=>void;dismissMatch:(candidate:Item)=>void;close:()=>void}){
  const [reviewedId,setReviewedId]=useState('')
  const [expanded,setExpanded]=useState<Item>()
  const [failedPhotos,setFailedPhotos]=useState<string[]>([])
  const photoHeading=useRef<HTMLHeadingElement>(null)
  const listHeading=useRef<HTMLHeadingElement>(null),comparisonScroll=useRef(0)
  const hasPhoto=(item:Item)=>!!item.photo&&!failedPhotos.includes(item.id)
  const failed=(item:Item)=>setFailedPhotos(previous=>previous.includes(item.id)?previous:[...previous,item.id])
  useEffect(()=>{if(expanded)photoHeading.current?.focus()},[expanded])
  function closePhoto(){
    setExpanded(undefined)
    requestAnimationFrame(()=>{
      const trigger=root.current?.querySelector<HTMLButtonElement>('[data-photo-id="'+expanded?.id+'"]')
      ;(trigger??heading.current)?.focus({preventScroll:true})
      const dialog=root.current?.closest('dialog')
      if(dialog)dialog.scrollTop=comparisonScroll.current
    })
  }
  const root=useRef<HTMLDivElement>(null),heading=useRef<HTMLHeadingElement>(null),previousId=useRef('')
  const candidates=suggestMatches(items,selected)
  const index=candidates.findIndex(candidate=>candidate.item.id===reviewedId)
  const reviewed=candidates[index]?.item
  const reports=reviewed?(selected.type==='Found'?[selected,reviewed]:[reviewed,selected]):[]
  useEffect(()=>{
    if(reviewedId){previousId.current=reviewedId;heading.current?.focus()}
    else if(previousId.current){
      const buttons=Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[data-match-id]')||[])
      ;(buttons.find(button=>button.dataset.matchId===previousId.current)??buttons[0]??listHeading.current)?.focus()
    }
  },[reviewedId])
  return <div className={reviewed&&!expanded?"item-matches match-comparison-layout":"item-matches"} ref={root}>
    {expanded?<>
      <h3 ref={photoHeading} tabIndex={-1}>Item photo &mdash; {expanded.name}</h3>
      <div className="lost-item-photo-full">{hasPhoto(expanded)?<img src={expanded.photo} alt={expanded.name} onError={()=>failed(expanded)}/>:<span>Photo unavailable</span>}</div>
      <footer className="match-footer"><button type="button" className="outline" onClick={closePhoto}>Back to comparison</button></footer>
    </>:reviewed?<>
      <h3 className="match-section-title" tabIndex={-1} ref={heading}>Compare possible match</h3>
      <div className="match-pagination"><span role="status">Match {index+1} of {candidates.length}</span><div>
        <button type="button" className="outline" aria-label="Previous match" disabled={index===0} onClick={()=>setReviewedId(candidates[index-1].item.id)}><ChevronLeft size={16} aria-hidden="true"/></button>
        <button type="button" className="outline" aria-label="Next match" disabled={index===candidates.length-1} onClick={()=>setReviewedId(candidates[index+1].item.id)}><ChevronRight size={16} aria-hidden="true"/></button>
      </div></div>
      <div className="match-reasons-panel"><strong>Matching characteristics</strong><p>{candidates[index].reasons.join(', ')}</p></div>
      <div className="match-comparison">{reports.map(item=><div key={item.id}>
        <div className="match-report-heading"><strong>{item.type} report</strong><small>{item.id}</small></div>
        {reports.some(hasPhoto)&&(hasPhoto(item)?<button type="button" className="lost-item-photo-trigger" data-photo-id={item.id} onClick={()=>{
          comparisonScroll.current=root.current?.closest('dialog')?.scrollTop??0
          setExpanded(item)
        }} aria-label={'View full photo for '+item.type+' report '+item.id}>
          <span className="match-photo-frame"><img src={item.photo} alt={item.name} onError={()=>failed(item)}/></span>
          <span className="lost-item-photo-caption"><ZoomIn size={14} aria-hidden="true"/>View full photo</span>
        </button>:<div className="match-photo-frame match-photo-empty"><ImageOff size={22} aria-hidden="true"/><span>{item.photo?'Photo unavailable':'No photo provided'}</span></div>)}
        <h3 className="match-item-name">{item.name}</h3><Badge value={item.status}/>
      </div>)}</div>
      {!reports.some(hasPhoto)&&<p className="muted match-no-photos">No photos available for these reports.</p>}
      <ComparisonTable found={reports[0]} lost={reports[1]}/>
    </>:<>
      <div className="match-context"><div className="match-thumbnail">{selected.photo?<img src={selected.photo} alt=""/>:<Package size={24} aria-hidden="true"/>}</div><div className="match-context-copy"><small>Matching your {selected.type.toLowerCase()} report</small><h3>{selected.name}</h3><p>{selected.category} · {selected.id}</p></div><Badge value={selected.status}/></div>
      <div className="match-list-heading"><h3 ref={listHeading} tabIndex={-1}>Suggested {selected.type==='Lost'?'found':'lost'} reports</h3><small>{candidates.length} {candidates.length===1?'report':'reports'}</small></div>
      <p className="match-intro">Suggestions are ranked by shared item characteristics, location, and occurrence date.</p>
      {candidates.length?<div className="match-candidates" role="region" aria-label="Suggested matching reports" tabIndex={0}>{candidates.map(({item,reasons})=><article className="match-candidate" key={item.id}>
        <div className="match-candidate-copy"><span className="match-reason">{reasons.join(", ")}</span><h3>{item.name}</h3><div className="match-meta"><span><MapPin size={13} aria-hidden="true"/>{item.location}</span><span><CalendarDays size={13} aria-hidden="true"/>{dateLabel(item.date)}</span></div><div className="match-candidate-status"><small>{item.id}</small><Badge value={item.status}/></div></div>
        <button type="button" className="outline match-review-button" data-match-id={item.id} aria-label={`Review match: ${item.name}, ${item.id}`} onClick={()=>setReviewedId(item.id)}>Review match <ArrowRight size={14} aria-hidden="true"/></button>
      </article>)}</div>:<div className="match-empty"><Package size={28} aria-hidden="true"/><h3>No matching reports yet</h3><p>There are no unlinked {selected.type==='Lost'?'found':'lost'} reports with matching details. Check again when new reports are recorded.</p></div>}
    </>}
    {!expanded&&<><div className="match-note"><Info size={16} aria-hidden="true"/><p>Confirming a match links the reports. Verify ownership in person before releasing an item.</p></div>
    {reviewed?<footer className="match-footer"><button type="button" className="outline" onClick={()=>setReviewedId('')}>Back to Matches</button><div><button type="button" className="outline" onClick={()=>{previousId.current=candidates[index+1]?.item.id??candidates[index-1]?.item.id??reviewed.id;dismissMatch(reviewed);setReviewedId('')}}>Dismiss Suggestion</button><button type="button" className="primary" onClick={()=>link(reviewed)}>Confirm Match</button></div></footer>:<Footer close={close}/>}</>}
  </div>
}
