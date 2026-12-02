import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router'
import { useDemo } from '../../app/store'
import { useCampusDate } from '../../shared/hooks/useCampusDate'
import { analyticsPeriods, sources, isReportDate, formatReportDate, resolveAnalyticsRange } from './reporting'
import type { ReportRange } from './reporting'
import { operationalPeriod } from './operational-summary'
import { Field, Footer, Heading, Modal, Panel, Segments, Select, Tabs } from '../../shared/ui/ui'
import { canAccessPath } from '../auth/auth-data'
import { reportsAnalyticsTabs } from '../../app/navigation'
import { DashboardContext } from '../dashboard/DashboardContext'
import './report-print.css'

const modules=sources.slice(1)
type ReportSettings={period:string;date:string;from:string;scope:string;included:string[]}
type ReportSection={name:string;metrics:{label:string;value:number}[]}
type ReportSnapshot=ReportRange&{period:string;sections:ReportSection[];coverageUnavailable:boolean}
type ReportDialog={stage:'generate';draft:ReportSettings}|{stage:'preview';snapshot:ReportSnapshot}

const copySettings=(settings:ReportSettings)=>({...settings,included:[...settings.included]})
const dateError='Choose valid dates, with the start date before or on the end date.'
const reportRange=(settings:ReportSettings)=>resolveAnalyticsRange(settings.period,settings.date,settings.from)
const includedModules=(settings:ReportSettings)=>modules.filter(module=>settings.included.includes(module)&&(settings.scope==='All Modules'||settings.scope===module))
const rangeLabel=({from,to}:ReportRange)=>from===to?formatReportDate(from):formatReportDate(from)+' – '+formatReportDate(to)

function SettingsFields({settings,change}:{settings:ReportSettings;change:(patch:Partial<ReportSettings>)=>void}){
  const {period,date,from,scope}=settings
  const custom=period==='Custom'
  const dateLabel=custom?'End Date':period==='This Month'?'Date in month':period==='This Year'?'Date in year':period==='Today'?'Report Date':'Period Ending'
  const changePeriod=(next:string)=>{
    if(next==='Custom'){
      const current=reportRange(settings)
      if(current){change({period:next,from:current.from,date:current.to});return}
    }
    change({period:next})
  }
  return <div className={'report-config'+(custom?' report-config-custom':'')}>
    <div className="report-period"><Field label="REPORTING PERIOD"><Segments label="Report period" options={analyticsPeriods} value={period} change={changePeriod}/></Field></div>
    {custom&&<Field label="Start Date"><input aria-label="Report start date" type="date" value={from} max={date} onChange={e=>change({from:e.target.value})}/></Field>}
    <Field label={dateLabel}><input aria-label="Report date" type="date" value={date} min={custom?from:undefined} onChange={e=>change({date:e.target.value})}/></Field>
    <Field label="Include records from"><Select label="Report source module" value={scope} change={scope=>change({scope})} options={sources}/></Field>
  </div>
}

