import ICAL from 'ical.js'
import {mergeIntervals} from './scheduler.js'
export const FREEBUSY_SCOPE='https://www.googleapis.com/auth/calendar.freebusy'
export const normalizeBusy = (start,end) => {
  const a=new Date(start).getTime(), b=new Date(end).getTime()
  if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a) return null
  return {start:a,end:b}
}
function intersects(b,start,end) {return b && b.start<end && b.end>start}
// Read events locally. Store no descriptions, titles, attendees, locations,
// or original file. Expand RRULE/RDATE/EXDATE within the selected horizon.
export function importIcs(text,start,end) {
  if(!text.includes('BEGIN:VCALENDAR')) throw Error('Not an iCalendar (.ics) file')
  const component = new ICAL.Component(ICAL.parse(text))
  for(const zone of component.getAllSubcomponents('vtimezone')) {
    const tzid=zone.getFirstPropertyValue('tzid')
    if(tzid) ICAL.TimezoneService.register(tzid,new ICAL.Timezone(zone))
  }
  const all=component.getAllSubcomponents('vevent').map(c=>new ICAL.Event(c))
  const exceptions=all.filter(e=>e.isRecurrenceException())
  const busy=[]
  let skipped=0
  function add(event,from,to) {
    if(event.component.getFirstPropertyValue('transp')==='TRANSPARENT'||event.component.getFirstPropertyValue('status')==='CANCELLED') return
    const interval=normalizeBusy(from.toJSDate(),to.toJSDate())
    if(intersects(interval,start,end)) busy.push(interval)
  }
  for(const event of all) {
    if(event.isRecurrenceException()) continue
    // UTC, local times, and registered VTIMEZONE identifiers supported.
    // An unresolved explicitly named zone must not silently create a false slot.
    const tzid=event.component.getFirstProperty('dtstart')?.getParameter('tzid')
    if(tzid&&!ICAL.TimezoneService.has(tzid)) throw Error(`Calendar timezone "${tzid}" is missing its VTIMEZONE definition. Export it with timezone information or use Google Calendar.`)
    try {
      if(!event.isRecurring()) {add(event,event.startDate,event.endDate);continue}
      for(const ex of exceptions.filter(e=>e.uid===event.uid)) event.relateException(ex)
      const iterator=event.iterator()
      let next,count=0
      while((next=iterator.next())) {
        if(++count>100_000) throw Error('Recurring event expansion limit reached')
        if(next.toJSDate().getTime()>=end) break
        const occurrence=event.getOccurrenceDetails(next)
        add(occurrence.item,occurrence.startDate,occurrence.endDate)
      }
    } catch(error) {skipped++; if(error.message?.includes('limit reached'))throw error}
  }
  // Detached exceptions without a corresponding master.
  for(const event of exceptions.filter(e=>!all.some(m=>m.uid===e.uid&&!m.isRecurrenceException()))) add(event,event.startDate,event.endDate)
  if (skipped) throw Error(`Unable to interpret ${skipped} calendar event(s); import was not applied.`)
  return mergeIntervals(busy)
}
export async function fetchGoogleBusy(token,ids,start,end,fetcher=fetch) {
  if(!token) throw Error('Connect to Google Calendar first')
  if(!ids.length || ids.length>50) throw Error('Enter between 1 and 50 calendar IDs')
  const res=await fetcher('https://www.googleapis.com/calendar/v3/freeBusy',{
    method:'POST',headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json'},
    body:JSON.stringify({timeMin:new Date(start).toISOString(),timeMax:new Date(end).toISOString(), items:ids.map(id=>({id}))})
  })
  if(!res.ok) throw Error(res.status===401?'Google session expired. Reconnect to continue.':`Google Calendar request failed (${res.status}). Previously imported busy times were kept.`)
  const data=await res.json(), busy=[]
  for(const id of ids) {
    const c=data.calendars?.[id]
    if(!c||c.errors?.length) throw Error(`Google couldn't read calendar "${id}". Check the ID and access permissions.`)
    for(const b of c.busy??[]) {
      const range=normalizeBusy(b.start,b.end)
      if(range)busy.push(range)
    }
  }
  return mergeIntervals(busy)
}
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')
const escapeIcs = s => String(s).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,')
export function exportIcs(sessions,now=Date.now()) {
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//FlightDeck Planner//Study Schedule//EN','CALSCALE:GREGORIAN',...sessions.flatMap(s=>[
    'BEGIN:VEVENT',`UID:${escapeIcs(s.id)}@flightdeck-planner.local`,`DTSTAMP:${stamp(now)}`,`DTSTART:${stamp(s.start)}`,`DTEND:${stamp(s.end)}`,`SUMMARY:${escapeIcs('PPL study: '+s.title)}`,'DESCRIPTION:Personal study block. Not a flight reservation.','END:VEVENT']),
    'END:VCALENDAR',''].join('\r\n')
}
