import { initialRecords as sampleRecords } from './sample-records'

const visits=sampleRecords.visits.map(visit=>visit.id==='VIS-0001'?{...visit,profileId:'VP-001'}:
  visit.id==='VIS-0002'?{...visit,profileId:'VP-002'}:
  visit.id==='VIS-0003'?{...visit,exitGate:'Gate 2 (Side)',exitAt:`${visit.date}T03:00:00.000Z`}:visit)

export const initialRecords={...sampleRecords,visits,demoMode:false}
