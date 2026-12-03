import type { Activity, Assignment, Incident, Item, Person, Visit } from '../data/data'
import type { MockAccount } from '../features/auth/auth-data'
import { demoAccountIds, headAccountId, headPersonId } from '../features/auth/auth-data'
import type { IncidentCases } from '../features/incidents/incident-workflow'
import { snapshotWeeklySchedule } from '../features/personnel/weekly-draft'
import type { WeeklyDraft } from '../features/personnel/weekly-draft'
import { weeklyDuties } from '../features/personnel/weekly-duty-template'
import { shiftReportDate } from '../features/reporting/reporting'
import type { VisitorProfile } from '../features/visitors/visitor-data'
import { campusDateTime } from '../features/visitors/visitor-data'

function manilaIso(date:string,time:string){
  return new Date(`${date}T${time.length===5?time+':00':time}+08:00`).toISOString()
}

function buildFinalizedSchedule(
  id:string,start:string,end:string,
  assignmentsBySlot:Record<number,{id:string;name:string}>,
  actor:{accountId:string;personId:string;name:string},
  savedDate:string,
):WeeklyDraft{
  const at=manilaIso(savedDate,'08:15:00')
  const duties=weeklyDuties.map(duty=>({...duty,...(assignmentsBySlot[duty.number]?{personnel:assignmentsBySlot[duty.number]}:{})}))
  const record:WeeklyDraft={id,start,end,updatedAt:at,status:'Finalized',revision:2,duties}
  const snapshot=snapshotWeeklySchedule(record)!
  return {...record,finalization:{revision:2,at,actor,snapshot}}
}

function buildDraftSchedule(
  id:string,start:string,end:string,
  assignmentsBySlot:Record<number,{id:string;name:string}>,
  savedDate:string,
):WeeklyDraft{
  const at=manilaIso(savedDate,'14:30:00')
  const duties=weeklyDuties.map(duty=>({...duty,...(assignmentsBySlot[duty.number]?{personnel:assignmentsBySlot[duty.number]}:{})}))
  return {id,start,end,updatedAt:at,status:'Draft',revision:1,duties}
}

