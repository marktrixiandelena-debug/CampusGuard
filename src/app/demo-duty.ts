import type { Person } from '../data/data.ts'
import { snapshotWeeklySchedule } from '../features/personnel/weekly-draft.ts'
import type { WeeklyDraft } from '../features/personnel/weekly-draft.ts'
import { weeklyDuties } from '../features/personnel/weekly-duty-template.ts'

export function demoGateSchedule(date:string,personnel:Pick<Person,'id'|'name'>,actor:{accountId:string;personId:string;name:string}):WeeklyDraft{
  const at=new Date(`${date}T00:00:00+08:00`).toISOString()
  const duties=weeklyDuties.map(duty=>({...duty,...([3,11].includes(duty.number)?{personnel}:{})}))
  const record:WeeklyDraft={id:'DEMO-RFID-'+date,start:date,end:date,updatedAt:at,status:'Published',revision:2,duties}
  const snapshot=snapshotWeeklySchedule(record)
  return {...record,history:[
    {status:'Pending Approval',revision:1,at,actor,snapshot:structuredClone(snapshot)},
    {status:'Published',revision:2,at,actor,snapshot,acknowledgedVacancies:duties.filter(duty=>!duty.personnel).map(duty=>duty.number)},
  ]}
}
