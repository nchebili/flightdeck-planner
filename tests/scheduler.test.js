import test from 'node:test'
import assert from 'node:assert/strict'
import {DEFAULT_SETTINGS,MIN,planStudy,mergeIntervals,subtractIntervals,finishSession,validateTasks,dayStart,addDays,localDate} from '../src/scheduler.js'
const local=(y,m,d,h=0,min=0)=>new Date(y,m-1,d,h,min).getTime()
const now=local(2027,1,4,8)
const settings={...DEFAULT_SETTINGS,days:3,chunk:45,minChunk:15,dailyMax:120,buffer:0,windows:Array.from({length:7},(_,day)=>({day,enabled:true,start:'09:00',end:'12:00'}))}
const t=(id,minutes,props={})=>({id,title:id,minutes,done:0,after:[],category:'Other',...props})
test('busy intervals merge and free gaps are exact',()=>{
  const busy=mergeIntervals([{start:10,end:20},{start:18,end:30},{start:50,end:60},{start:10,end:10}])
  assert.deepEqual(busy,[{start:10,end:30},{start:50,end:60}])
  assert.deepEqual(subtractIntervals({start:0,end:70},busy),[{start:0,end:10},{start:30,end:50},{start:60,end:70}])
})
test('plans chapters around busy commitments and respects daily cap',()=>{
  const busy=[{start:local(2027,1,4,9,30),end:local(2027,1,4,10,30)}]
  const p=planStudy({tasks:[t('one',200),t('two',100)],busy,settings,now})
  assert.equal(p.plannedMinutes,300)
  for (const b of p.sessions) {
    assert.ok(b.end<=busy[0].start || b.start>=busy[0].end)
    assert.ok(b.end>b.start)
    assert.ok(b.minutes<=settings.chunk+settings.minChunk-1)
  }
  for (const d of new Set(p.sessions.map(b=>localDate(b.start))))assert.ok(p.sessions.filter(b=>localDate(b.start)===d).reduce((s,b)=>s+b.minutes,0)<=settings.dailyMax)
  for(let i=1;i<p.sessions.length;i++)assert.ok(p.sessions[i].start>=p.sessions[i-1].end)
})
test('dependencies always come first, even with a more urgent dependent task',()=>{
  const p=planStudy({tasks:[t('advanced',45,{after:['intro'],priority:2}),t('intro',70)],settings,now})
  assert.equal(p.sessions.at(-1).taskId,'advanced')
  assert.equal(p.sessions.filter(s=>s.taskId==='intro').reduce((s,b)=>s+b.minutes,0),70)
})
test('target dates prioritized then priority and original order',()=>{
  const p=planStudy({tasks:[t('later',30,{due:'2027-01-07',priority:2}),t('now',45,{due:'2027-01-05'}),t('urgent',30,{due:'2027-01-05',priority:2})],settings,now})
  assert.deepEqual(p.sessions.map(s=>s.taskId),['urgent','now','later'])
})
test('completed and skipped blocks survive replanning',()=>{
  const tasks=[t('one',90)]
  const p=planStudy({tasks,settings,now})
  const first=p.sessions[0], moved=p.sessions[1]
  const next=planStudy({tasks:finishSession(tasks,first),settings,now,skipped:[{start:first.start,end:moved.end}]})
  assert.equal(next.plannedMinutes,45)
  assert.ok(next.sessions[0].start>=moved.end)
})
test('buffer + disabled weekdays + horizon are enforced',()=>{
  const cfg={...settings,days:2,buffer:15,windows:settings.windows.map(w=>({...w,enabled:w.day!==1}))}
  const p=planStudy({tasks:[t('a',200)],settings:cfg,now,busy:[{start:local(2027,1,5,9,30),end:local(2027,1,5,10)}]})
  assert.ok(p.sessions.every(s=>new Date(s.start).getDay()===2))
  assert.ok(p.sessions.every(s=>s.end<=local(2027,1,5,9,15)||s.start>=local(2027,1,5,10,15)))
  assert.ok(p.unplanned.length)
})
test('late blocks flagged, no allocation before the current time',()=>{
  const today=local(2027,1,4,10,2)
  const p=planStudy({tasks:[t('late',45,{due:'2027-01-03'})],settings,now:today})
  assert.ok(p.sessions[0].start>=today)
  assert.equal(p.sessions[0].late,true)
})
test('task integrity rejects cycles and missing prerequisite references',()=>{
  assert.throws(()=>validateTasks([t('a',20,{after:['b']}),t('b',20,{after:['a']})]),/Circular/)
  assert.throws(()=>validateTasks([t('a',20,{after:['missing']})]),/Unknown/)
})
test('capacity shortage remains visible',()=>{
  const p=planStudy({tasks:[t('a',500),t('b',20,{after:['a']})],settings:{...settings,days:1},now})
  assert.equal(p.plannedMinutes,120)
  assert.equal(p.unplanned.find(x=>x.taskId==='a').minutes,380)
  assert.match(p.unplanned.find(x=>x.taskId==='b').reason,/Prerequisite/)
})
test('zero available windows, completed tasks and small tails do not crash',()=>{
  const closed={...settings,windows:settings.windows.map(w=>({...w,enabled:false}))}
  assert.equal(planStudy({tasks:[t('a',10)],settings:closed,now}).sessions.length,0)
  assert.equal(planStudy({tasks:[t('done',20,{done:20})],settings,now}).sessions.length,0)
  assert.equal(planStudy({tasks:[t('tail',10)],settings,now}).plannedMinutes,10)
})
