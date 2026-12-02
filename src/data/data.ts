export const TODAY = '2026-10-19'
export type VisitorAssignment = { post:string; date:string; start:string; end:string; personIds:string[] }
export type OperationalAttribution = Readonly<{
  accountId:string; personId:string; name:string; at:string
  duty?:Readonly<{scheduleId:string;number:number;description:string;post?:string;date:string;endDate:string;start:string;end:string;reassignmentId?:string}>
}>
export type Visit = { id: string; name: string; identification: string; date: string; time: string; gate: string; purpose: string; vehicle: string; pass: string; status: string; outcome: string; profileId?:string; entryAt?:string; entryGuardId?:string; entryActorId?:string; entryAssignment?:VisitorAssignment; entryAttribution?:OperationalAttribution; exitAt?:string; exitGate?:string; exitGuardId?:string; exitActorId?:string; exitAssignment?:VisitorAssignment; exitAttribution?:OperationalAttribution; idDeposited?:boolean; idReturned?:boolean }
export type InitialIncidentFacts = { type: string; date: string; time: string; location: string; people: string; description: string; observations: string; actions: string; evidence: string; photo?: string }
export type IncidentSubmission = { authorPersonId: string; reporterName: string; submittedAt: string; facts: Readonly<InitialIncidentFacts>; attribution?:OperationalAttribution }
export type IncidentStatus = 'Open' | 'Resolved'
export type Incident = InitialIncidentFacts & { id: string; personnel: string; reporter: string; status: IncidentStatus; reportStatus: string; initialSubmission?: IncidentSubmission; legacyStatus?: 'Being Monitored' }
export type StoredIncident = Omit<Incident,'status'> & {status:IncidentStatus|'Being Monitored'}
export type ItemAction = { actorId: string; actorName: string; at: string }
export type ItemStatus = "Unresolved" | "Recovered" | "In Custody" | "Returned"
export type Item = { id: string; name: string; category: string; location: string; date: string; time: string; type: string; status: ItemStatus; reporterType: string; reporter: string; contact: string; description: string; photo?: string; brand?: string; model?: string; color?: string; eventAt?: string; academicDetails?: string; recordedBy?: ItemAction; dismissedMatches?: string[]; recovery?: ItemAction; matchedId?: string; ownershipVerified?: boolean; claimant?: string; evidence?: string; recipient?: string; releaseLocation?: string; verification?: ItemAction & { idType: string }; release?: ItemAction; history?: string[] }
export const personnelDesignations = ['SP', 'SPO', 'LSP'] as const
export const personnelResponsibilities = ['Detachment Commander', 'Security Head'] as const
export type PersonnelDesignation = typeof personnelDesignations[number]
export type PersonnelResponsibility = typeof personnelResponsibilities[number]
export type LegacyPersonnelDesignation = 'LSPO'
export type LegacyPersonnelResponsibility = 'Agency Area Supervisor'
export type Person = { id: string; uncId: string; name: string; position?: string; status: string; contact: string; photo?: string; designation?: PersonnelDesignation | LegacyPersonnelDesignation; organizationalResponsibility?: PersonnelResponsibility | LegacyPersonnelResponsibility }
export type Assignment = { id: string; personId: string; location: string; date: string; start: string; end: string }
export type ActivityTarget = {kind:'items'|'incidents'|'formal'|'schedule'|'reassignment';id:string}
export type Activity = { id: string; date: string; time?: string; at?:string; event: string; detail: string; actor: string; actorId?: string; personId?: string; target?:ActivityTarget }
export const locations = ['UNC Arch / Entrance', 'E-Library', 'JH Building', 'UNC Sports Palace']
export function periodMatches(date:string,period:string,customStart=TODAY,customEnd=TODAY){
  if(period==='All')return true
  if(period==='Custom')return date>=customStart&&date<=customEnd
  if(period==='Month'||period==='Monthly')return date.startsWith(TODAY.slice(0,7))
  if(period==='Year'||period==='Yearly')return date.startsWith('2026')
  if(period==='Week'||period==='Weekly')return date>='2026-10-19'&&date<='2026-10-25'
  return date===TODAY
}
export function dateLabel(date:string){return new Date(`${date}T12:00:00`).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}
export function overlaps(rows:Assignment[]){return rows.some((a,i)=>rows.some((b,j)=>i!==j&&a.personId===b.personId&&a.date===b.date&&a.start<b.end&&b.start<a.end))}

