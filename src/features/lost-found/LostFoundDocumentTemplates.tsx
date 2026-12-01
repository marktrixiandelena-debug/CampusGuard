import type { ReactNode } from 'react'
import { useCampusDate } from '../../shared/hooks/useCampusDate'
import { campusDateTime, recordedInstant } from '../visitors/visitor-data'
import './lost-found-documents.css'

// shortcut: sample fields and Letter sizing are provisional until the original UNC forms are verified.
type ReportFields = {
  referenceNumber: string
  reportedAt: string
  contact: string
  itemName: string
  itemDescription: string
  remarks: string
  receivingPersonnel: string
}

export type ReportedLostFields = ReportFields & {
  reporterName: string
  lostAt: string
  lastKnownLocation: string
}

export type ReportedFoundFields = ReportFields & {
  finderName: string
  foundAt: string
  foundLocation: string
  itemCondition: string
}

export type TurnoverFields = {
  referenceNumber: string
  itemReference: string
  itemName: string
  itemDescription: string
  recipientName: string
  recipientVerification: string
  turnoverAt: string
  releasingPersonnel: string
  remarks: string
}

function DocumentField({label,value}:{label:string;value?:string}){
  return <div className="lf-document-field"><dt>{label}</dt><dd>{value}</dd></div>
}

function DocumentSheet({title,referenceNumber,reportedAt,signatures,children}:{
  title:string
  referenceNumber?:string
  reportedAt?:string
  signatures:readonly [string,string]
  children:ReactNode
}){
  return <article className="lf-document-sheet" aria-label={title}>
    <header className="lf-document-heading">
      <p className="lf-document-university">University of Nueva Caceres</p>
      <p>Security Office</p>
      <h2>{title}</h2>
      <p className="lf-document-sample">SAMPLE TEMPLATE — SUBJECT TO REPLACEMENT</p>
    </header>
    <dl className="lf-document-fields">
      <div className="lf-document-reference">
        <DocumentField label="Reference No.:" value={referenceNumber}/>
        {reportedAt!==undefined&&<DocumentField label="Date and Time Reported" value={reportedAt}/>}
      </div>
      {children}
    </dl>
    <div className="lf-document-signatures" role="group" aria-label="Signature lines">
      {signatures.map(label=><p key={label}>{label}</p>)}
    </div>
  </article>
}

export function ReportedLostForm({fields={}}:{fields?:Partial<ReportedLostFields>}){
  return <DocumentSheet title="Reported Lost Form" referenceNumber={fields.referenceNumber}
    reportedAt={fields.reportedAt??''} signatures={['Reporter’s Signature','Receiving Personnel']}>
    <DocumentField label="Reporter’s Name" value={fields.reporterName}/>
    <DocumentField label="Contact Information" value={fields.contact}/>
    <DocumentField label="Item Name" value={fields.itemName}/>
    <DocumentField label="Item Description" value={fields.itemDescription}/>
    <DocumentField label="Date and Time Lost" value={fields.lostAt}/>
    <DocumentField label="Last Known Location" value={fields.lastKnownLocation}/>
    <DocumentField label="Additional Remarks" value={fields.remarks}/>
    <DocumentField label="Receiving Security Personnel" value={fields.receivingPersonnel}/>
  </DocumentSheet>
}

export function ReportedFoundForm({fields={}}:{fields?:Partial<ReportedFoundFields>}){
  return <DocumentSheet title="Reported Found Form" referenceNumber={fields.referenceNumber}
    reportedAt={fields.reportedAt??''} signatures={['Finder’s Signature','Receiving Personnel']}>
    <DocumentField label="Finder’s Name" value={fields.finderName}/>
    <DocumentField label="Contact Information" value={fields.contact}/>
    <DocumentField label="Item Name" value={fields.itemName}/>
    <DocumentField label="Item Description" value={fields.itemDescription}/>
    <DocumentField label="Date and Time Found" value={fields.foundAt}/>
    <DocumentField label="Location Found" value={fields.foundLocation}/>
    <DocumentField label="Item Condition" value={fields.itemCondition}/>
    <DocumentField label="Additional Remarks" value={fields.remarks}/>
    <DocumentField label="Receiving Security Personnel" value={fields.receivingPersonnel}/>
  </DocumentSheet>
}

