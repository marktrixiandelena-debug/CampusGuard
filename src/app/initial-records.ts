import type { Activity, Assignment, Incident, Item, Visit } from '../data/data'
import { bootstrapHead } from '../features/auth/auth-data'
import type { IncidentCases } from '../features/incidents/incident-workflow'
import type { WeeklyDraft } from '../features/personnel/weekly-draft'
import type { VisitorProfile } from '../features/visitors/visitor-data'
import { createDemoRecords } from './demo-records'

const demoMode=import.meta.env.MODE==='demo'
const head=bootstrapHead(demoMode
  ?{name:'Rosario Bautista',uncId:'00-00990',password:'FictionalDemoHead!'}
  :{name:import.meta.env.VITE_CAMPUSGUARD_HEAD_NAME,uncId:import.meta.env.VITE_CAMPUSGUARD_HEAD_UNC_ID,password:import.meta.env.VITE_CAMPUSGUARD_HEAD_PASSWORD})

const demo=demoMode&&head.status==='ready'?createDemoRecords(head.people[0],head.accounts[0]):null

export const initialRecords={
  demoMode,
  bootstrapStatus:head.status,
  visitorProfiles:demo?.visitorProfiles??([] as VisitorProfile[]),
  visits:demo?.visits??([] as Visit[]),
  incidents:demo?.incidents??([] as Incident[]),
  incidentCases:demo?.incidentCases??({} as IncidentCases),
  items:demo?.items??([] as Item[]),
  people:demo?.people??head.people,
  assignments:demo?.assignments??([] as Assignment[]),
  accounts:demo?.accounts??head.accounts,
  activities:demo?.activities??([] as Activity[]),
  weeklyDrafts:demo?.weeklyDrafts??([] as WeeklyDraft[]),
}
