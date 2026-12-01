import type { Item } from '../../data/data.ts'
import { hasPermission } from '../auth/auth-data.ts'
import type { SessionUser } from '../auth/auth-data.ts'
import { canRelease, isUnresolved, linkedReport } from './item-matching.ts'
import { isReportDate } from '../reporting/reporting.ts'

export const itemDocumentTitles = {lost:'Reported Lost Form',found:'Reported Found Form',turnover:'Turn-over Form'} as const
export type ItemDocumentTemplate = 'lost'|'found'
export type ItemDocument = {
  id: string
  itemId: string
  template: ItemDocumentTemplate|'turnover'
  revision?: 1
  fields: Readonly<Record<string,string>>
  createdAt: string
  preparedBy: {id:string;name:string}
}
export type NewItemDocument = Omit<ItemDocument,'createdAt'|'preparedBy'|'template'> & {template:ItemDocumentTemplate}
export const ordinaryItemDocumentId=(id:string)=>!!id&&!id.startsWith('TURNOVER-')

export function reciprocalLostReport(items:Item[],found:Item){
  return found.type==='Found'?linkedReport(items,found):undefined
}

export function recordItemRelease(state:{items:Item[];itemDocuments:ItemDocument[]},input:{
  itemId:string;recipient:string;location:string;remarks:string;confirmed:boolean;recoverLinked:boolean;formFields?:Readonly<Record<string,string>>
},actor:SessionUser|null,at:string,manilaTime:string){
  const found=state.items.find(item=>item.id===input.itemId)
  const id='TURNOVER-'+input.itemId
  const recipient=input.recipient.trim(),releaseLocation=input.location.trim()
  if(!actor||!hasPermission(actor,'lostFound.release')||!input.confirmed||!recipient||!releaseLocation||!canRelease(found)||
    state.itemDocuments.some(document=>document.id===id))return state
  const lost=reciprocalLostReport(state.items,found)
  if(input.recoverLinked&&(!isUnresolved(lost)||state.items.some(item=>item.id!==found.id&&item.matchedId===lost?.id)))return state
  const release={at,actorId:actor.accountId,actorName:actor.name}
  const itemFields=turnoverItemFields(found),notes=input.formFields
  const document:ItemDocument={id,itemId:found.id,template:'turnover',revision:1,createdAt:at,
    preparedBy:{id:actor.accountId,name:actor.name},
    fields:{...itemFields,brandModelColor:notes?.brandModelColor??itemFields.brandModelColor,itemEventAt:notes?.itemEventAt??itemFields.itemEventAt,
      itemLocation:notes?.itemLocation??itemFields.itemLocation,officerDuty:notes?.officerDuty??'',officerContact:notes?.officerContact??'',
      referenceNumber:id,
      recipientName:recipient,recipientVerification:found.verification!.idType,turnoverAt:manilaTime,
      releasingPersonnel:actor.name,remarks:input.remarks.trim()}}
  return {items:state.items.map<Item>(item=>item.id===found.id?{...item,status:'Returned',recipient,releaseLocation,release}:
    input.recoverLinked&&item.id===lost?.id?{...item,status:'Recovered',recovery:release}:item),itemDocuments:[document,...state.itemDocuments]}
}

export function itemDocumentTemplate(item:Item){
  return item.type==='Lost'?'lost':item.type==='Found'?'found':undefined
}

export function turnoverItemFields(item:Item){
  return {
    itemReference:item.id,itemName:item.name,itemDescription:item.description,itemLocation:item.location,
    brandModelColor:[item.brand,item.model,item.color].filter(Boolean).join(', '),itemEventAt:item.eventAt??'',
  }
}

type ItemDocumentFacts=Pick<Item,'type'|'name'|'description'|'location'|'reporter'|'contact'|'brand'|'model'|'color'|'eventAt'|'academicDetails'|'recordedBy'>&
  Partial<Pick<Item,'id'|'date'|'time'>>

export function itemDocumentPrefill(item:ItemDocumentFacts):Record<string,string>{
  const fields:Record<string,string>={
    referenceNumber:item.id??'',
    itemName:item.name,
    itemDescription:item.description,
  }
  if(item.date&&item.time&&isReportDate(item.date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time))fields.reportedAt=item.date+'T'+item.time
  fields.brandModelColor=[item.brand,item.model,item.color].filter(Boolean).join(', ')
  if(item.academicDetails)fields.academicDetails=item.academicDetails
  if(item.recordedBy)fields.receivingPersonnel=item.recordedBy.actorName
  if(item.eventAt)fields[item.type==='Lost'?'lostAt':'foundAt']=item.eventAt
  if(item.type==='Lost')Object.assign(fields,{lastKnownLocation:item.location,reporterName:item.reporter,contact:item.contact})
  if(item.type==='Found')Object.assign(fields,{foundLocation:item.location,finderName:item.reporter,contact:item.contact})
  return Object.fromEntries(Object.entries(fields).filter(([,value])=>value.trim()))
}