export function TurnoverForm({fields={}}:{fields?:Partial<TurnoverFields>}){
  return <DocumentSheet title="Turn-over Form" referenceNumber={fields.referenceNumber}
    signatures={['Recipient’s Signature','Releasing Personnel’s Signature']}>
    <DocumentField label="Associated Item Reference" value={fields.itemReference}/>
    <DocumentField label="Item Name" value={fields.itemName}/>
    <DocumentField label="Item Description" value={fields.itemDescription}/>
    <DocumentField label="Recipient’s Name" value={fields.recipientName}/>
    <DocumentField label="Recipient Verification Details" value={fields.recipientVerification}/>
    <DocumentField label="Date and Time of Turn-over" value={fields.turnoverAt}/>
    <DocumentField label="Releasing Security Personnel" value={fields.releasingPersonnel}/>
    <DocumentField label="Additional Remarks" value={fields.remarks}/>
  </DocumentSheet>
}
export function UNCItemForm({template,fields:f,createdAt}:{template:'lost'|'found'|'turnover';fields:Record<string,string>;createdAt?:string}){
  const today=useCampusDate()
  const created=recordedInstant(createdAt)
  const effectivityDate=createdAt===undefined?today:Number.isFinite(created)?campusDateTime(new Date(created)).date:''
  const [year,month,day]=effectivityDate.split('-')
  const turnover=template==='turnover', lost=template==='lost'
  const title=turnover?'Turn-over':lost?'Reported Lost':'Reported Found'
  const [reportDate,reportTime]=(f[turnover?'turnoverAt':'reportedAt']??'').split('T')
  const [itemDate,itemTime]=(f[turnover?'itemEventAt':lost?'lostAt':'foundAt']??'').split('T')
  const line=(label:string,value?:string)=><div className="lf-unc-line"><dd>{value}</dd><dt>{label}</dt></div>
  return <article className={`lf-document-sheet lf-unc-sheet lf-unc-${template}`} aria-label={title+' Form'}>
    <header className="lf-unc-header">
      <div aria-hidden="true"/>
      <div>UNIVERSITY OF NUEVA CACERES<strong>{title}</strong>{lost?'FORM':'Form'}<br/>Security Office</div>
      <div>{lost?'Doc. Control No:':'Doc. Control No.:'}<br/><b>{turnover?'UNC-FM-SO-04':'UNC-FM-SO-02'}</b></div>
    </header>
    <div className="lf-unc-body">
      <section>
        <h2>{title.toUpperCase()}</h2>
        <div className="lf-unc-date">
          <span>{turnover?'Date Turn Over':'Date Reported'}: <i>{reportDate}</i></span>
          <span>{turnover?'Time Turn Over':'Time Reported'}: <i>{reportTime}</i></span>
        </div>
        <h3>{turnover?'Security Officer:':'Declarant:'}</h3>
        <dl>
          {line('Name:',turnover?f.releasingPersonnel:lost?f.reporterName:f.finderName)}
          {line(turnover?'Designation, Post, TOD,':lost?'Year & Section/strand/ course':'Year & Section/Strand/Course',turnover?f.officerDuty:f.academicDetails)}
          {line('Contact Number (Optional)',turnover?f.officerContact:f.contact)}
        </dl>
        {turnover&&<p>Received by: {f.recipientName}</p>}
        <p className="lf-unc-signature">SIGNATURE OVER PRINTED NAME</p>
      </section>
      <section>
        <h2>{turnover?'TURNED-OVER ITEM':lost?'LOST ITEM':'FOUND ITEM'}</h2>
        <h3>Item Description:</h3>
        <dl>
          {line('Kind of Item',f.itemName)}
          {line('Brand, Model and Color',f.brandModelColor)}
          <div className="lf-unc-event">
            {line('Where',turnover?f.itemLocation:lost?f.lastKnownLocation:f.foundLocation)}
            {line('Date',itemDate)}
            {line(lost?'TIME':'Time',itemTime)}
          </div>
          <div className="lf-unc-description">{line(turnover?'Description/s (Distinguishing':'Description/s (Distinguishing feature/s)',f.itemDescription)}</div>
        </dl>
      </section>
    </div>
    <footer className="lf-unc-footer">
      <span>Effectivity date: {effectivityDate?<time dateTime={effectivityDate}>{month}/{day}/{year}</time>:'Not recorded'}</span>
      <span>{lost?'Revision No:':'Revision No.:'} 0</span>
      <span>{lost?'Page No:':'Page No.:'} 1 of 1</span>
    </footer>
  </article>
}
