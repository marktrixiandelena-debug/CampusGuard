import type { ReactNode } from 'react'
import type { InitialIncidentFacts } from '../../data/data'
import { Field } from '../../shared/ui/ui'
import { incidentTypes } from './incident-data'

export function IncidentFields({facts,situation,attribution}:{facts?:InitialIncidentFacts;situation?:ReactNode;attribution?:ReactNode}){
  const people=<Field label="People Involved"><input name="people" defaultValue={facts?.people} placeholder="e.g., Student A (reporter), Student B (involved)"/></Field>
  const notes=<>
    <div className="form-grid">
      <Field label="Initial Observations"><textarea name="observations" defaultValue={facts?.observations} placeholder="Observations at the scene..."/></Field>
      <Field label="Initial Actions Taken"><textarea name="actions" defaultValue={facts?.actions} placeholder="Immediate actions taken..."/></Field>
    </div>
    <Field label="Evidence (if applicable)"><input name="evidence" defaultValue={facts?.evidence} placeholder="CCTV footage, written statements, photographs..."/></Field>
  </>
  return <>
    <div className={situation?'form-grid':undefined}>
      <Field label="Incident Type"><select name="type" defaultValue={facts?.type??''}>
        <option value="">Uncategorized</option>
        {facts?.type&&!incidentTypes.includes(facts.type)&&<option>{facts.type}</option>}
        {incidentTypes.map(type=><option key={type}>{type}</option>)}
      </select></Field>
      {situation}
    </div>
    <Field label="Occurrence Date / Time (Asia/Manila)"><input name="datetime" type="datetime-local" defaultValue={facts?.date?`${facts.date}T${facts.time}`:undefined}/></Field>
    <Field label="Location *"><input name="location" defaultValue={facts?.location} required placeholder="e.g., College of Law – 2nd Floor Hallway"/></Field>
    {people}
    {attribution}
    <Field label="What Happened *"><textarea name="description" required defaultValue={facts?.description} placeholder="Describe what happened in detail..."/></Field>
    {notes}
  </>
}
