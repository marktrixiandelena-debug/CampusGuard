import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, Trash2, Upload, UserRound } from 'lucide-react'
import './photo-attachment.css'

type CameraState = 'closed' | 'requesting' | 'live' | 'review' | 'error'

export function PhotoAttachment({label,photo,loading,error,onSelect,onRemove,onPreviewError,isCurrentSession,previewClass='upload-preview',compact=false}:{
  label:string;photo?:string;loading:boolean;error:string;onSelect:(file:File)=>void;onRemove:()=>void
  onPreviewError?:()=>void;previewClass?:string;compact?:boolean
  isCurrentSession:()=>boolean
}){
  const cameraButton=useRef<HTMLButtonElement>(null),picker=useRef<HTMLInputElement>(null)
  const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),attempt=useRef(0)
  const still=useRef<{file:File;url:string}|null>(null)
  const [camera,setCamera]=useState<CameraState>('closed')
  const [previewUrl,setPreviewUrl]=useState('')
  const [cameraError,setCameraError]=useState('')
  const [ready,setReady]=useState(false)
  const [dragging,setDragging]=useState(false)
  const canCapture=window.isSecureContext&&typeof navigator.mediaDevices?.getUserMedia==='function'

  function stopStream(){
    stream.current?.getTracks().forEach(track=>track.stop())
    stream.current=null
    if(video.current)video.current.srcObject=null
  }
  function clearStill(){
    if(still.current)URL.revokeObjectURL(still.current.url)
    still.current=null
  }
  useEffect(()=>()=>{attempt.current++;stopStream();clearStill()},[])
  useEffect(()=>{
    if(camera==='live'&&video.current)video.current.srcObject=stream.current
  },[camera])

  function closeCamera(){
    attempt.current++
    stopStream()
    clearStill()
    setCamera('closed')
    cameraButton.current?.focus()
  }
  async function startCamera(){
    if(!isCurrentSession())return
    const request=++attempt.current
    stopStream()
    clearStill()
    setReady(false)
    setCamera('requesting')
    try{
      const result=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false})
      if(request!==attempt.current||!isCurrentSession()){
        result.getTracks().forEach(track=>track.stop())
        return
      }
      stream.current=result
      const track=result.getVideoTracks()[0]
      if(!track||track.readyState==='ended')throw new DOMException('Camera unavailable','NotFoundError')
      track.addEventListener('ended',()=>{
        if(request!==attempt.current||!isCurrentSession())return
        stopStream()
        setCameraError('The camera disconnected. Try again or upload a photo.')
        setCamera('error')
      },{once:true})
      setCamera('live')
    }catch(error){
      if(request!==attempt.current||!isCurrentSession())return
      stopStream()
      setCameraError(error instanceof DOMException&&error.name==='NotAllowedError'?
        'Camera permission was denied. Allow camera access or upload a photo.':
        'The camera is unavailable. Try again or upload a photo.')
      setCamera('error')
    }
  }
  function capture(){
    const frame=video.current
    if(!isCurrentSession()||!ready||!frame?.videoWidth||!frame.videoHeight)return
    const request=++attempt.current
    const canvas=document.createElement('canvas')
    const scale=Math.min(1,1600/Math.max(frame.videoWidth,frame.videoHeight))
    canvas.width=Math.round(frame.videoWidth*scale)
    canvas.height=Math.round(frame.videoHeight*scale)
    const context=canvas.getContext('2d')
    if(!context){setCameraError('Could not capture a photo. Try again or upload a photo.');stopStream();setCamera('error');return}
    context.drawImage(frame,0,0,canvas.width,canvas.height)
    stopStream()
    setCamera('requesting')
    canvas.toBlob(blob=>{
      if(request!==attempt.current||!isCurrentSession())return
      if(!blob){setCameraError('Could not capture a photo. Try again or upload a photo.');setCamera('error');return}
      const file=new File([blob],'camera-photo.jpg',{type:'image/jpeg'})
      still.current={file,url:URL.createObjectURL(file)}
      setPreviewUrl(still.current.url)
      setCamera('review')
    },'image/jpeg',0.9)
  }

  function attach(file:File){
    if(!isCurrentSession())return
    if(camera!=='closed')closeCamera()
    onSelect(file)
  }
  function select(input:HTMLInputElement){
    const file=input.files?.[0]
    input.value=''
    if(file)attach(file)
  }
  const heading=<strong>{label} {(!compact||!photo)&&<small className="muted">(Optional)</small>}</strong>
  return <div className="photo-attachment" data-compact={compact} data-attached={!!photo}
    onKeyDown={event=>{if(event.key==='Escape'&&camera!=='closed'){event.preventDefault();event.stopPropagation();closeCamera()}}}>
    {!compact&&heading}
    <div className="photo-attachment-drop" data-dragging={dragging}
      onDragOver={event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();setDragging(true)}}}
      onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false)}}
      onDrop={event=>{event.preventDefault();setDragging(false);const file=event.dataTransfer.files[0];if(file)attach(file)}}>
      {photo?<img className={previewClass} src={photo} alt={'Selected '+label.toLowerCase()} onError={onPreviewError}/>:compact?<span className="photo-attachment-avatar"><UserRound size={24} aria-hidden="true"/></span>:<ImagePlus size={22} aria-hidden="true"/>}
      {compact&&heading}
      {!compact&&<span>{photo?'Photo attached':'Attach a photo or drop it here'}</span>}
      {!compact&&<small className="muted">Image files up to 5 MB</small>}
      <div className="photo-attachment-actions">
        {canCapture&&<button ref={cameraButton} type="button" className="outline" aria-label="Take Photo" aria-expanded={camera!=='closed'} onClick={()=>{if(camera==='closed')void startCamera();else closeCamera()}}><Camera size={15} aria-hidden="true"/><span>Take Photo</span></button>}
        <button type="button" className="outline" aria-label={photo?'Replace Photo':'Upload Photo'} onClick={()=>picker.current?.click()}><Upload size={15} aria-hidden="true"/><span>{photo?'Replace Photo':'Upload Photo'}</span></button>
        {(photo||loading)&&<button type="button" className={compact?"outline photo-attachment-remove":"text-button"} aria-label="Remove Photo" onClick={()=>{if(camera!=='closed')closeCamera();onRemove()}}>{compact&&<Trash2 size={15} aria-hidden="true"/>}<span>Remove Photo</span></button>}
      </div>
      {compact&&<small className={photo?"photo-attachment-success":"muted"}>{photo?"Photo attached":"Image files up to 5 MB"}</small>}
      <input hidden ref={picker} type="file" accept="image/*" onChange={event=>select(event.currentTarget)}/>
      {loading&&<small role="status">Loading photo...</small>}
      {error&&<p role="alert" className="error-text">{error}</p>}
    </div>
    {camera!=='closed'&&<section className="photo-camera" aria-label="Camera capture">
      {camera==='requesting'&&<p role="status">Preparing camera preview...</p>}
      {camera==='live'&&<video ref={video} autoPlay muted playsInline aria-label="Live camera preview" onLoadedData={()=>setReady(true)}/>}
      {camera==='review'&&<img src={previewUrl} alt="Captured photo preview"/>}
      {camera==='error'&&<p role="alert">{cameraError}</p>}
      <div className="photo-attachment-actions">
        {camera==='live'&&<button type="button" className="primary" onClick={capture} disabled={!ready}>Capture</button>}
        {camera==='review'&&<button type="button" className="primary" onClick={()=>{const file=still.current?.file;if(file)attach(file)}}>Use Photo</button>}
        {camera==='review'&&<button type="button" className="outline" onClick={()=>void startCamera()}>Retake</button>}
        {camera==='error'&&<button type="button" className="outline" onClick={()=>picker.current?.click()}>Upload Photo</button>}
        <button type="button" className="outline" onClick={closeCamera}>Cancel</button>
      </div>
    </section>}
  </div>
}
