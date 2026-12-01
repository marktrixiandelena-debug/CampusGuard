import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import './lost-found-document-editor.css'

type Zoom = 'page' | 'width' | number
const pageHeight = 11 * 96

export function DocumentPreview({children,expanded,onExpand,expandControl}:{
  children:ReactNode;expanded:boolean;onExpand:()=>void
  expandControl?:Ref<HTMLButtonElement>
}){
  const id=useId()
  const viewport=useRef<HTMLDivElement>(null)
  const paper=useRef<HTMLDivElement>(null)
  const previewHeader=useRef<HTMLDivElement>(null)
  const [zoom,setZoom]=useState<Zoom>('page')
  const [fit,setFit]=useState({page:1,width:1})
  const factor=typeof zoom==='number'?zoom:fit[zoom]

  useEffect(()=>{
    const container=viewport.current
    const sheet=paper.current
    if(!container||!sheet)return
    const measure=()=>{
      if(!container.clientWidth||!sheet.offsetWidth)return
      const width=Math.min(2,container.clientWidth/sheet.offsetWidth)
      const height=window.innerHeight-(previewHeader.current?.offsetHeight??0)-64
      const page=Math.min(width,Math.max(1,height)/Math.min(pageHeight,sheet.offsetHeight))
      setFit(previous=>Math.abs(previous.width-width)<.001&&Math.abs(previous.page-page)<.001?previous:{width,page})
    }
    const observer=new ResizeObserver(measure)
    observer.observe(container)
    observer.observe(sheet)
    if(previewHeader.current)observer.observe(previewHeader.current)
    window.addEventListener('resize',measure)
    return()=>{observer.disconnect();window.removeEventListener('resize',measure)}
  },[])

  return <section className="lf-editor-preview" aria-labelledby={id}>
    <div className="lf-editor-preview-header" ref={previewHeader}>
      <h3 id={id}>Document Preview</h3>
      <p className="muted lf-paper-size">Paper size: Letter (8.5 &times; 11 inches)</p>
      <div className="lf-editor-zoom" role="group" aria-label="Preview controls">
        <button type="button" className="outline" aria-label="Zoom out" disabled={factor<=.25}
          onClick={()=>setZoom(Math.max(.25,Math.round((factor-.1)*100)/100))}>−</button>
        <output aria-label="Preview zoom">{Math.round(factor*100)}%</output>
        <button type="button" className="outline" aria-label="Zoom in" disabled={factor>=2}
          onClick={()=>setZoom(Math.min(2,Math.round((factor+.1)*100)/100))}>+</button>
        <button type="button" className="outline" aria-pressed={zoom==='page'} onClick={()=>setZoom('page')}>Fit to page</button>
        <button type="button" className="outline" aria-pressed={zoom==='width'} onClick={()=>setZoom('width')}>Fit to width</button>
        <button type="button" ref={expandControl} className="outline" aria-pressed={expanded}
          onClick={onExpand}>{expanded?'Exit expanded preview':'Expand preview'}</button>
      </div>
    </div>
    <div className="lf-editor-viewport" ref={viewport} tabIndex={0} role="region" aria-label="Scrollable document preview">
      <div className="lf-editor-paper" ref={paper} style={{zoom:factor}}>{children}</div>
    </div>
  </section>
}
