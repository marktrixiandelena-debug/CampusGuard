import type { Activity, Assignment, Incident, Item, Visit } from '../data/data'
import { bootstrapHead, demoAccountIds } from '../features/auth/auth-data'
import type { VisitorProfile } from '../features/visitors/visitor-data'

const demoMode=import.meta.env.MODE==='demo'
const head=bootstrapHead(demoMode
  ?{name:'Rosario Bautista',uncId:'00-00990',password:'FictionalDemoHead!'}
  :{name:import.meta.env.VITE_CAMPUSGUARD_HEAD_NAME,uncId:import.meta.env.VITE_CAMPUSGUARD_HEAD_UNC_ID,password:import.meta.env.VITE_CAMPUSGUARD_HEAD_PASSWORD})

const demoStaff=demoMode?[
  {role:'Detachment Officer',personId:'PERSON-DEMO-OFFICER',name:'Demo Detachment Officer',uncId:'00-00991',position:'Senior Security Personnel',credential:'FictionalDemoOfficer!'},
  {role:'Security Guard',personId:'PERSON-DEMO-GUARD',name:'Demo Security Guard',uncId:'00-00992',position:'Security Guard',credential:'098765'},
] as const:[]

export const initialRecords={
  demoMode,
  bootstrapStatus:head.status,
  visitorProfiles:[] as VisitorProfile[],
  visits:[] as Visit[],
  incidents:[] as Incident[],
  items:[] as Item[],
  people:[...head.people,...demoStaff.map(({personId,name,uncId,position})=>({id:personId,name,uncId,position,status:'Active',contact:''}))],
  assignments:[] as Assignment[],
  accounts:[...head.accounts,...demoStaff.map(({role,personId,credential})=>({id:demoAccountIds[role],role,personId,credential,enabled:true,gates:[],prepareFormalReport:false}))],
  activities:[] as Activity[],
}
