import { useEffect, useState } from 'react'
import { campusDateTime } from '../../features/visitors/visitor-data'

function clockKey(precision:'date'|'time'){
  const {date,time}=campusDateTime()
  return precision==='time'?date+'T'+time:date
}
function readCampusClock(){
  const now=new Date()
  return {...campusDateTime(now),at:now.getTime()}
}
function useCampusClock(precision:'date'|'time'){
  const [,setClock]=useState(()=>clockKey(precision))
  useEffect(()=>{
    const refresh=()=>setClock(clockKey(precision))
    let timer:number
    const tick=()=>{
      refresh()
      timer=window.setTimeout(tick,60_000-Date.now()%60_000)
    }
    tick()
    window.addEventListener('focus',refresh)
    document.addEventListener('visibilitychange',refresh)
    return ()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}
  },[precision])
  // Transactions must reflect a midnight boundary immediately, before the next timer tick.
  return readCampusClock()
}
export const useCampusDate=()=>useCampusClock('date').date
export const useCampusMinute=()=>useCampusClock('time')
