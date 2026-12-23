import {DEFAULT_SETTINGS,dayStart,addDays,MIN} from './scheduler.js'
import {seedTasks} from './curriculum.js'
export const STORAGE_KEY='flightdeck-planner-v1'
export const newState=()=>({version:1,tasks:seedTasks(),settings:structuredClone(DEFAULT_SETTINGS),busy:{manual:[],ics:[],google:[]},skipped:[],scheduled:[],pending:[],history:[],sync:{ics:null,google:null},googleClientId:'',calendarIds:'primary',demo:false})
export function demoState(now=Date.now()) {
  const s=newState(), start=dayStart(now)
  s.demo=true
  s.tasks[0].done=s.tasks[0].minutes
  s.tasks[1].done=45
  s.history=[{taskId:s.tasks[0].id,title:s.tasks[0].title,minutes:s.tasks[0].minutes,at:now-86400000},{taskId:s.tasks[1].id,title:s.tasks[1].title,minutes:45,at:now-3600000}]
  for(let i=0;i<14;i++){
    const d=addDays(start,i), day=new Date(d).getDay()
    const at=(h,m=0)=>{const a=new Date(d);a.setHours(h,m,0,0);return a.getTime()}
    if(day>0&&day<6)s.busy.manual.push({id:`demo-work-${i}`,start:at(9),end:at(day===3?20:17,30),label:'Demo commitment'})
    if(day===6)s.busy.manual.push({id:`demo-weekend-${i}`,start:at(10),end:at(12),label:'Demo commitment'})
  }
  return s
}
export function loadState(storage=localStorage) {
  try {
    const raw=storage.getItem(STORAGE_KEY)
    if(!raw)return demoState()
    const s=JSON.parse(raw)
    if(s.version!==1||!Array.isArray(s.tasks)||!s.settings?.windows||!Array.isArray(s.busy?.manual))return demoState()
    return {...newState(),...s,busy:{manual:[],ics:[],google:[],...s.busy},settings:{...DEFAULT_SETTINGS,...s.settings},skipped:(s.skipped??[]).filter(b=>b.end>Date.now())}
  } catch {return demoState()}
}
export function saveState(s,storage=localStorage) {
  storage.setItem(STORAGE_KEY,JSON.stringify(s))
}
