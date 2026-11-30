import type { Item } from '../../data/data.ts'
import { hasPermission } from '../auth/auth-data.ts'
import type { SessionUser } from '../auth/auth-data.ts'

export const itemStatuses=['Unresolved','Recovered','In Custody','Returned'] as const
export const isUnresolved=(item?:Item)=>item?.type==='Lost'&&item.status==='Unresolved'
export const isInCustody=(item?:Item)=>item?.type==='Found'&&item.status==='In Custody'
export const canVerify=(item?:Item):item is Item=>!!item&&isInCustody(item)&&!item.ownershipVerified&&!item.verification&&!item.release
export const canRelease=(item?:Item):item is Item=>!!item&&isInCustody(item)&&!!item.ownershipVerified&&!!item.verification&&!!item.claimant&&!item.release
export const linkedReport=(items:readonly Item[],item:Item)=>items.find(other=>other.id===item.matchedId&&other.matchedId===item.id&&((item.type==='Lost'&&other.type==='Found')||(item.type==='Found'&&other.type==='Lost')))
export function visibleLostFoundItems(actor:SessionUser|null,items:Item[]){
  if(!hasPermission(actor,'lostFound.read'))return []
  if(hasPermission(actor,'lostFound.release'))return items
  const releaseByItem=new Map(items.filter(item=>item.release).map(item=>[item.id,item.release]))
  return items.map(({release:_release,recipient:_recipient,releaseLocation:_location,recovery,...item}):Item=>{
    const linkedRelease=releaseByItem.get(item.matchedId??'')
    const fromRelease=linkedRelease&&recovery&&linkedRelease.at===recovery.at&&linkedRelease.actorId===recovery.actorId
    return {...item,...(recovery&&!fromRelease?{recovery:{...recovery}}:{})}
  })
}
export function canRecover(items:readonly Item[],item:Item){
  if(!isUnresolved(item))return false
  const claims=items.filter(other=>other.matchedId===item.id)
  if(!item.matchedId)return claims.length===0
  return claims.length===1&&linkedReport(items,item)?.status==='Returned'
}
export function canEditItem(items:readonly Item[],item:Item){
  const unlocked=(row:Item)=> (isUnresolved(row)||isInCustody(row))&&!row.release&&!row.recovery&&!row.ownershipVerified&&!row.verification
  if(!unlocked(item))return false
  const claims=items.filter(other=>other.matchedId===item.id)
  if(!item.matchedId)return claims.length===0
  const linked=linkedReport(items,item)
  return !!linked&&claims.length===1&&unlocked(linked)
}
const normalize=(value?:string)=>(value??'').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const same=(a?:string,b?:string)=>!!normalize(a)&&normalize(a)===normalize(b)
const featureWords=(value:string)=>new Set(normalize(value).split(' ').filter(word=>word.length>=4&&!['with','from','that','this','item','near','sample','identifying','details','review'].includes(word)))
export function matchReasons(a:Item,b:Item){
  if(a.matchedId||b.matchedId||a.dismissedMatches?.includes(b.id)||b.dismissedMatches?.includes(a.id)||
    !(isUnresolved(a)&&isInCustody(b)||isInCustody(a)&&isUnresolved(b)))return []
  const kind=same(a.name,b.name),brand=same(a.brand,b.brand),model=same(a.model,b.model)
  const words=featureWords(b.description)
  const features=[...featureWords(a.description)].filter(word=>words.has(word)).length>=2
  if(!kind&&!(brand&&model)&&!features)return []
  const reasons:string[]=[]
  if(kind)reasons.push('Same item kind')
  if(brand)reasons.push('Same brand')
  if(model)reasons.push('Same model')
  if(features)reasons.push('Similar distinguishing features')
  if(same(a.color,b.color))reasons.push('Same color')
  if(same(a.location,b.location))reasons.push('Same location')
  if(a.eventAt&&b.eventAt&&a.eventAt.slice(0,10)===b.eventAt.slice(0,10))reasons.push('Same occurrence date')
  return reasons
}

export function differingMatchFields(a:Item,b:Item){
  return ([['item kind',a.name,b.name],['brand',a.brand,b.brand],['model',a.model,b.model],
    ['color',a.color,b.color],['location',a.location,b.location]] as const)
    .filter(([,left,right])=>normalize(left)&&normalize(right)&&!same(left,right)).map(([label])=>label)
}

export function suggestMatches(items:readonly Item[],item:Item){
  const distance=(other:Item)=>item.eventAt&&other.eventAt?
    Math.abs(Date.parse(item.eventAt+'+08:00')-Date.parse(other.eventAt+'+08:00')):Infinity
  return items.map(other=>({item:other,reasons:matchReasons(item,other)})).filter(candidate=>candidate.reasons.length)
    .sort((a,b)=>b.reasons.length-a.reasons.length||distance(a.item)-distance(b.item)||b.item.date.localeCompare(a.item.date)||a.item.id.localeCompare(b.item.id))
}

export function itemMatchState(items:readonly Item[],item:Item){
  return linkedReport(items,item)?'Confirmed Match':items.some(other=>matchReasons(item,other).length)?'Possible Match':''
}

export type ItemChange =
  | {kind:'match'|'dismiss';id:string;candidateId:string}
  | {kind:'verify';id:string;claimant:string;evidence:string;idType:string;confirmed:boolean}
  | {kind:'recover';id:string;confirmed:boolean}

export function changeItemRecords(items:Item[],change:ItemChange,actor:SessionUser|null,at:string){
  const permission=({match:'lostFound.match',dismiss:'lostFound.match',verify:'lostFound.verify',recover:'lostFound.recover'} as const)[change.kind]
  const item=items.find(record=>record.id===change.id)
  if(!item||!actor||!hasPermission(actor,permission))return items
  const stamp={actorId:actor.accountId,actorName:actor.name,at}
  if(change.kind==='match'||change.kind==='dismiss'){
    const other=items.find(record=>record.id===change.candidateId)
    if(!other||!matchReasons(item,other).length)return items
    return items.map(record=>{
      const partner=record.id===item.id?other:record.id===other.id?item:undefined
      if(!partner)return record
      return change.kind==='match'?{...record,matchedId:partner.id}:
        {...record,dismissedMatches:[...(record.dismissedMatches??[]),partner.id]}
    })
  }
  if(change.kind==='verify'){
    const claimant=change.claimant.trim(),evidence=change.evidence.trim()
    if(!canVerify(item)||!change.confirmed||!claimant||!evidence||!['National ID','Student ID',"Driver's License"].includes(change.idType))return items
    return items.map(record=>record.id===item.id?{...record,ownershipVerified:true,claimant,evidence,verification:{...stamp,idType:change.idType}}:record)
  }
  if(change.kind!=='recover'||!change.confirmed||!canRecover(items,item))return items
  return items.map(record=>record.id===item.id?{...record,status:'Recovered' as const,recovery:stamp}:record)
}
