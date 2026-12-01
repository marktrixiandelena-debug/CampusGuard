import { initialRecords as sampleRecords } from './sample-records'
import { demoAccountIds } from '../../src/features/auth/auth-data'
import type { MockAccount } from '../../src/features/auth/auth-data'

const officer:MockAccount={id:demoAccountIds['Detachment Officer'],personId:'SEC-003',role:'Detachment Officer',
  credential:'FixtureOfficer!',enabled:true,gates:[],prepareFormalReport:false}
export const initialRecords={...sampleRecords,accounts:[...sampleRecords.accounts,officer]}
