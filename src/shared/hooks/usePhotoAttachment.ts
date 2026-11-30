import { useEffect, useRef, useState } from 'react'

export function usePhotoAttachment(isCurrentSession:()=>boolean){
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
    reader.readAsDataURL(file)
  }
  return {photo,loading,error,selectPhoto,resetPhoto}
}
