// Pure scheduling engine. Dates are epoch milliseconds; study windows use
// the browser's current local time zone. No calendar or persistence dependency.
export const MIN = 60_000
export const DEFAULT_SETTINGS = {
  days: 14, chunk: 45, minChunk: 15, dailyMax: 120, buffer: 10,
  windows: Array.from({length:7}, (_,day)=>({day, enabled:true,
    start: day===0 || day===6 ? '10:00' : '18:00',
    end: day===0 || day===6 ? '14:00' : '21:00'}))
}
export const localDate = d => {
  const date = new Date(d)
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
}
export function dayStart(ms) {
  const d = new Date(ms); d.setHours(0,0,0,0); return d.getTime()
}
export function addDays(ms, days) {
  const d = new Date(ms); d.setDate(d.getDate()+days); return d.getTime()
}
function clockTime(day, time) {
  const [h,m] = time.split(':').map(Number)
  const d=new Date(day); d.setHours(h,m,0,0); return d.getTime()
}
export function mergeIntervals(intervals) {
  const result=[]
  for (const b of intervals.filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&x.end>x.start).map(x=>({start:x.start,end:x.end})).sort((a,b)=>a.start-b.start)) {
    const last=result.at(-1)
    if (last && b.start<=last.end) last.end=Math.max(last.end,b.end)
    else result.push(b)
  }
  return result
}
export function subtractIntervals(window, busy) {
  let cursor=window.start
  const free=[]
  for (const b of busy) {
    if (b.end<=cursor) continue
    if (b.start>=window.end) break
    if (b.start>cursor) free.push({start:cursor,end:Math.min(b.start,window.end)})
    cursor=Math.max(cursor,b.end)
    if (cursor>=window.end) break
  }
  if (cursor<window.end) free.push({start:cursor,end:window.end})
  return free
}
function orderTasks(a,b) {
  const ad=a.due || '9999-12-31', bd=b.due || '9999-12-31'
  return ad.localeCompare(bd) || (b.priority??0)-(a.priority??0) || (a.order??0)-(b.order??0) || a.id.localeCompare(b.id)
}
function remaining(task) {
  return Math.max(0, Math.ceil((Number(task.minutes)||0)-(Number(task.done)||0)))
}
export function validateTasks(tasks) {
  const ids=new Set(tasks.map(t=>t.id))
  if(ids.size!==tasks.length) throw Error('Duplicate task ID')
  const byId=new Map(tasks.map(t=>[t.id,t]))
  for(const t of tasks) {
    if (!t.id || !t.title || !Number.isFinite(t.minutes) || t.minutes<1) throw Error('Invalid study task')
    for(const dep of t.after??[]) if(!ids.has(dep)) throw Error(`Unknown prerequisite for ${t.title}`)
  }
  const visiting=new Set(), visited=new Set()
  function visit(id) {
    if(visiting.has(id)) throw Error('Circular study prerequisites')
    if(visited.has(id)) return
    visiting.add(id)
    for(const dep of byId.get(id).after??[]) visit(dep)
    visiting.delete(id); visited.add(id)
  }
  for(const id of ids) visit(id)
}
// A deterministic greedy allocator, not a flight dispatch or regulatory tool.
// It never books, changes or approves a flight. Only study blocks are generated.
export function planStudy({tasks,busy=[],skipped=[],settings=DEFAULT_SETTINGS,now=Date.now()}) {
  validateTasks(tasks)
  const cfg={...DEFAULT_SETTINGS,...settings}
  const days=Math.min(60,Math.max(1,Math.floor(cfg.days)))
  const chunk=Math.max(15,Math.min(180,Math.floor(cfg.chunk)))
  const minChunk=Math.max(5,Math.min(chunk,Math.floor(cfg.minChunk)))
  const dailyMax=Math.max(minChunk,Math.min(720,Math.floor(cfg.dailyMax)))
  const buffer=Math.max(0,Math.min(120,Math.floor(cfg.buffer)))*MIN
  const from=dayStart(now), until=addDays(from,days)
  const occupied=mergeIntervals([...busy.map(b=>({start:b.start-buffer,end:b.end+buffer})),...skipped])
  const sorted=[...tasks].sort(orderTasks)
  const left=new Map(sorted.map(t=>[t.id,remaining(t)]))
  const sessions=[]
  for(let i=0;i<days;i++) {
    const date=addDays(from,i), day=new Date(date).getDay()
    const win=cfg.windows.find(w=>w.day===day)
    if(!win?.enabled || !/^\d{2}:\d{2}$/.test(win.start) || !/^\d{2}:\d{2}$/.test(win.end)) continue
    const start=Math.max(clockTime(date,win.start), Math.ceil(now/(5*MIN))*5*MIN)
    const end=clockTime(date,win.end)
    if(end<=start) continue
    let dayLeft=dailyMax
    for(const slot of subtractIntervals({start,end},occupied)) {
      let cursor=Math.ceil(slot.start/(5*MIN))*5*MIN
      while(cursor<slot.end && dayLeft>0) {
        const free=Math.min(Math.floor((slot.end-cursor)/MIN),dayLeft)
        if(free<1) break
        const ready=sorted.filter(t=>left.get(t.id)>0 && (t.after??[]).every(id=>left.get(id)===0))
        const task=ready.find(t=>free>=Math.min(minChunk,left.get(t.id)))
        if(!task) break
        const minutes=Math.min(chunk,free,left.get(task.id))
        // Avoid stranding a tiny remainder in the same block when possible.
        const rest=left.get(task.id)-minutes
        const adjusted=rest>0 && rest<minChunk && minutes+rest<=free && minutes+rest<=chunk+minChunk-1 ? minutes+rest : minutes
        const finish=cursor+adjusted*MIN
        sessions.push({id:`${task.id}-${cursor}`,taskId:task.id,title:task.title,category:task.category??'Study',start:cursor,end:finish,minutes:adjusted,late:!!task.due && localDate(cursor)>task.due})
        left.set(task.id,left.get(task.id)-adjusted)
        dayLeft-=adjusted
        cursor=finish
      }
      if(dayLeft<=0) break
    }
  }
  const unplanned=sorted.filter(t=>left.get(t.id)>0).map(t=>({taskId:t.id,title:t.title,minutes:left.get(t.id),reason:(t.after??[]).some(dep=>left.get(dep)>0)?'Prerequisite not yet planned':'Not enough available study time'}))
  return {from,until,sessions,unplanned,plannedMinutes:sessions.reduce((s,b)=>s+b.minutes,0),remainingMinutes:sorted.reduce((s,t)=>s+remaining(t),0)}
}
export function finishSession(tasks, session) {
  return tasks.map(t=>t.id===session.taskId? {...t,done:Math.min(t.minutes,(t.done??0)+session.minutes)}:t)
}
export function completeTask(tasks,id) {
  return tasks.map(t=>t.id===id? {...t,done:t.minutes}:t)
}
