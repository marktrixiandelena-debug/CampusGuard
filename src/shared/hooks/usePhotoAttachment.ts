import { useEffect, useRef, useState } from 'react'

export function usePhotoAttachment(isCurrentSession:()=>boolean,compress=false){
  const reading=useRef(0)
  const [photo,setPhoto]=useState<string>()
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>()=>{reading.current++},[])

  function resetPhoto(value?:string){
    reading.current++
    setPhoto(value)
    setLoading(false)
    setError('')
  }

  function selectPhoto(file:File){
    if(!isCurrentSession())return
    const request=++reading.current
    setLoading(false)
    setError('')
    if(!file.type.startsWith('image/')||file.size>5_000_000){
      setError('Choose an image no larger than 5 MB.')
      return
    }
    const reader=new FileReader()
    setLoading(true)
    reader.onload=()=>{if(request===reading.current&&isCurrentSession()){setPhoto(String(reader.result));setLoading(false)}}
    reader.onerror=()=>{if(request===reading.current&&isCurrentSession()){setError('The photo could not be read. Choose another image.');setLoading(false)}}
    if(!compress){reader.readAsDataURL(file);return}
    compressEvidencePhoto(file).then(result=>{
      if(request===reading.current&&isCurrentSession())reader.readAsDataURL(result)
    }).catch(()=>{
      if(request!==reading.current||!isCurrentSession())return
      setError('The photo could not be processed. Choose another image.')
      setLoading(false)
    })
  }
  return {photo,loading,error,selectPhoto,resetPhoto}
}

async function compressEvidencePhoto(file:File):Promise<Blob>{
  const image=await createImageBitmap(file)
  try{
    const scale=Math.min(1,1280/Math.max(image.width,image.height))
    if(scale===1&&file.size<=200_000&&['image/jpeg','image/png','image/webp'].includes(file.type))return file
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(image.width*scale))
    canvas.height=Math.max(1,Math.round(image.height*scale))
    const context=canvas.getContext('2d',{alpha:false})
    if(!context)throw new Error('Photo canvas unavailable')
    context.fillStyle='#fff'
    context.fillRect(0,0,canvas.width,canvas.height)
    context.drawImage(image,0,0,canvas.width,canvas.height)
    return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Photo compression failed')),'image/jpeg',0.76))
  }finally{image.close()}
}