function ReportSheet({report}:{report:ReportSnapshot}){
  return <article className="operational-report-sheet">
    <h2>Security Operations Report</h2>
    <p>{report.period} · {rangeLabel(report)} · Asia/Manila</p>
    <p>Included: {report.sections.map(section=>section.name).join(', ')}</p>
    {report.sections.every(section=>section.metrics.every(metric=>metric.value===0))&&<p>No records for this period.</p>}
    {report.sections.map(section=><section className="report-preview-section" key={section.name}>
      <h3>{section.name}</h3>
      <dl className="details-grid">{section.metrics.map(metric=><div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}</dl>
      {section.name==='Security Incidents'&&<p>Uses occurrence date or, when unknown, submission date.</p>}
      {section.name==='Security Personnel'&&<><p>Coverage counts reflect effective Finalized duty windows. Attendance is unverified.</p>
        {report.coverageUnavailable&&<p>A finalized snapshot is unavailable. Its duties are excluded.</p>}</>}
    </section>)}
  </article>
}

export default function Reports(){
  const db=useDemo()
  const today=useCampusDate()
  const [params]=useSearchParams()
  const [committed,setCommitted]=useState<ReportSettings>(()=>{
    const from=params.get('from')??'',to=params.get('to')??'',source=params.get('source')??''
    const range=isReportDate(from)&&isReportDate(to)&&from<=to
    return {period:range?'Custom':'Today',date:range?to:today,from:range?from:today,
      scope:sources.includes(source)?source:'All Modules',included:modules}
  })
  const [dialog,setDialog]=useState<ReportDialog|null>(null)
  const [printing,setPrinting]=useState(false)
  const printed=useRef(false)
  const opener=useRef<HTMLButtonElement>(null)
  const range=reportRange(committed),effective=includedModules(committed)
  const draft=dialog?.stage==='generate'?dialog.draft:null
  const preview=dialog?.stage==='preview'?dialog.snapshot:null
  const mayPrint=db.mayPrintSecuritySummary

  function close(){
    setDialog(null)
    setPrinting(false)
    printed.current=false
    requestAnimationFrame(()=>{if(opener.current?.isConnected&&!document.querySelector('dialog[open]'))opener.current.focus()})
  }
  function openPreview(settings:ReportSettings){
    const range=reportRange(settings),effective=includedModules(settings)
    if(!range||!effective.length||!mayPrint())return
    const totals=operationalPeriod(db,range,effective.includes('Security Personnel')?db.getEffectiveDuties(range.from,range.to):[])
    const {coverage}=totals
    const metrics:Record<string,Record<string,number>>={
      'Gate & Access':{'Admitted visitor entries':totals.visits.length,'Vehicle entries':totals.vehicleEntries},
      'Security Incidents':{'Incidents recorded':totals.incidents.length,'Current open cases from this period':totals.openIncidents,'Current resolved cases from this period':totals.resolvedIncidents},
      'Lost & Found':{'Item reports':totals.items.length,'Reports with possible matches':totals.possibleMatches,'Currently marked returned':totals.returnedItems},
      'Security Personnel':{'Finalized duty slots':coverage.slots,'Assigned duty windows':coverage.assigned,'Vacant duty windows':coverage.vacant,'Distinct assigned personnel':coverage.personnel},
    }
    setCommitted(copySettings(settings))
    setDialog({stage:'preview',snapshot:{...range,period:settings.period,coverageUnavailable:db.finalizedUnavailable,sections:effective.map(name=>({name,metrics:
      Object.entries(metrics[name]).map(([label,value])=>({label,value}))}))}})
  }
  useEffect(()=>{
    if(!printing||!preview)return
    const finish=()=>{printed.current=false;setPrinting(false)}
    window.addEventListener('afterprint',finish)
    const frame=requestAnimationFrame(()=>{
      if(!mayPrint()){finish();return}
      if(!printed.current){printed.current=true;window.print()}
    })
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('afterprint',finish)}
  },[printing,preview,mayPrint])

  return <><DashboardContext/><Heading title="Security Reports" subtitle="Prepare aggregate operational summary reports for review or printing"/><Tabs rows={reportsAnalyticsTabs.filter(tab=>canAccessPath(db.currentUser,tab.to))}/>
    <Panel title="Prepare Security Report">
      <div className="report-settings">
        <SettingsFields settings={committed} change={patch=>setCommitted({...committed,...patch})}/>
        {range?<p className="muted">Covered dates: <strong>{rangeLabel(range)}</strong> · Asia/Manila</p>:<p className="error-text" role="alert">{dateError}</p>}
        {effective.length===0?<p className="error-text" role="alert">Choose at least one module in Export Settings.</p>:
          effective.length<modules.length&&<p className="muted">Included: {effective.join(', ')}</p>}
        <div className="report-actions">
          <button className="primary" disabled={!range||!effective.length} onClick={event=>{
            opener.current=event.currentTarget;openPreview(committed)
          }}>Preview Report</button>
          <button className="outline" onClick={event=>{
            opener.current=event.currentTarget;setDialog({stage:'generate',draft:copySettings(committed)})
          }}>Export Settings</button>
        </div>
      </div>
    </Panel>
    {draft&&<Modal title="Export Settings" close={close}>{dismiss=><>
      <SettingsFields settings={draft} change={patch=>setDialog({stage:'generate',draft:{...draft,...patch}})}/>
      {!reportRange(draft)&&<p className="error-text" role="alert">{dateError}</p>}
      <h3 id="report-source-modules">Include source-module summaries</h3>
      <div className="checks" role="group" aria-labelledby="report-source-modules" aria-describedby={!includedModules(draft).length?'report-source-error':undefined}>
        {modules.map(module=><label key={module}><input type="checkbox" checked={draft.included.includes(module)} onChange={event=>
          setDialog({stage:'generate',draft:{...draft,included:event.target.checked?[...draft.included,module]:draft.included.filter(value=>value!==module)}})
        }/>{module}</label>)}
      </div>
      {!includedModules(draft).length&&<p className="error-text" id="report-source-error" role="alert">Select at least one included module for this scope.</p>}
      <Footer close={dismiss}><button className="outline" disabled={!reportRange(draft)||!includedModules(draft).length} onClick={()=>openPreview(draft)}>Preview Report</button></Footer>
    </>}</Modal>}
    {preview&&<Modal title="Security Operations Report Preview" close={close}>{dismiss=><>
      <ReportSheet report={preview}/>
      <footer><button className="outline" onClick={dismiss}>Close</button>
        <button className="primary" disabled={printing} onClick={()=>{if(mayPrint())setPrinting(true)}}>Print / Save as PDF</button></footer>
    </>}</Modal>}
    {preview&&printing&&createPortal(<div className="operational-report-print-root"><ReportSheet report={preview}/></div>,document.body)}
  </>
}