export function createDemoRecords(headPerson:Person,headAccount:MockAccount){
  const today=campusDateTime().date
  const d=(offset:number)=>shiftReportDate(today,offset)
  const headStamp={accountId:headAccount.id,personId:headPerson.id,name:headPerson.name}

  const people:Person[]=[
    {...headPerson,contact:'0917 412 8801',organizationalResponsibility:'Security Head'},
    {id:'PERSON-DEMO-OFFICER',uncId:'00-00991',name:'Ramon Villareal',status:'Active',contact:'0917 412 8802',designation:'SPO',organizationalResponsibility:'Detachment Commander'},
    {id:'PERSON-DEMO-GUARD',uncId:'00-00992',name:'Paolo Mendoza',status:'Active',contact:'0917 412 8803',designation:'SP'},
    {id:'PERSON-DEMO-04',uncId:'00-00993',name:'Marisol Dizon',status:'Active',contact:'0917 412 8804',designation:'LSP'},
    {id:'PERSON-DEMO-05',uncId:'00-00994',name:'Ernesto Magbanua',status:'Active',contact:'0917 412 8805',designation:'SP'},
    {id:'PERSON-DEMO-06',uncId:'00-00995',name:'Clarissa Ocampo',status:'Active',contact:'0917 412 8806',designation:'LSP'},
    {id:'PERSON-DEMO-07',uncId:'00-00996',name:'Danilo Soriano',status:'Active',contact:'0917 412 8807',designation:'SP'},
    {id:'PERSON-DEMO-08',uncId:'00-00997',name:'Lourdes Panganiban',status:'Active',contact:'0917 412 8808',designation:'SPO'},
    {id:'PERSON-DEMO-09',uncId:'00-00998',name:'Nestor Aquino',status:'Active',contact:'0917 412 8809',designation:'SP'},
    {id:'PERSON-DEMO-10',uncId:'00-00999',name:'Teresita Villanueva',status:'Active',contact:'0917 412 8810',designation:'SP'},
    {id:'PERSON-DEMO-11',uncId:'00-01000',name:'Rogelio Castillo',status:'Active',contact:'0917 412 8811',designation:'SP'},
    {id:'PERSON-DEMO-12',uncId:'00-01001',name:'Arturo Navarro',status:'Inactive',contact:'0917 412 8812',designation:'SP'},
  ]

  const byId=(id:string)=>{
    const p=people.find(row=>row.id===id)!
    return {id:p.id,name:p.name}
  }

  const accounts:MockAccount[]=[
    headAccount,
    {id:demoAccountIds['Detachment Officer'],role:'Detachment Officer',personId:'PERSON-DEMO-OFFICER',credential:'FictionalDemoOfficer!',enabled:true,gates:[],prepareFormalReport:true},
    {id:demoAccountIds['Security Guard'],role:'Security Guard',personId:'PERSON-DEMO-GUARD',credential:'098765',enabled:true,gates:[],prepareFormalReport:false},
    {id:'ACCOUNT-DEMO-04',role:'Security Guard',personId:'PERSON-DEMO-04',credential:'112233',enabled:true,gates:[],prepareFormalReport:false},
    {id:'ACCOUNT-DEMO-05',role:'Security Guard',personId:'PERSON-DEMO-05',credential:'223344',enabled:true,gates:[],prepareFormalReport:false},
    {id:'ACCOUNT-DEMO-06',role:'Security Guard',personId:'PERSON-DEMO-06',credential:'334455',enabled:true,gates:[],prepareFormalReport:false},
    {id:'ACCOUNT-DEMO-07',role:'Security Guard',personId:'PERSON-DEMO-07',credential:'445566',enabled:false,gates:[],prepareFormalReport:false},
  ]

  const currentWeekSlots:Record<number,{id:string;name:string}>={
    1:byId('PERSON-DEMO-OFFICER'),
    2:byId('PERSON-DEMO-04'),
    3:byId('PERSON-DEMO-GUARD'),
    4:byId('PERSON-DEMO-GUARD'),
    5:byId('PERSON-DEMO-05'),
    6:byId('PERSON-DEMO-09'),
    7:byId('PERSON-DEMO-10'),
    8:byId('PERSON-DEMO-11'),
    9:byId('PERSON-DEMO-06'),
    10:byId('PERSON-DEMO-08'),
    11:byId('PERSON-DEMO-09'),
    12:byId('PERSON-DEMO-10'),
    13:byId('PERSON-DEMO-11'),
    14:byId('PERSON-DEMO-05'),
    15:byId('PERSON-DEMO-08'),
    16:byId('PERSON-DEMO-11'),
    17:byId('PERSON-DEMO-04'),
    18:byId('PERSON-DEMO-06'),
    19:byId('PERSON-DEMO-05'),
  }

  const prevWeekSlots:Record<number,{id:string;name:string}>={
    ...currentWeekSlots,
    20:byId('PERSON-DEMO-09'),
    21:byId('PERSON-DEMO-10'),
  }

  const nextWeekSlots:Record<number,{id:string;name:string}>={
    1:byId('PERSON-DEMO-OFFICER'),
    2:byId('PERSON-DEMO-04'),
    3:byId('PERSON-DEMO-GUARD'),
    4:byId('PERSON-DEMO-05'),
    5:byId('PERSON-DEMO-09'),
    9:byId('PERSON-DEMO-06'),
    10:byId('PERSON-DEMO-08'),
    11:byId('PERSON-DEMO-11'),
    12:byId('PERSON-DEMO-10'),
    15:byId('PERSON-DEMO-08'),
    16:byId('PERSON-DEMO-11'),
    17:byId('PERSON-DEMO-04'),
    18:byId('PERSON-DEMO-06'),
    19:byId('PERSON-DEMO-05'),
  }

  const weeklyDrafts:WeeklyDraft[]=[
    buildFinalizedSchedule('SCHED-2026-CURR',d(-2),d(3),currentWeekSlots,headStamp,d(-3)),
    buildFinalizedSchedule('SCHED-2026-PREV',d(-9),d(-4),prevWeekSlots,headStamp,d(-10)),
    buildDraftSchedule('SCHED-2026-NEXT',d(5),d(10),nextWeekSlots,today),
  ]

  const visitorProfiles:VisitorProfile[]=[
    {id:'VPROF-01',fullName:'Ma. Luisa Fernandez'},
    {id:'VPROF-02',fullName:'Engr. Roberto De Leon'},
    {id:'VPROF-03',fullName:'Atty. Carmen Salcedo'},
    {id:'VPROF-04',fullName:'Jonathan Reyes'},
    {id:'VPROF-05',fullName:'Dr. Evelyn Cruz'},
    {id:'VPROF-06',fullName:'Katrina Bautista'},
  ]

  const guardActorId=demoAccountIds['Security Guard']
  const guardPersonId='PERSON-DEMO-GUARD'
  const mkVisit=(
    num:number,name:string,identification:string,date:string,time:string,gate:string,
    purpose:string,vehicle:string,status:'Inside'|'Exited',
    opts?:{exitTime?:string;profileId?:string;idDeposited?:boolean;idReturned?:boolean},
  ):Visit=>{
    const id=`VIS-2026-${String(num).padStart(4,'0')}`
    const pass=`VP-${String(100+num)}`
    const entryAt=manilaIso(date,time)
    const exitAt=status==='Exited'&&opts?.exitTime?manilaIso(date,opts.exitTime):undefined
    return {
      id,name,identification,date,time,gate,purpose,vehicle,pass,
      status,
      outcome:'Entered',
      profileId:opts?.profileId,
      entryAt,
      entryGuardId:guardPersonId,
      entryActorId:guardActorId,
      ...(exitAt?{exitAt,exitGate:gate,exitGuardId:guardPersonId,exitActorId:guardActorId}:{}),
      idDeposited:opts?.idDeposited,
      idReturned:opts?.idReturned,
    }
  }

  const visits:Visit[]=[
    // Today — 3 Inside at Gate 1, 1 Inside at Gate 2, 4 Exited
    mkVisit(301,'Ma. Luisa Fernandez','UMID Card',today,'08:25','Gate 1 (Main)','Parent / Guardian','No','Inside',{profileId:'VPROF-01',idDeposited:true,idReturned:false}),
    mkVisit(302,'Engr. Roberto De Leon','PRC License',today,'09:10','Gate 1 (Main)','Contractor / Maintenance','Pickup · NGA 4821','Inside',{profileId:'VPROF-02',idDeposited:true,idReturned:false}),
    mkVisit(303,'Atty. Carmen Salcedo','IBP ID',today,'10:05','Gate 1 (Main)','Official Business','Sedan · EAB 1934','Inside',{profileId:'VPROF-03',idDeposited:false,idReturned:false}),
    mkVisit(304,'Jonathan Reyes','Driver License',today,'11:15','Gate 2 (Side)','Delivery / Courier','Van · EAX 7023','Inside',{profileId:'VPROF-04',idDeposited:true,idReturned:false}),
    mkVisit(305,'Grace Evangelista','PhilSys ID',today,'07:50','Gate 1 (Main)','Registrar / Records','No','Exited',{exitTime:'09:15',idDeposited:true,idReturned:true}),
    mkVisit(306,'Mark Anthony Lim','Driver License',today,'08:10','Gate 2 (Side)','Delivery / Courier','Motorcycle','Exited',{exitTime:'08:45',idDeposited:true,idReturned:true}),
    mkVisit(307,'Shirley Tan','Passport',today,'09:40','Gate 1 (Main)','Alumni Transaction','Sedan · EBC 3102','Exited',{exitTime:'11:05',idDeposited:true,idReturned:true}),
    mkVisit(308,'Noel Pascual','Company ID',today,'10:30','Gate 1 (Main)','Campus Tour / Inquiry','No','Exited',{exitTime:'11:45',idDeposited:false,idReturned:false}),
    // Past 14 days — realistic distribution for Analytics trends & Reports
    mkVisit(290,'Dr. Evelyn Cruz','PRC License',d(-1),'08:30','Gate 1 (Main)','Official Business','Sedan · EAB 5512','Exited',{exitTime:'11:20',profileId:'VPROF-05',idDeposited:true,idReturned:true}),
    mkVisit(291,'Jomar Alcantara','Company ID',d(-1),'09:45','Gate 2 (Side)','Delivery / Courier','Van · EAX 1140','Exited',{exitTime:'10:35',idDeposited:true,idReturned:true}),
    mkVisit(292,'Patricia Morales','UMID Card',d(-1),'13:15','Gate 1 (Main)','Registrar / Records','No','Exited',{exitTime:'14:40',idDeposited:true,idReturned:true}),
    mkVisit(293,'Bernardino Ramos','Senior Citizen ID',d(-1),'14:10','Gate 1 (Main)','Parent / Guardian','No','Exited',{exitTime:'15:30',idDeposited:false,idReturned:false}),
    mkVisit(294,'Katrina Bautista','PhilSys ID',d(-2),'09:05','Gate 1 (Main)','Alumni Transaction','No','Exited',{exitTime:'10:50',profileId:'VPROF-06',idDeposited:true,idReturned:true}),
    mkVisit(295,'Vincent Tolentino','Driver License',d(-2),'10:20','Gate 2 (Side)','Contractor / Maintenance','Pickup · EBB 6021','Exited',{exitTime:'15:10',idDeposited:true,idReturned:true}),
    mkVisit(296,'Rowena Mercado','Voter ID',d(-2),'13:40','Gate 1 (Main)','Parent / Guardian','No','Exited',{exitTime:'14:55',idDeposited:true,idReturned:true}),
    mkVisit(297,'Liza Concepcion','Company ID',d(-3),'08:50','Gate 1 (Main)','Official Business','No','Exited',{exitTime:'11:15',idDeposited:true,idReturned:true}),
    mkVisit(298,'Ferdinand Salazar','Driver License',d(-3),'11:05','Gate 2 (Side)','Delivery / Courier','Truck · EAA 8890','Exited',{exitTime:'12:15',idDeposited:true,idReturned:true}),
    mkVisit(299,'Corazon Beltran','UMID Card',d(-4),'09:30','Gate 1 (Main)','Registrar / Records','No','Exited',{exitTime:'10:45',idDeposited:true,idReturned:true}),
    mkVisit(300,'Hector Aguilar','PRC License',d(-4),'13:20','Gate 1 (Main)','Official Business','Sedan · EBC 4418','Exited',{exitTime:'16:00',idDeposited:true,idReturned:true}),
    mkVisit(281,'Ma. Luisa Fernandez','UMID Card',d(-5),'08:45','Gate 1 (Main)','Parent / Guardian','No','Exited',{exitTime:'10:00',profileId:'VPROF-01',idDeposited:true,idReturned:true}),
    mkVisit(282,'Dennis Pangilinan','Company ID',d(-5),'14:00','Gate 2 (Side)','Delivery / Courier','Van · EAX 3321','Exited',{exitTime:'14:50',idDeposited:true,idReturned:true}),
    mkVisit(283,'Eleanor Dimaculangan','PhilSys ID',d(-6),'09:15','Gate 1 (Main)','Campus Tour / Inquiry','No','Exited',{exitTime:'11:00',idDeposited:true,idReturned:true}),
    mkVisit(284,'Engr. Roberto De Leon','PRC License',d(-7),'08:20','Gate 1 (Main)','Contractor / Maintenance','Pickup · NGA 4821','Exited',{exitTime:'16:30',profileId:'VPROF-02',idDeposited:true,idReturned:true}),
    mkVisit(285,'Marites Buenaventura','UMID Card',d(-8),'10:10','Gate 1 (Main)','Registrar / Records','No','Exited',{exitTime:'11:40',idDeposited:true,idReturned:true}),
    mkVisit(286,'Atty. Carmen Salcedo','IBP ID',d(-9),'10:05','Gate 1 (Main)','Official Business','Sedan · EAB 1934','Exited',{exitTime:'12:30',profileId:'VPROF-03',idDeposited:false,idReturned:false}),
    mkVisit(287,'Cesar Manalo','Driver License',d(-11),'09:00','Gate 2 (Side)','Delivery / Courier','Van · EAA 5120','Exited',{exitTime:'09:50',idDeposited:true,idReturned:true}),
    mkVisit(288,'Imelda Macapagal','Senior Citizen ID',d(-13),'13:30','Gate 1 (Main)','Alumni Transaction','No','Exited',{exitTime:'15:00',idDeposited:true,idReturned:true}),
  ]

  const inc101At=manilaIso(today,'08:40')
  const inc102At=manilaIso(d(-1),'14:20')
  const inc103At=manilaIso(d(-2),'10:45')
  const inc098At=manilaIso(d(-4),'16:15')
  const inc097At=manilaIso(d(-6),'13:05')
  const inc096At=manilaIso(d(-8),'18:30')
  const inc095At=manilaIso(d(-11),'11:50')

  const incidents:Incident[]=[
    {
      id:'INC-2026-101',type:'Parking-Related',date:today,time:'08:35',location:'UNC Arch / Gate 1 Main Entrance',
      people:'Delivery van driver (plate EAX 7023)',
      description:'A delivery van parked across the pedestrian entry lane near the UNC Arch during morning arrival, briefly obstructing student foot traffic. Assigned gate personnel approached the driver and directed the vehicle to the designated loading bay.',
      observations:'Pedestrian congestion cleared within five minutes after relocation.',
      actions:'Directed driver to loading area and reminded courier of campus drop-off rules.',
      evidence:'Gate 1 logbook entry recorded.',
      personnel:'PERSON-DEMO-GUARD',reporter:'Paolo Mendoza',status:'Open',reportStatus:'Draft',
      initialSubmission:{
        authorPersonId:'PERSON-DEMO-GUARD',reporterName:'Paolo Mendoza',submittedAt:inc101At,
        facts:{
          type:'',date:'',time:'',location:'UNC Arch / Gate 1 Main Entrance',people:'',
          description:'A delivery van parked across the pedestrian entry lane near the UNC Arch during morning arrival, briefly obstructing student foot traffic. Assigned gate personnel approached the driver and directed the vehicle to the designated loading bay.',
          observations:'',actions:'',evidence:'',
        },
      },
    },
    {
      id:'INC-2026-102',type:'Protection-Related',date:d(-1),time:'14:15',location:'E-Library Second Floor',
      people:'Library staff on duty and student owner',
      description:'An unattended navy backpack was reported beside the second-floor reading tables. Security personnel cordoned the table, verified with library staff, and safely returned the bag after the student owner presented a valid UNC ID.',
      observations:'No hazardous contents observed; student had stepped out for a brief consultation.',
      actions:'Secured area, verified ownership with library staff, and logged verbal reminder.',
      evidence:'Library log reference LIB-1102.',
      personnel:'PERSON-DEMO-GUARD',reporter:'Paolo Mendoza',status:'Open',reportStatus:'Draft',
      initialSubmission:{
        authorPersonId:'PERSON-DEMO-GUARD',reporterName:'Paolo Mendoza',submittedAt:inc102At,
        facts:{
          type:'',date:'',time:'',location:'E-Library Second Floor',people:'',
          description:'An unattended navy backpack was reported beside the second-floor reading tables. Security personnel cordoned the table, verified with library staff, and safely returned the bag after the student owner presented a valid UNC ID.',
          observations:'',actions:'',evidence:'',
        },
      },
    },
    {
      id:'INC-2026-103',type:'Disturbance',date:d(-2),time:'10:40',location:'JH Building Ground Floor',
      people:'Two visitors in Registrar queue',
      description:'A brief verbal disagreement occurred between two visitors regarding queue order outside the Registrar window. Responding security personnel intervened calmly, separated both parties, and coordinated with office staff to resume orderly service.',
      observations:'No physical contact or property damage occurred.',
      actions:'De-escalated disagreement and remained stationed nearby until queue cleared.',
      evidence:'Registrar desk witness confirmation.',
      personnel:'PERSON-DEMO-04',reporter:'Marisol Dizon',status:'Open',reportStatus:'Submitted',
      initialSubmission:{
        authorPersonId:'PERSON-DEMO-04',reporterName:'Marisol Dizon',submittedAt:inc103At,
        facts:{
          type:'',date:'',time:'',location:'JH Building Ground Floor',people:'',
          description:'A brief verbal disagreement occurred between two visitors regarding queue order outside the Registrar window. Responding security personnel intervened calmly, separated both parties, and coordinated with office staff to resume orderly service.',
          observations:'',actions:'',evidence:'',
        },
      },
    },
    {
      id:'INC-2026-098',type:'Unauthorized Access',date:d(-4),time:'16:10',location:'Gate 2 (Side) Pedestrian Lane',
      people:'Unregistered non-student visitor',
      description:'An individual attempted to enter through Gate 2 without presenting a valid school or government-issued identification card. Gate personnel politely denied entry, explained visitor registration procedures, and escorted the individual back outside the perimeter.',
      observations:'Individual complied without resistance after procedures were explained.',
      actions:'Denied entry, recorded gate log, and notified Detachment Commander.',
      evidence:'Gate 2 CCTV clip timestamp 16:09–16:14.',
      personnel:'PERSON-DEMO-08',reporter:'Lourdes Panganiban',status:'Resolved',reportStatus:'Finalized',
      initialSubmission:{
        authorPersonId:'PERSON-DEMO-08',reporterName:'Lourdes Panganiban',submittedAt:inc098At,
        facts:{
          type:'',date:'',time:'',location:'Gate 2 (Side) Pedestrian Lane',people:'',
          description:'An individual attempted to enter through Gate 2 without presenting a valid school or government-issued identification card. Gate personnel politely denied entry, explained visitor registration procedures, and escorted the individual back outside the perimeter.',
          observations:'',actions:'',evidence:'',
        },
      },
    },
    {
      id:'INC-2026-097',type:'Parking-Related',date:d(-6),time:'13:00',location:'UNC Sports Palace Driveway',
      people:'Event service vehicle',
      description:'A service vehicle remained parked along the fire exit lane behind the UNC Sports Palace during afternoon intramural preparations. Roving personnel contacted the event coordinator and cleared the lane.',
      observations:'Fire lane remained clear for the remainder of the afternoon.',
      actions:'Issued verbal advisory and verified relocation to south parking.',
      evidence:'Roving patrol log.',
      personnel:'PERSON-DEMO-10',reporter:'Teresita Villanueva',status:'Resolved',reportStatus:'Draft',
      initialSubmission:{
        authorPersonId:'PERSON-DEMO-10',reporterName:'Teresita Villanueva',submittedAt:inc097At,
        facts:{
          type:'',date:'',time:'',location:'UNC Sports Palace Driveway',people:'',
          description:'A service vehicle remained parked along the fire exit lane behind the UNC Sports Palace during afternoon intramural preparations. Roving personnel contacted the event coordinator and cleared the lane.',
          observations:'',actions:'',evidence:'',
        },
      },
    },
    {
      id:'INC-2026-096',type:'Protection-Related',date:d(-8),time:'18:25',location:'Main Quadrangle Pathway',
      people:'Evening class students',
      description:'A pathway lamp near the Main Quadrangle walkway flickered out during evening dismissal, reducing visibility near the steps. Roving guards stationed a flashlight guide and reported the outage to Campus Facilities for bulb replacement.',
      observations:'Lighting was restored by Facilities the following morning.',
      actions:'Guided evening pedestrians and logged Facilities maintenance ticket.',
      evidence:'Maintenance request #FM-2026-419.',
      personnel:'PERSON-DEMO-05',reporter:'Ernesto Magbanua',status:'Resolved',reportStatus:'Draft',
      initialSubmission:{
        authorPersonId:'PERSON-DEMO-05',reporterName:'Ernesto Magbanua',submittedAt:inc096At,
        facts:{
          type:'',date:'',time:'',location:'Main Quadrangle Pathway',people:'',
          description:'A pathway lamp near the Main Quadrangle walkway flickered out during evening dismissal, reducing visibility near the steps. Roving guards stationed a flashlight guide and reported the outage to Campus Facilities for bulb replacement.',
          observations:'',actions:'',evidence:'',
        },
      },
    },
    {
      id:'INC-2026-095',type:'Suspected Theft',date:d(-11),time:'11:45',location:'Student Center Canteen',
      people:'Student complainant',
      description:'A student reported a missing black power bank left on a canteen table during lunch break. CCTV review confirmed another student mistook it for their own and returned it to the Security Office the same afternoon.',
      observations:'Item returned intact to the owner with signed acknowledgment.',
      actions:'Reviewed CCTV footage, coordinated return, and closed case.',
      evidence:'Canteen CCTV review note.',
      personnel:'PERSON-DEMO-11',reporter:'Rogelio Castillo',status:'Resolved',reportStatus:'Draft',
      initialSubmission:{
        authorPersonId:'PERSON-DEMO-11',reporterName:'Rogelio Castillo',submittedAt:inc095At,
        facts:{
          type:'',date:'',time:'',location:'Student Center Canteen',people:'',
          description:'A student reported a missing black power bank left on a canteen table during lunch break. CCTV review confirmed another student mistook it for their own and returned it to the Security Office the same afternoon.',
          observations:'',actions:'',evidence:'',
        },
      },
    },
  ]

  const officerStamp={accountId:demoAccountIds['Detachment Officer'],personId:'PERSON-DEMO-OFFICER',name:'Ramon Villareal'}
  const finalizedSnapshot={
    id:'RPT-2026-098',
    incidentId:'INC-2026-098',
    source:{
      kind:'Initial submission' as const,
      facts:incidents[3].initialSubmission!.facts,
      reporter:'Lourdes Panganiban',
      submittedAt:inc098At,
    },
    fields:{
      description:'On-duty Gate 2 personnel denied entry to an unregistered walk-in visitor who could not present valid identification.',
      observations:'The visitor cooperated calmly once campus entry policy was explained.',
      actions:'Entry denied per standard campus access protocol; incident logged and reported to the Detachment Commander.',
      evidence:'Gate 2 CCTV clip timestamp 16:09–16:14.',
    },
    document:{
      title:'Formal Incident Report',
      date:d(-4),
      subject:'Denied Unverified Entry at Gate 2 (Side)',
      narrativeHtml:'<p><strong>Summary of Incident</strong></p><p>At approximately 16:10, an unregistered individual attempted to enter the University of Nueva Caceres campus through the <em>Gate 2 (Side)</em> pedestrian entrance without presenting a valid school or government-issued ID.</p><p><strong>Response and Resolution</strong></p><p>Assigned security personnel politely explained the <u>Campus Visitor Verification Policy</u>, denied entry, and escorted the individual outside the perimeter. No disturbance occurred and normal gate operations resumed immediately.</p>',
    },
    preparedBy:officerStamp,
    createdAt:manilaIso(d(-4),'17:00'),
    updatedAt:manilaIso(d(-4),'17:20'),
  }

  const submittedSnapshot={
    id:'RPT-2026-103',
    incidentId:'INC-2026-103',
    source:{
      kind:'Initial submission' as const,
      facts:incidents[2].initialSubmission!.facts,
      reporter:'Marisol Dizon',
      submittedAt:inc103At,
    },
    fields:{
      description:'Brief verbal disagreement in the Registrar queue at JH Building Ground Floor, peacefully resolved by responding security personnel.',
      observations:'Both visitors calmed down within three minutes; no physical altercation.',
      actions:'Separated parties, coordinated with Registrar staff, and monitored queue until clear.',
      evidence:'Registrar desk witness confirmation.',
    },
    document:{
      title:'Formal Incident Report',
      date:d(-2),
      subject:'Queue Disagreement at JH Building Ground Floor',
      narrativeHtml:'<p>At approximately 10:40, responding security personnel addressed a brief verbal disagreement between two visitors outside the Registrar window at JH Building.</p><p>Personnel intervened calmly, restored queue order with Registrar staff, and confirmed no injuries or property damage occurred.</p>',
    },
    preparedBy:officerStamp,
    createdAt:manilaIso(d(-2),'13:10'),
    updatedAt:manilaIso(d(-2),'13:35'),
  }

  const incidentCases:IncidentCases={
    'INC-2026-101':{
      entries:[
        {id:'CASE-101-1',at:manilaIso(today,'08:50'),actor:headStamp,kind:'Follow-up',text:'Confirmed with Gate 1 that pedestrian lane is completely clear.',shared:true},
      ],
    },
    'INC-2026-102':{
      preparer:officerStamp,
      entries:[
        {id:'CASE-102-1',at:manilaIso(d(-1),'15:00'),actor:headStamp,kind:'Preparer assigned',text:'Assigned to Ramon Villareal'},
      ],
      report:{
        id:'RPT-2026-102',incidentId:'INC-2026-102',
        source:{kind:'Initial submission',facts:incidents[1].initialSubmission!.facts,reporter:'Paolo Mendoza',submittedAt:inc102At},
        fields:{description:incidents[1].description,observations:incidents[1].observations,actions:incidents[1].actions,evidence:incidents[1].evidence},
        document:{
          title:'Formal Incident Report',date:d(-1),subject:'Unattended Backpack at E-Library Second Floor',
          narrativeHtml:'<p>At approximately 14:15, security personnel responded to an unattended navy backpack near the E-Library second-floor reading tables.</p><p>The area was secured until the student owner returned and presented valid UNC identification.</p>',
        },
        preparedBy:officerStamp,createdAt:manilaIso(d(-1),'15:20'),updatedAt:manilaIso(d(-1),'15:40'),
        status:'Draft',revision:1,history:[],
      },
    },
    'INC-2026-103':{
      preparer:officerStamp,
      entries:[
        {id:'CASE-103-1',at:manilaIso(d(-2),'11:30'),actor:headStamp,kind:'Preparer assigned',text:'Assigned to Ramon Villareal'},
      ],
      report:{
        ...submittedSnapshot,
        status:'Submitted',revision:2,
        history:[{id:'REV-103-1',at:manilaIso(d(-2),'13:35'),actor:officerStamp,kind:'Submitted',snapshot:submittedSnapshot}],
      },
    },
    'INC-2026-098':{
      preparer:officerStamp,
      entries:[
        {id:'CASE-098-1',at:manilaIso(d(-4),'17:45'),actor:headStamp,kind:'Incident resolved',from:'Open',to:'Resolved'},
      ],
      report:{
        ...finalizedSnapshot,
        status:'Finalized',revision:3,
        history:[
          {id:'REV-098-1',at:manilaIso(d(-4),'17:20'),actor:officerStamp,kind:'Submitted',snapshot:finalizedSnapshot},
          {id:'REV-098-2',at:manilaIso(d(-4),'17:40'),actor:headStamp,kind:'Finalized',snapshot:finalizedSnapshot},
        ],
      },
    },
    'INC-2026-097':{
      entries:[{id:'CASE-097-1',at:manilaIso(d(-6),'14:10'),actor:headStamp,kind:'Incident resolved',from:'Open',to:'Resolved'}],
    },
    'INC-2026-096':{
      entries:[{id:'CASE-096-1',at:manilaIso(d(-7),'09:15'),actor:headStamp,kind:'Incident resolved',from:'Open',to:'Resolved'}],
    },
    'INC-2026-095':{
      entries:[{id:'CASE-095-1',at:manilaIso(d(-11),'16:00'),actor:headStamp,kind:'Incident resolved',from:'Open',to:'Resolved'}],
    },
  }

  const headItemAction=(date:string,time:string)=>({actorId:headAccountId,actorName:headPerson.name,at:manilaIso(date,time)})
  const officerItemAction=(date:string,time:string)=>({actorId:demoAccountIds['Detachment Officer'],actorName:'Ramon Villareal',at:manilaIso(date,time)})

  const items:Item[]=[
    // Unmatched Possible Match pair (automatically detected by matchReasons!)
    {
      id:'LF-2026-201',name:'Scientific Calculator',category:'Electronics',location:'E-Library',date:today,time:'09:20',
      type:'Lost',status:'Unresolved',reporterType:'Student',reporter:'Alfonso Perez',contact:'0917 801 2201',
      brand:'Casio',model:'fx-991EX',color:'Black',
      description:'Black Casio fx-991EX scientific calculator with blue name sticker on back cover, left at E-Library study table.',
      recordedBy:officerItemAction(today,'09:25'),
    },
    {
      id:'LF-2026-202',name:'Scientific Calculator',category:'Electronics',location:'E-Library',date:today,time:'10:05',
      type:'Found',status:'In Custody',reporterType:'Student',reporter:'Bianca Santos',contact:'0917 801 2202',
      brand:'Casio',model:'fx-991EX',color:'Black',
      description:'Found black Casio fx-991EX scientific calculator with blue sticker on the rear cover near E-Library reading area.',
      recordedBy:officerItemAction(today,'10:10'),
    },
    // Verified Found item ready for Physical Release
    {
      id:'LF-2026-203',name:'Leather Wallet',category:'Personal Belongings',location:'JH Building',date:d(-1),time:'13:45',
      type:'Found',status:'In Custody',reporterType:'Employee',reporter:'Prof. Danilo Cruz',contact:'0917 801 2203',
      brand:'Seiko',color:'Brown',
      description:'Brown bi-fold leather wallet containing student meal card and receipts, found on second-floor bench.',
      ownershipVerified:true,claimant:'Miguelito Torres',evidence:'Presented matching UNC Student ID and described exact contents.',
      verification:{...officerItemAction(d(-1),'15:20'),idType:'UNC Student ID'},
      recordedBy:headItemAction(d(-1),'13:50'),
    },
    // Additional Found items in custody
    {
      id:'LF-2026-204',name:'Insulated Tumbler',category:'Personal Belongings',location:'UNC Sports Palace',date:d(-2),time:'16:30',
      type:'Found',status:'In Custody',reporterType:'Security Personnel',reporter:'Teresita Villanueva',contact:'0917 412 8810',
      brand:'Aquaflask',color:'Navy Blue',
      description:'32oz navy blue insulated tumbler with silver carabiner on lid, left near bleachers.',
      recordedBy:officerItemAction(d(-2),'16:40'),
    },
    {
      id:'LF-2026-205',name:'Wireless Earbuds',category:'Electronics',location:'UNC Arch / Entrance',date:d(-3),time:'11:10',
      type:'Found',status:'In Custody',reporterType:'Security Personnel',reporter:'Paolo Mendoza',contact:'0917 412 8803',
      brand:'Anker',model:'Soundcore R50i',color:'White',
      description:'White wireless earbuds charging case found on the waiting shed bench near Gate 1.',
      recordedBy:headItemAction(d(-3),'11:20'),
    },
    // Additional Unresolved Lost items
    {
      id:'LF-2026-206',name:'USB Flash Drive',category:'Electronics',location:'JH Building',date:d(-2),time:'15:00',
      type:'Lost',status:'Unresolved',reporterType:'Student',reporter:'Camille Bautista',contact:'0917 801 2206',
      brand:'SanDisk',model:'Ultra Flair 64GB',color:'Silver',
      description:'Silver metal 64GB SanDisk flash drive with red string loop, misplaced in Computer Laboratory 2.',
      recordedBy:officerItemAction(d(-2),'15:15'),
    },
    {
      id:'LF-2026-207',name:'Prescription Eyeglasses',category:'Accessories',location:'E-Library',date:d(-4),time:'14:10',
      type:'Lost',status:'Unresolved',reporterType:'Student',reporter:'Rafael Gonzales',contact:'0917 801 2207',
      color:'Black',
      description:'Black rectangular eyeglasses inside a matte gray hard case, left near study carrels.',
      recordedBy:headItemAction(d(-4),'14:25'),
    },
    // Historical Returned / Recovered pair
    {
      id:'LF-2026-208',name:'Student ID and Lanyard',category:'Documents / IDs',location:'UNC Arch / Entrance',date:d(-6),time:'08:55',
      type:'Found',status:'Returned',reporterType:'Student',reporter:'Hannah Villanueva',contact:'0917 801 2208',
      color:'Navy Blue',matchedId:'LF-2026-209',
      description:'UNC Student ID in clear holder attached to official navy lanyard.',
      ownershipVerified:true,claimant:'Joshua Mercado',recipient:'Joshua Mercado',releaseLocation:'Security Office',
      verification:{...officerItemAction(d(-6),'10:30'),idType:'Registration Form'},
      release:headItemAction(d(-6),'10:45'),
      recordedBy:officerItemAction(d(-6),'09:05'),
    },
    {
      id:'LF-2026-209',name:'Student ID and Lanyard',category:'Documents / IDs',location:'UNC Arch / Entrance',date:d(-6),time:'09:40',
      type:'Lost',status:'Recovered',reporterType:'Student',reporter:'Joshua Mercado',contact:'0917 801 2209',
      color:'Navy Blue',matchedId:'LF-2026-208',
      description:'Lost UNC Student ID with navy university lanyard near main entrance walkway.',
      recovery:headItemAction(d(-6),'10:45'),
      recordedBy:officerItemAction(d(-6),'09:45'),
    },
    {
      id:'LF-2026-210',name:'Folding Umbrella',category:'Personal Belongings',location:'JH Building',date:d(-9),time:'17:05',
      type:'Found',status:'Returned',reporterType:'Employee',reporter:'Ma. Elena Torres',contact:'0917 801 2210',
      brand:'Fibrella',color:'Maroon',
      description:'Maroon compact folding umbrella left beside the ground-floor staircase.',
      ownershipVerified:true,claimant:'Gabriel Ramos',recipient:'Gabriel Ramos',releaseLocation:'Security Office',
      verification:{...headItemAction(d(-8),'09:15'),idType:'UNC Student ID'},
      release:headItemAction(d(-8),'09:20'),
      recordedBy:officerItemAction(d(-9),'17:15'),
    },
  ]

  const activities:Activity[]=[
    {id:'ACT-DEMO-01',date:today,time:'08:50:00',at:manilaIso(today,'08:50:00'),event:'Incident update added',detail:'INC-2026-101 · Gate 1 pedestrian lane cleared',actor:headPerson.name,actorId:headAccountId,personId:headPersonId,target:{kind:'incidents',id:'INC-2026-101'}},
    {id:'ACT-DEMO-02',date:today,time:'10:10:00',at:manilaIso(today,'10:10:00'),event:'Found item recorded',detail:'LF-2026-202 · Scientific Calculator at E-Library',actor:'Ramon Villareal',actorId:demoAccountIds['Detachment Officer'],personId:'PERSON-DEMO-OFFICER',target:{kind:'items',id:'LF-2026-202'}},
    {id:'ACT-DEMO-03',date:today,time:'14:30:00',at:manilaIso(today,'14:30:00'),event:'Weekly schedule draft saved',detail:'SCHED-2026-NEXT · Upcoming coverage draft prepared',actor:'Ramon Villareal',actorId:demoAccountIds['Detachment Officer'],personId:'PERSON-DEMO-OFFICER',target:{kind:'schedule',id:'SCHED-2026-NEXT'}},
    {id:'ACT-DEMO-04',date:d(-1),time:'15:40:00',at:manilaIso(d(-1),'15:40:00'),event:'Formal report draft saved',detail:'INC-2026-102 · E-Library Second Floor',actor:'Ramon Villareal',actorId:demoAccountIds['Detachment Officer'],personId:'PERSON-DEMO-OFFICER',target:{kind:'formal',id:'INC-2026-102'}},
    {id:'ACT-DEMO-05',date:d(-1),time:'15:20:00',at:manilaIso(d(-1),'15:20:00'),event:'Ownership verified',detail:'LF-2026-203 · Leather Wallet verified for Miguelito Torres',actor:'Ramon Villareal',actorId:demoAccountIds['Detachment Officer'],personId:'PERSON-DEMO-OFFICER',target:{kind:'items',id:'LF-2026-203'}},
    {id:'ACT-DEMO-06',date:d(-2),time:'13:35:00',at:manilaIso(d(-2),'13:35:00'),event:'Formal report submitted',detail:'INC-2026-103 · Submitted for Security Head review',actor:'Ramon Villareal',actorId:demoAccountIds['Detachment Officer'],personId:'PERSON-DEMO-OFFICER',target:{kind:'formal',id:'INC-2026-103'}},
    {id:'ACT-DEMO-07',date:d(-3),time:'08:15:00',at:manilaIso(d(-3),'08:15:00'),event:'Weekly schedule finalized',detail:'SCHED-2026-CURR · Current week roster finalized',actor:headPerson.name,actorId:headAccountId,personId:headPersonId,target:{kind:'schedule',id:'SCHED-2026-CURR'}},
    {id:'ACT-DEMO-08',date:d(-4),time:'17:40:00',at:manilaIso(d(-4),'17:40:00'),event:'Formal report finalized',detail:'INC-2026-098 · Denied Unverified Entry at Gate 2',actor:headPerson.name,actorId:headAccountId,personId:headPersonId,target:{kind:'formal',id:'INC-2026-098'}},
    {id:'ACT-DEMO-09',date:d(-6),time:'10:45:00',at:manilaIso(d(-6),'10:45:00'),event:'Physical item release recorded',detail:'LF-2026-208 · Student ID and Lanyard released to Joshua Mercado',actor:headPerson.name,actorId:headAccountId,personId:headPersonId,target:{kind:'items',id:'LF-2026-208'}},
    {id:'ACT-DEMO-10',date:d(-7),time:'09:15:00',at:manilaIso(d(-7),'09:15:00'),event:'Incident resolved',detail:'INC-2026-096 · Main Quadrangle Pathway lighting restored',actor:headPerson.name,actorId:headAccountId,personId:headPersonId,target:{kind:'incidents',id:'INC-2026-096'}},
    {id:'ACT-DEMO-11',date:d(-8),time:'09:20:00',at:manilaIso(d(-8),'09:20:00'),event:'Physical item release recorded',detail:'LF-2026-210 · Folding Umbrella released to Gabriel Ramos',actor:headPerson.name,actorId:headAccountId,personId:headPersonId,target:{kind:'items',id:'LF-2026-210'}},
    {id:'ACT-DEMO-12',date:d(-10),time:'08:15:00',at:manilaIso(d(-10),'08:15:00'),event:'Weekly schedule finalized',detail:'SCHED-2026-PREV · Previous week roster finalized',actor:headPerson.name,actorId:headAccountId,personId:headPersonId,target:{kind:'schedule',id:'SCHED-2026-PREV'}},
  ]

  return {
    people,
    accounts,
    weeklyDrafts,
    visitorProfiles,
    visits,
    incidents,
    incidentCases,
    items,
    activities,
    assignments:[] as Assignment[],
  }
}
