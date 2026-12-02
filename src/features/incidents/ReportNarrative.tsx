import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { cleanNarrative } from './report-narrative'

const marks=[['bold','Bold'],['italic','Italic'],['underline','Underline']] as const

export function ReportNarrative({initialHtml,change}:{initialHtml:string;change:(html:string,text:string)=>void}){
  const editor=useRef<HTMLDivElement>(null)
  const selection=useRef<Range|null>(null)
  const [initial]=useState(initialHtml)
  const [active,setActive]=useState<string[]>([])
  useLayoutEffect(()=>{if(editor.current)editor.current.innerHTML=initial},[initial])
  useEffect(()=>{
    const remember=()=>{
      const current=document.getSelection()
      if(!current?.rangeCount)return
      const range=current.getRangeAt(0)
      if(!editor.current?.contains(range.commonAncestorContainer))return
      selection.current=range.cloneRange()
      setActive(marks.filter(([command])=>document.queryCommandState(command)).map(([command])=>command))
    }
    document.addEventListener('selectionchange',remember)
    return()=>document.removeEventListener('selectionchange',remember)
  },[])

  function read(){
    if(editor.current)change(cleanNarrative(editor.current.innerHTML),editor.current.innerText)
  }
  function format(command:string,value?:string){
    const element=editor.current
    if(!element)return
    element.focus()
    const current=document.getSelection()
    if(current&&selection.current&&element.contains(selection.current.commonAncestorContainer)){
      current.removeAllRanges()
      current.addRange(selection.current)
    }
    // shortcut: use native commands for the browser undo history, replace if target browsers drop support.
    document.execCommand(command,false,value)
    read()
  }
  return <>
    <div className="incident-editor-tools" role="group" aria-label="Narrative formatting">
      {marks.map(([command,label])=><button key={command} type="button" className="outline" aria-pressed={active.includes(command)} onClick={()=>format(command)}>{label}</button>)}
      <label>Font size <select defaultValue="" onChange={event=>{
        format('fontSize',event.currentTarget.value)
        event.currentTarget.value=''
      }}><option value="" disabled>Choose size</option><option value="2">Small</option><option value="3">Normal</option><option value="4">Large</option><option value="5">Extra large</option></select></label>
      <label>Alignment <select defaultValue="" onChange={event=>{
        format(event.currentTarget.value)
        event.currentTarget.value=''
      }}><option value="" disabled>Choose alignment</option><option value="justifyLeft">Left</option><option value="justifyCenter">Center</option><option value="justifyRight">Right</option><option value="justifyFull">Justify</option></select></label>
      <button type="button" className="outline" onClick={()=>format('undo')}>Undo</button>
      <button type="button" className="outline" onClick={()=>format('redo')}>Redo</button>
    </div>
    <div ref={editor} className="incident-editor-narrative" contentEditable role="textbox" aria-label="Incident narrative" aria-multiline="true" tabIndex={0}
      onInput={read} onDragOver={event=>event.preventDefault()} onDrop={event=>event.preventDefault()}
      onPaste={event=>{
        event.preventDefault()
        document.execCommand('insertText',false,event.clipboardData.getData('text/plain'))
        read()
      }}/>
  </>
}
