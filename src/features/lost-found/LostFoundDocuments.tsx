import { useState } from 'react'
import type { Item } from '../../data/data'
import { dateLabel } from '../../data/data'
import { Panel, SearchBox, Select } from '../../shared/ui/ui'
import { ResponsiveRecords } from '../../shared/ui/ResponsiveRecords'
import { campusDateTime } from '../visitors/visitor-data'
import { itemDocumentTitles } from './item-documents'
import type { ItemDocument } from './item-documents'

export function LostFoundDocuments({items,documents,showFinalRelease,onViewItem,onOpen}:{
  items:readonly Item[]
  documents:readonly ItemDocument[]
  showFinalRelease:boolean
  onViewItem:(item:Item)=>void
  onOpen:(document:ItemDocument)=>void
}){
  const [search,setSearch]=useState('')
  const [type,setType]=useState('All types')
  const itemsById=new Map(items.map(item=>[item.id,item]))
  const itemName=(document:ItemDocument)=>document.fields.itemName||itemsById.get(document.itemId)?.name||document.itemId
  const query=search.trim().toLowerCase()
  const rows=documents.filter(document=>{
    const title=itemDocumentTitles[document.template]
    return (type==='All types'||title===type)&&
      [document.itemId,itemName(document),title,document.preparedBy.name].join(' ').toLowerCase().includes(query)
  }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
  const created=(document:ItemDocument)=>dateLabel(campusDateTime(new Date(document.createdAt)).date)
  const action=(document:ItemDocument)=><button type="button" className="outline lf-view-item" onClick={()=>onOpen(document)}>View</button>
  function itemLink(document:ItemDocument){
    const item=itemsById.get(document.itemId)
    const name=itemName(document)
    return item?<button type="button" className="text-button lf-document-item-link"
      aria-label={'View item '+name} onClick={()=>onViewItem(item)}>{name}</button>:name
  }
  const empty=<p className="empty">{documents.length?'No documents match your filters.':'No saved documents yet.'}</p>
  return <Panel title="Generated Documents" className="lf-document-archive" action={
    <small className="muted" role="status">{rows.length} {rows.length===1?'document':'documents'}</small>
  }>
    <div className="filter-row lf-document-filters">
      <SearchBox value={search} change={setSearch} placeholder="Search documents..."/>
      <Select label="Document type" value={type} change={setType} options={['All types',itemDocumentTitles.lost,itemDocumentTitles.found,...(showFinalRelease?[itemDocumentTitles.turnover]:[])]}/>
    </div>
    <ResponsiveRecords label="Generated documents" records={rows.map(document=>({
      id:document.id,title:itemDocumentTitles[document.template],badges:null,
      metadata:[{label:'Item Name',value:itemLink(document)},{label:'Date Created',value:created(document)},{label:'Prepared By',value:document.preparedBy.name}],
      actions:action(document),
    }))} empty={empty}>
      <div className="table-scroll" role="region" aria-label="Generated documents table" tabIndex={0}>
        <table className="lf-document-table" aria-label="Generated Documents"><thead><tr>
          {['Document Type','Item Name','Date Created','Prepared By','Actions'].map(label=><th key={label} scope="col">{label}</th>)}
        </tr></thead><tbody>{rows.length?rows.map(document=><tr key={document.id} data-item-document={document.id}>
          <td>{itemDocumentTitles[document.template].replace(/ Form$/,'')}</td><td>{itemLink(document)}</td><td>{created(document)}</td>
          <td>{document.preparedBy.name}</td><td>{action(document)}</td>
        </tr>):<tr><td colSpan={5}>{empty}</td></tr>}</tbody></table>
      </div>
    </ResponsiveRecords>
  </Panel>
}
