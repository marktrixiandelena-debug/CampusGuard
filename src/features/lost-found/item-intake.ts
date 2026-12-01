import type { Item } from '../../data/data.ts'
import { isReportDate } from '../reporting/reporting.ts'

export const itemCategories=['Wallets & IDs','Personal Items','Clothing','Electronics','School Supplies']
export const itemReporterTypes=['Student','Guard','Staff','Visitor']
export type ItemIntake = {
  type:'Lost'|'Found'
  name:string; category:string; location:string; date:string; time:string
  reporterType:string; reporter:string; contact:string; description:string; photo?:string; brand?:string; model?:string; color?:string; eventAt?:string; academicDetails?:string
}

export function validItemOccurrence(value:string,reportedAt:string){
  return !value||(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)&&
    isReportDate(value.slice(0,10))&&value<=reportedAt)
}

export function buildItemRecord(id:string,input:ItemIntake,today:string):Item|undefined{
  const name=input.name.trim(),description=input.description.trim()
  const location=input.location.trim(),reporter=input.reporter.trim()
  const eventAt=input.eventAt?.trim()||undefined
  if(!validItemOccurrence(eventAt??'',input.date+'T'+input.time))return
  if(!id||!name||!description||!location||!reporter||(input.type!=='Lost'&&input.type!=='Found')||
    !itemCategories.includes(input.category)||!itemReporterTypes.includes(input.reporterType)||
    !isReportDate(input.date)||input.date>today||!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))return
  const {type,category,date,time,reporterType,photo}=input
  return {id,type,category,date,time,reporterType,photo,name,description,location,reporter,contact:input.contact.trim(),
    ...(eventAt?{eventAt}:{}),academicDetails:input.academicDetails?.trim()||undefined,
    brand:input.brand?.trim()||undefined,model:input.model?.trim()||undefined,color:input.color?.trim()||undefined,
    status:input.type==='Found'?'In Custody':'Unresolved',history:['Item recorded at the Security Office.']}
}
