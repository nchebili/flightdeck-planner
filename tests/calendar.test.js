import test from 'node:test'
import assert from 'node:assert/strict'
import {importIcs,exportIcs,fetchGoogleBusy,FREEBUSY_SCOPE} from '../src/calendar.js'
const ms=s=>Date.parse(s)
const cal=(...entries)=>['BEGIN:VCALENDAR','VERSION:2.0',...entries.flat(),'END:VCALENDAR'].join('\r\n')
const event=(...lines)=>['BEGIN:VEVENT',...lines,'END:VEVENT']
const start=ms('2027-01-01T00:00:00Z'),end=ms('2027-01-10T00:00:00Z')
test('ICS imports real busy times, ignores transparent and cancelled events',()=>{
  const txt=cal(event('UID:a','DTSTART:20270102T100000Z','DTEND:20270102T110000Z','SUMMARY:Private appointment'),event('UID:b','DTSTART:20270103T100000Z','DTEND:20270103T110000Z','TRANSP:TRANSPARENT'),event('UID:c','DTSTART:20270104T100000Z','DTEND:20270104T110000Z','STATUS:CANCELLED'))
  assert.deepEqual(importIcs(txt,start,end),[{start:ms('2027-01-02T10:00Z'),end:ms('2027-01-02T11:00Z')}])
})
test('weekly RRULE expands with EXDATE and overridden occurrence',()=>{
  const master=event('UID:a','DTSTART:20270101T090000Z','DTEND:20270101T100000Z','RRULE:FREQ=DAILY;COUNT=4','EXDATE:20270102T090000Z')
  const exception=event('UID:a','RECURRENCE-ID:20270103T090000Z','DTSTART:20270103T130000Z','DTEND:20270103T140000Z')
  const txt=cal(master,exception)
  assert.deepEqual(importIcs(txt,start,end),[
    {start:ms('2027-01-01T09:00Z'),end:ms('2027-01-01T10:00Z')},
    {start:ms('2027-01-03T13:00Z'),end:ms('2027-01-03T14:00Z')},
    {start:ms('2027-01-04T09:00Z'),end:ms('2027-01-04T10:00Z')}
  ])
})
test('all-day and local event intervals respect exclusive end',()=>{
  const local=new Date(2027,0,2)
  const text=cal(event('UID:day','DTSTART;VALUE=DATE:20270102','DTEND;VALUE=DATE:20270103'))
  assert.deepEqual(importIcs(text,start,end),[{start:local.getTime(),end:new Date(2027,0,3).getTime()}])
})
test('ICS known timezone via VTIMEZONE',()=>{
  const tz=['BEGIN:VTIMEZONE','TZID:Example/East','BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:-0500','TZOFFSETTO:-0500','END:STANDARD','END:VTIMEZONE']
  const txt=cal(tz,event('UID:z','DTSTART;TZID=Example/East:20270102T100000','DTEND;TZID=Example/East:20270102T110000'))
  assert.deepEqual(importIcs(txt,start,end),[{start:ms('2027-01-02T15:00Z'),end:ms('2027-01-02T16:00Z')}])
})
test('unknown timezone fails closed instead of guessing',()=>{
  const txt=cal(event('UID:z','DTSTART;TZID=Unknown/Nowhere:20270102T100000','DTEND;TZID=Unknown/Nowhere:20270102T110000'))
  assert.throws(()=>importIcs(txt,start,end),/missing its VTIMEZONE/)
})
test('export creates calendar with valid UTC times, stable UID and escaping',()=>{
  const s={id:'task-1',title:'Weather, maps; charts',start:ms('2027-01-02T09:00Z'),end:ms('2027-01-02T09:45Z')}
  const txt=exportIcs([s],start)
  assert.match(txt,/UID:task-1@flightdeck-planner.local/)
  assert.match(txt,/SUMMARY:PPL study: Weather\\, maps\\; charts/)
  assert.deepEqual(importIcs(txt,start,end),[{start:s.start,end:s.end}])
})
test('Google FreeBusy uses correct endpoint, sends only intervals and handles calendar errors',async()=>{
  const busy=[{start:'2027-01-02T10:00:00Z',end:'2027-01-02T11:00:00Z'}]
  const fake=async(url,request)=>{
    assert.equal(url,'https://www.googleapis.com/calendar/v3/freeBusy')
    assert.equal(request.headers.Authorization,'Bearer test-token')
    assert.deepEqual(JSON.parse(request.body).items,[{id:'primary'}])
    return {ok:true,json:async()=>({calendars:{primary:{busy}}})}
  }
  assert.equal(FREEBUSY_SCOPE,'https://www.googleapis.com/auth/calendar.freebusy')
  assert.deepEqual(await fetchGoogleBusy('test-token',['primary'],start,end,fake),[{start:ms(busy[0].start),end:ms(busy[0].end)}])
  await assert.rejects(fetchGoogleBusy('t',['primary'],start,end,async()=>({ok:true,json:async()=>({calendars:{primary:{errors:[{reason:'notFound'}]}}})})),/couldn't read/)
  await assert.rejects(fetchGoogleBusy('t',['primary'],start,end,async()=>({ok:false,status:401})),/expired/)
})
