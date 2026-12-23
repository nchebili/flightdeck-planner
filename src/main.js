import './style.css'
import {planStudy,finishSession,completeTask,localDate,dayStart,addDays,MIN} from './scheduler.js'
import {categories,seedTasks} from './curriculum.js'
import {newState,demoState,loadState,saveState} from './state.js'
import {importIcs,exportIcs,fetchGoogleBusy,FREEBUSY_SCOPE} from './calendar.js'
const root=document.querySelector('#app')
let state=loadState(), page='plan', toast='', toastKind='', token=null, tokenExpiry=0, googleLoading=false, gisPromise=null
let now=Date.now(), plan=null, editing=null
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const fmt=(d,opts)=>new Intl.DateTimeFormat(undefined,opts).format(new Date(d))
const shortDate=d=>fmt(d,{month:'short',day:'numeric'})
const dayLabel=d=>fmt(d,{weekday:'long',month:'short',day:'numeric'})
const time=d=>fmt(d,{hour:'numeric',minute:'2-digit'})
const duration=m=>m>=60?`${Math.floor(m/60)}h${m%60?' '+m%60+'m':''}`:`${m}m`
const localInput=ms=>localDate(ms)+'T'+String(new Date(ms).getHours()).padStart(2,'0')+':'+String(new Date(ms).getMinutes()).padStart(2,'0')
const allBusy=()=>Object.values(state.busy).flat()
const icon=(name)=>({plan:'▦',backlog:'☷',calendar:'◷',settings:'⚙',history:'✓'})[name]??'·'
const labels={plan:'My plan',backlog:'Study topics',calendar:'Calendar',settings:'Preferences',history:'Study log'}
function recalc(){
  now=Date.now()
  state.skipped=state.skipped.filter(x=>x.end>now)
  const reviewIds=new Set(state.pending.map(b=>b.id))
  // Preserve sessions that have started so they can be recorded after their
  // start time; elapsed, unconfirmed minutes are automatically replanned.
  for(const b of state.scheduled){
    if(b.start<=now && !reviewIds.has(b.id) && state.tasks.some(t=>t.id===b.taskId && (t.done??0)<t.minutes)){
      state.pending.push(b);reviewIds.add(b.id)
    }
  }
  state.pending=state.pending.filter(b=>state.tasks.some(t=>t.id===b.taskId&&(t.done??0)<t.minutes))
  const ongoing=state.pending.filter(b=>b.end>now)
  const projected=state.tasks.map(t=>({...t,done:Math.min(t.minutes,(t.done??0)+ongoing.filter(b=>b.taskId===t.id).reduce((n,b)=>n+b.minutes,0))}))
  plan=planStudy({tasks:projected,busy:allBusy(),skipped:[...state.skipped,...ongoing],settings:state.settings,now})
  state.scheduled=plan.sessions
}
function notify(message,kind='success'){toast=message;toastKind=kind;render()}
function persist(message){recalc();try{saveState(state);if(message){toast=message;toastKind='success'}}catch{toast='Local storage is unavailable. Changes are valid for this session only.';toastKind='error'}render()}
function timezone(){return Intl.DateTimeFormat().resolvedOptions().timeZone??'Local time'}
function stats(){
  const total=state.tasks.reduce((a,t)=>a+t.minutes,0), done=state.tasks.reduce((a,t)=>a+(t.done??0),0)
  return {total,done,left:total-done,percent:total?Math.round(done/total*100):0,doneTasks:state.tasks.filter(t=>(t.done??0)>=t.minutes).length}
}
function button(name,label,extra='',className='secondary'){return `<button type="button" class="btn ${className}" data-action="${name}" ${extra}>${esc(label)}</button>`}
function empty(title,detail){return `<div class="empty"><strong>${esc(title)}</strong><p>${esc(detail)}</p></div>`}
function render(){
  if(!plan) recalc()
  const s=stats()
  root.innerHTML=`<div class="shell"><aside class="sidebar">
    <div class="brand"><span class="brandmark" aria-hidden="true">↗</span><div>FlightDeck<small>YOUR TRAINING COMPANION</small></div></div>
    <div class="nav-title">WORKSPACE</div>
    <nav aria-label="Main navigation">${Object.entries(labels).map(([key,label])=>`<button class="nav ${page===key?'active':''}" data-action="nav" data-page="${key}" ${page===key?'aria-current="page"':''}><span aria-hidden="true">${icon(key)}</span>${label}</button>`).join('')}</nav>
    <div class="side-progress"><div class="side-progress-label"><span>TRAINING STUDY</span><b>${s.percent}%</b></div><div class="meter"><i style="width:${s.percent}%"></i></div><small>${s.doneTasks} of ${state.tasks.length} topics complete</small></div>
    <div class="side-bottom"><span class="privacy-dot"></span> Local-first · No account required<br><small>Independent study tool · Not for flight decisions</small></div>
  </aside><main id="main" tabindex="-1">
    <header class="topbar"><div><div class="eyebrow">PRIVATE PILOT · PERSONAL PLANNER</div><h1>${esc(labels[page])}</h1></div><div class="top-actions"><span class="tz">${esc(timezone())}</span>${button('replan','↻  Replan now','','secondary')}</div></header>
    ${state.demo?`<div class="demo-banner"><span><b>You're exploring a demo.</b> The example commitments and study topics are fictional.</span>${button('start-real','Start my own plan','','primary')}</div>`:''}
    ${toast?`<div class="toast ${toastKind}" role="status"><span>${esc(toast)}</span>${button('dismiss','Dismiss','','quiet')}</div>`:''}
    ${page==='plan'?renderPlan(s):page==='backlog'?renderBacklog():page==='calendar'?renderCalendar():page==='settings'?renderSettings():renderHistory()}
    <footer>FlightDeck Planner · Open source · Planning ground study only. Verify training requirements with your instructor.</footer>
  </main></div>`
}
function renderPlan(s){
  const next=plan.sessions[0]
  const currentDay=dayStart(now)
  const byDay=Map.groupBy(plan.sessions,b=>localDate(b.start))
  const days=[]
  for(let i=0;i<state.settings.days;i++){
    const date=addDays(currentDay,i), blocks=byDay.get(localDate(date))??[]
    if(!blocks.length && i>6)continue
    days.push(`<section class="day-card"><div class="day-head"><div><span class="day-number">${fmt(date,{day:'numeric'})}</span><span class="day-name">${fmt(date,{weekday:'short',month:'short'})}${i===0?' · TODAY':''}</span></div><small>${duration(blocks.reduce((a,b)=>a+b.minutes,0))}</small></div>
      ${blocks.length?blocks.map(b=>`<div class="session"><div class="session-time"><b>${time(b.start)}</b><small>${duration(b.minutes)}</small></div><div class="session-body"><div class="category-tag">${esc(b.category)}${b.late?' · <span class="warning">Past target</span>':''}</div><b>${esc(b.title)}</b><small>Until ${time(b.end)}</small></div><div class="session-actions">${button('finish','✓ Done',`data-id="${esc(b.id)}"`,'quiet')}${button('skip','Move',`data-id="${esc(b.id)}"`,'quiet')}</div></div>`).join(''):'<p class="open-day">No study blocks planned.</p>'}</section>`)
  }
  return `<section class="hero"><div class="hero-copy"><div class="eyebrow light">YOUR ROUTE TO THE COCKPIT</div><h2>Make time for takeoff.</h2><p>Turn your open hours into a realistic ground-school plan. When work or travel changes, FlightDeck replans the remaining study.</p><div class="hero-actions">${button('nav','Adjust availability','data-page="settings"','hero-btn')}${button('export','Export study calendar','','hero-link')}</div></div><div class="hero-visual" aria-hidden="true"><div class="runway"></div><span>✈</span><div class="orbit"></div><small>GROUND SCHOOL / PPL</small></div></section>
  <div class="metrics"><article><span>Study complete</span><strong>${s.percent}%</strong><small>${duration(s.done)} of ${duration(s.total)}</small><div class="meter"><i style="width:${s.percent}%"></i></div></article><article><span>Next ${state.settings.days} days</span><strong>${duration(plan.plannedMinutes)}</strong><small>${plan.sessions.length} study blocks scheduled</small></article><article><span>Unscheduled</span><strong>${duration(plan.unplanned.reduce((a,b)=>a+b.minutes,0))}</strong><small>${plan.unplanned.length} topics not fully placed</small></article><article><span>Next session</span><strong class="smallmetric">${next?esc(shortDate(next.start)+' · '+time(next.start)):'All clear'}</strong><small>${next?esc(next.title):'Add topics to plan more study.'}</small></article></div>
  ${state.pending.length?`<section class="panel review-panel"><h3>Review started or elapsed study blocks</h3><p>Mark completed work or dismiss the block. Unconfirmed elapsed time is already back in your upcoming plan.</p>${state.pending.map(b=>`<div class="manual-row"><span><b>${esc(b.title)}</b><small>${shortDate(b.start)} · ${time(b.start)} – ${time(b.end)} · ${duration(b.minutes)}</small></span><div class="task-actions">${button('finish','✓ Done',`data-id="${esc(b.id)}"`,'secondary')}${button('skip','Not done',`data-id="${esc(b.id)}"`,'quiet')}</div></div>`).join('')}</section>`:''}<div class="plan-heading"><div><h2>Your study itinerary</h2><p>${shortDate(plan.from)} – ${shortDate(plan.until-1)} · Local time · ${state.settings.dailyMax} min/day max</p></div>${button('nav','Browse study topics','data-page="backlog"','secondary')}</div>
  <div class="plan-grid"><div class="days">${days.join('')}</div><aside class="plan-aside"><section class="panel"><h3>How the plan works</h3><p>Calendar commitments block time. Topics are placed in your available windows, taking prerequisites, target dates and daily limits into account.</p><p>Click <b>Done</b> after completing a block or <b>Move</b> to reschedule that block elsewhere. Your progress is preserved.</p>${button('nav','Manage calendar','data-page="calendar"','secondary')}</section>
  ${plan.unplanned.length?`<section class="panel"><h3>Not yet scheduled</h3><p>Extend your horizon or add more study time.</p>${plan.unplanned.map(t=>`<div class="unplanned"><span><b>${esc(t.title)}</b><small>${esc(t.reason)}</small></span><b>${duration(t.minutes)}</b></div>`).join('')}</section>`:''}<section class="panel mini"><h3>Calendar status</h3><p>${allBusy().length} busy intervals · ${state.sync.google?'Google snapshot saved':'No live Google connection'}.</p><small>Schedules here are for study, not flight booking or authorization.</small></section></aside></div>`
}
function renderBacklog(){
  const t=editing?state.tasks.find(x=>x.id===editing):null
  return `<div class="section-heading"><div><h2>Your study backlog</h2><p>Use the starter topics or create your own. These are not an official training syllabus.</p></div>${button('add-defaults','Add starter topics','','secondary')}</div>
  <section class="panel"><h3>${t?'Edit study topic':'Add a study topic'}</h3><form id="task-form" class="form-grid"><label class="wide">Topic name<input name="title" required maxlength="120" placeholder="e.g. Weather symbols" value="${esc(t?.title??'')}"></label><label>Category<select name="category">${categories.map(c=>`<option ${(t?.category??'Other')===c?'selected':''}>${esc(c)}</option>`).join('')}</select></label><label>Estimated minutes<input name="minutes" type="number" min="5" max="1800" step="5" required value="${t?.minutes??60}"></label><label>Target date (optional)<input name="due" type="date" value="${esc(t?.due??'')}"></label><label>Priority<select name="priority">${[0,1,2].map(p=>`<option value="${p}" ${(t?.priority??0)===p?'selected':''}>${['Normal','High','Urgent'][p]}</option>`).join('')}</select></label><label class="wide">Prerequisites (optional; select multiple)<select name="after" multiple size="3">${state.tasks.filter(x=>x.id!==t?.id).map(x=>`<option value="${esc(x.id)}" ${t?.after?.includes(x.id)?'selected':''}>${esc(x.title)}</option>`).join('')}</select></label><div class="form-actions"><button class="btn primary" type="submit">${t?'Save topic':'Add topic'}</button>${t?button('cancel-edit','Cancel','','secondary'):''}</div></form></section>
  <div class="task-list">${state.tasks.length?state.tasks.map(x=>{const pct=Math.round((x.done??0)/x.minutes*100);return `<article class="task-row"><div class="task-info"><span class="category-tag">${esc(x.category)}${x.priority?' · '+['','High','Urgent'][x.priority]:''}</span><h3>${esc(x.title)}</h3><small>${duration(x.done??0)} / ${duration(x.minutes)}${x.due?' · Target '+esc(x.due):''}${x.after?.length?' · After '+esc(x.after.map(id=>state.tasks.find(t=>t.id===id)?.title).filter(Boolean).join(', ')):''}</small><div class="meter"><i style="width:${pct}%"></i></div></div><div class="task-actions">${button('edit-task','Edit',`data-id="${esc(x.id)}"`,'secondary')}${button('task-done',pct===100?'Reopen':'Mark complete',`data-id="${esc(x.id)}"`,'quiet')}${button('delete-task','Remove',`data-id="${esc(x.id)}"`,'danger')}</div></article>`}).join(''):empty('No study topics yet','Add a topic or load the starter list to generate a study plan.')}</div>`
}
function renderCalendar(){
  const g=state.sync.google, i=state.sync.ics, connected=token&&Date.now()<tokenExpiry
  return `<div class="section-heading"><div><h2>Make room for studying</h2><p>FlightDeck only needs busy time, never event titles or attendees. Calendar connections are read-only.</p></div></div>
  <section class="panel"><div class="panel-title"><div><div class="eyebrow">OPTIONAL GOOGLE INTEGRATION</div><h3>Google Calendar Free/Busy</h3></div><span class="badge ${connected?'green':''}">${connected?'Connected':g?'Snapshot':'Not connected'}</span></div>
  <p>Connect using your own Google OAuth web-client ID. Only availability is fetched; the access token stays in memory and is never saved.</p>
  <form id="google-form" class="form-grid"><label class="wide">OAuth web client ID<input name="client" placeholder="…apps.googleusercontent.com" value="${esc(state.googleClientId)}" required></label><label class="wide">Calendar IDs (comma separated)<input name="ids" placeholder="primary" value="${esc(state.calendarIds)}" required></label><div class="form-actions"><button class="btn primary" type="submit" ${googleLoading?'disabled':''}>${connected?'Reconnect':'Connect to Google'}</button>${button('google-refresh','Refresh now',connected?'':'disabled','secondary')}${button('google-disconnect','Clear connection and snapshot','','quiet')}</div></form>
  <small>${g?'Last synced '+esc(fmt(g.at,{dateStyle:'medium',timeStyle:'short'}))+' · '+state.busy.google.length+' busy intervals. '+(!connected?'Reconnect for current availability.':'Refreshes every few minutes while this tab stays open.'):'No Google data imported.'}</small>
  <details><summary>How to configure Google OAuth</summary><ol><li>Create or select a Google Cloud project and enable the Calendar API.</li><li>Configure the consent screen, add yourself as a test user if using testing mode.</li><li>Create a Web application OAuth client. Add this site's origin: <code>${esc(location.origin)}</code>.</li><li>Paste the public client ID here. Do not enter a client secret.</li></ol><a href="https://developers.google.com/identity/oauth2/web/guides/use-token-model" target="_blank" rel="noopener noreferrer">Official Google setup guide ↗</a></details></section>
  <section class="panel"><div class="panel-title"><div><div class="eyebrow">NO ACCOUNT NEEDED</div><h3>Import an iCalendar file</h3></div><span class="badge">.ics</span></div><p>Export a calendar from Google Calendar, Apple Calendar, Outlook or another provider. Import it here to extract only overlapping busy times. The file stays on your device.</p><label class="file-drop">Choose .ics file<input type="file" id="ics-input" accept=".ics,text/calendar"></label><div class="panel-title"><small>${i?state.busy.ics.length+' busy intervals imported '+esc(shortDate(i.at))+' · through '+esc(shortDate(i.until-1)):'No file loaded.'}</small>${button('clear-ics','Clear imported calendar','','quiet')}</div><small>Imports replace the previous file snapshot. Reimport after calendar changes or extending the planning horizon.</small></section>
  <section class="panel"><h3>Add a busy block manually</h3><form id="busy-form" class="form-grid"><label class="wide">Label (optional)<input name="label" maxlength="80" placeholder="Work, travel, appointment…"></label><label>Starts<input type="datetime-local" name="start" required value="${localInput(Math.ceil(now/(30*MIN))*30*MIN)}"></label><label>Ends<input type="datetime-local" name="end" required value="${localInput(Math.ceil(now/(30*MIN))*30*MIN+60*MIN)}"></label><div class="form-actions"><button class="btn primary" type="submit">Add busy time</button></div></form>
  <div class="manual-list">${state.busy.manual.filter(b=>b.end>now).map(b=>`<div class="manual-row"><span><b>${esc(b.label||'Busy')}</b><small>${dayLabel(b.start)} · ${time(b.start)} – ${localDate(b.start)===localDate(b.end)?time(b.end):dayLabel(b.end)+' '+time(b.end)}</small></span>${button('remove-busy','Remove',`data-id="${esc(b.id)}"`,'quiet')}</div>`).join('')||'<p class="muted">No upcoming manual commitments.</p>'}</div></section>`
}
function renderSettings(){
  const c=state.settings
  return `<div class="section-heading"><div><h2>Study on your terms</h2><p>Pick the hours that work around your job, travel and rest. All settings use your browser's local time zone.</p></div></div><form id="settings-form"><section class="panel"><h3>Planning rules</h3><div class="form-grid"><label>Plan ahead (days)<input name="days" type="number" min="1" max="60" value="${c.days}" required></label><label>Default study block (min)<input name="chunk" type="number" min="15" max="180" step="5" value="${c.chunk}" required></label><label>Minimum block (min)<input name="minChunk" type="number" min="5" max="180" step="5" value="${c.minChunk}" required></label><label>Daily study limit (min)<input name="dailyMax" type="number" min="15" max="720" step="5" value="${c.dailyMax}" required></label><label>Buffer around calendar events (min)<input name="buffer" type="number" min="0" max="120" step="5" value="${c.buffer}" required></label></div></section>
  <section class="panel"><h3>Weekly availability</h3><p>Planning only happens inside enabled time windows.</p><div class="windows">${c.windows.map(w=>`<div class="window-row"><label class="checklabel"><input type="checkbox" name="enabled-${w.day}" ${w.enabled?'checked':''}>${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][w.day]}</label><label>From <input type="time" name="start-${w.day}" value="${w.start}" required></label><label>To <input type="time" name="end-${w.day}" value="${w.end}" required></label></div>`).join('')}</div><div class="form-actions"><button class="btn primary" type="submit">Save and replan</button></div></section></form><section class="panel"><h3>Your data</h3><p>All personal study and calendar availability data stays in this browser. You can export a backup or start over.</p><div class="form-actions">${button('backup','Download personal backup','','secondary')}${button('start-real','Reset to starter study plan','','danger')}${button('load-demo','Restore demo','','secondary')}</div></section>`
}
function renderHistory(){return `<div class="section-heading"><div><h2>Small steps add up</h2><p>Completed study sessions, saved on this device.</p></div></div><section class="panel">${state.history.length?[...state.history].reverse().map(h=>`<div class="manual-row"><span><b>${esc(h.title)}</b><small>${esc(dayLabel(h.at))} · ${esc(time(h.at))}</small></span><b>${duration(h.minutes)}</b></div>`).join(''):empty('Your history starts here','Mark a study block Done to see it in your log.')}</section>`}
function download(filename,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),500)}
function replanWith(message){recalc();persist(message)}
root.addEventListener('click',event=>{
  const b=event.target.closest('[data-action]');if(!b)return
  const {action,id,page:dest}=b.dataset
  const session=[...state.pending,...plan.sessions].find(s=>s.id===id)
  try{
    if(action==='nav'){page=dest;editing=null;toast='';render();document.querySelector('#main')?.focus();return}
    if(action==='dismiss'){toast='';render();return}
    if(action==='replan')return replanWith('Study plan recalculated.')
    if(action==='export'){download('flightdeck-study.ics',exportIcs(plan.sessions),'text/calendar');return notify('Calendar downloaded. Import it into a separate study calendar to avoid duplicates.')}
    if(action==='backup'){download('flightdeck-private-backup.json',JSON.stringify(state,null,2),'application/json');return notify('Personal backup downloaded. Keep it private; it includes calendar times.')}
    if(action==='start-real'||action==='load-demo'){
      if(!state.demo && !confirm('Replace your current local plan and calendar data?'))return
      token=null;tokenExpiry=0;state=action==='load-demo'?demoState():newState();page='plan';return persist(action==='load-demo'?'Demo restored.':'Your personal plan is ready. Add your own calendar and preferences.')
    }
    if(action==='finish'&&session){
      const task=state.tasks.find(t=>t.id===session.taskId)
      const minutes=Math.min(session.minutes,Math.max(0,task.minutes-(task.done??0)))
      state.tasks=finishSession(state.tasks,{...session,minutes})
      if(minutes)state.history.push({taskId:session.taskId,title:session.title,minutes,at:Date.now()})
      state.pending=state.pending.filter(b=>b.id!==id);state.scheduled=state.scheduled.filter(b=>b.id!==id)
      if(session.end>now)state.skipped.push({start:session.start,end:session.end})
      return persist('Study logged. Remaining time replanned.')
    }
    if(action==='skip'&&session){
      state.pending=state.pending.filter(b=>b.id!==id);state.scheduled=state.scheduled.filter(b=>b.id!==id)
      if(session.end>now)state.skipped.push({start:session.start,end:session.end})
      return persist('Moved this block to the next available time.')
    }
    if(action==='edit-task'){editing=id;render();document.querySelector('#task-form input')?.focus();return}
    if(action==='cancel-edit'){editing=null;render();return}
    if(action==='add-defaults'){const missing=seedTasks().filter(t=>!state.tasks.some(x=>x.id===t.id));state.tasks.push(...missing);return persist(missing.length?'Missing starter topics restored.':'Starter topics are already present.')}
    if(action==='task-done'){
      const task=state.tasks.find(t=>t.id===id);if(!task)return
      if(task.done>=task.minutes){task.done=0;return persist('Topic reopened.')}
      const minutes=task.minutes-(task.done??0);state.tasks=completeTask(state.tasks,id);state.history.push({taskId:id,title:task.title,minutes,at:Date.now()});return persist('Topic marked complete.')
    }
    if(action==='delete-task'){if(!confirm('Remove this topic? It will also be removed as a prerequisite for other topics.'))return;state.tasks=state.tasks.filter(t=>t.id!==id).map(t=>({...t,after:(t.after??[]).filter(x=>x!==id)}));if(editing===id)editing=null;return persist('Topic removed.')}
    if(action==='remove-busy'){state.busy.manual=state.busy.manual.filter(x=>x.id!==id);return persist('Busy block removed.')}
    if(action==='clear-ics'){state.busy.ics=[];state.sync.ics=null;return persist('Imported calendar cleared.')}
    if(action==='google-refresh'){void refreshGoogle();return}
    if(action==='google-disconnect'){if(token && window.google?.accounts?.oauth2)window.google.accounts.oauth2.revoke(token,()=>{});token=null;tokenExpiry=0;state.busy.google=[];state.sync.google=null;return persist('Google connection and local snapshot cleared.')}
  }catch(error){notify(error.message,'error')}
})
root.addEventListener('submit',event=>{
  event.preventDefault()
  const f=event.target, data=new FormData(f)
  try {
    if(f.id==='task-form'){
      const previous=state.tasks.find(t=>t.id===editing)
      const minutes=Number(data.get('minutes')), title=String(data.get('title')).trim()
      if(!title||!Number.isFinite(minutes)||minutes<5)throw Error('Enter a valid title and duration.')
      const task={id:previous?.id??crypto.randomUUID(),title,category:String(data.get('category')),minutes,done:Math.min(minutes,previous?.done??0),due:String(data.get('due')),priority:Number(data.get('priority')),after:data.getAll('after').map(String),order:previous?.order??state.tasks.length}
      const tasks=previous?state.tasks.map(t=>t.id===editing?task:t):[...state.tasks,task]
      planStudy({tasks,busy:allBusy(),settings:state.settings,now});state.tasks=tasks;editing=null;return persist(previous?'Topic updated and plan recalculated.':'Topic added to plan.')
    }
    if(f.id==='busy-form'){const start=new Date(String(data.get('start'))).getTime(),end=new Date(String(data.get('end'))).getTime();if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('End time must be after start time.');state.busy.manual.push({id:crypto.randomUUID(),label:String(data.get('label')).trim(),start,end});return persist('Busy time added. Study blocks automatically moved.')}
    if(f.id==='settings-form'){
      const values=Object.fromEntries(['days','chunk','minChunk','dailyMax','buffer'].map(key=>[key,Number(data.get(key))]))
      if(values.minChunk>values.chunk||values.minChunk>values.dailyMax)throw Error('Minimum study block must fit within the default block and daily limit.')
      const windows=state.settings.windows.map(w=>({day:w.day,enabled:data.has('enabled-'+w.day),start:String(data.get('start-'+w.day)),end:String(data.get('end-'+w.day))}))
      if(windows.some(w=>w.enabled&&w.start>=w.end))throw Error('Enabled windows must end after their start time.')
      state.settings={...values,windows};persist('Preferences saved and study plan updated.');if(token)void refreshGoogle();return
    }
    if(f.id==='google-form'){
      const client=String(data.get('client')).trim(), ids=String(data.get('ids')).split(',').map(s=>s.trim()).filter(Boolean)
      if(!client.endsWith('.apps.googleusercontent.com'))throw Error('Enter a Google OAuth web client ID, not a secret.')
      if(!ids.length||ids.length>50)throw Error('Enter between 1 and 50 calendar IDs.')
      state.googleClientId=client;state.calendarIds=ids.join(',');saveState(state);void connectGoogle();return
    }
  }catch(error){notify(error.message,'error')}
})
root.addEventListener('change',async event=>{
  if(event.target.id!=='ics-input')return
  const file=event.target.files?.[0];if(!file)return
  try{
    if(file.size>20_000_000)throw Error('Choose an iCalendar file smaller than 20MB.')
    const until=addDays(dayStart(Date.now()),state.settings.days)
    state.busy.ics=importIcs(await file.text(),dayStart(Date.now()),until);state.sync.ics={at:Date.now(),until};persist('Calendar imported locally; study plan updated.')
  }catch(error){notify(error.message,'error')}
})
function loadGis(){
  if(window.google?.accounts?.oauth2)return Promise.resolve()
  if(gisPromise)return gisPromise
  gisPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true
    script.onload=()=>resolve();script.onerror=()=>{gisPromise=null;script.remove();reject(Error('Google Identity Services could not load. Use an .ics import instead or retry.'))};document.head.append(script)
  })
  return gisPromise
}
async function connectGoogle(){
  if(googleLoading)return
  try{
    // First click loads the client, then a second click invokes the OAuth popup
    // directly from a user gesture, avoiding popup blockers.
    if(!window.google?.accounts?.oauth2){
      googleLoading=true;render();await loadGis();googleLoading=false;notify('Google ready. Click Connect to Google again to authorize.');return
    }
    const client=window.google.accounts.oauth2.initTokenClient({
      client_id:state.googleClientId,scope:FREEBUSY_SCOPE,
      callback:async response=>{
        if(response.error||!response.access_token){notify('Google authorization was not completed.','error');return}
        token=response.access_token;tokenExpiry=Date.now()+Math.max(0,Number(response.expires_in)-30)*1000;await refreshGoogle()
      },error_callback:()=>notify('Google authorization popup was closed or blocked.','error')
    });client.requestAccessToken({prompt:'consent'})
  }catch(error){googleLoading=false;notify(error.message,'error')}
}
let fetching=false
async function refreshGoogle(quiet=false){
  if(fetching)return
  if(!token||Date.now()>=tokenExpiry){token=null;if(!quiet)notify('Google session expired. Reconnect to refresh calendar availability.','error');return}
  fetching=true
  try{
    const end=addDays(dayStart(Date.now()),state.settings.days)
    const result=await fetchGoogleBusy(token,[...new Set(state.calendarIds.split(',').map(s=>s.trim()).filter(Boolean))],dayStart(Date.now()),end)
    state.busy.google=result;state.sync.google={at:Date.now(),until:end}
    persist(quiet?undefined:'Google Calendar availability refreshed. Study plan updated.')
  }catch(error){if(!quiet)notify(error.message,'error');else{toast=error.message;toastKind='error';render()}}
  finally{fetching=false}
}
setInterval(()=>{if(document.visibilityState==='visible'&&token)void refreshGoogle(true)},180_000)
setInterval(()=>{if(document.visibilityState==='visible'&&page==='plan'){recalc();try{saveState(state)}catch{}render()}},60_000)
recalc();try{saveState(state)}catch{}render()
