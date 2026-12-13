import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
const window=new Window({url:'https://clock.example/'}),epochs=[Date.parse('2026-10-30T12:00:00Z'),new Date(2026,9,30,23,59).getTime()];
window.__testTime=epochs[0];
window.eval(`const RealTestDate=Date;window.Date=class extends RealTestDate {constructor(...args){super(...(args.length?args:[window.__testTime]));}static now(){return window.__testTime;}};`);
const css=window.CSS;css.registerProperty=()=>{};Object.defineProperty(window,'CSS',{value:css});
Object.defineProperty(window,'AbortController',{value:globalThis.AbortController});Object.defineProperty(window,'AbortSignal',{value:globalThis.AbortSignal});
window.Element.prototype.animate=()=>({finished:Promise.resolve(),cancel(){},finish(){},play(){},pause(){},effect:{getComputedTiming(){return{progress:1}}}});
for(const name of ['TemporalFormat','RingContainer','TimeRangeModel','TimeRangeElement','ClockTimer'])window.eval(fs.readFileSync(new URL('../'+name+'.js',import.meta.url),'utf8').replace('        #tick(now = new Date()) {','        testTick(now = new Date()){this.#tick(now); }\n        #tick(now = new Date()) {'));
let eventId=1;
window.fetch=async url=>{const path=new URL(url,'https://clock.example/').pathname;const data=path.endsWith('/users/')?{csrfToken:'a'.repeat(64),user:{id:2},calendars:[]}:path.endsWith('/trip-events/')?{eventId:eventId++}:{tripId:1,aggregateBreakdown:{production:{tripCount:1,standardTimeMilliseconds:2160000,actualTimeMilliseconds:2160000,countedTimeMilliseconds:2160000},nonProduction:{trips:[]}}};return{ok:true,status:200,json:async()=>({...data,accepted:true}),clone(){return this;}};};

window.structuredClone=structuredClone;
const timers=[];
try {
 for(const epoch of epochs)for(const kind of ['break','short-break'])for(const delayed of [0,45000]) {
  window.__testTime=epoch;
  const c=window.document.createElement('clock-timer');window.document.body.append(c);timers.push(c);
  c.autoResumeBreaks=true;await c.connect('test','test');await c.start({standardTime:'0:30:00'});
  // A historical user preference must not defeat the current app policy.
  c.autoRestartTripAfterLateBreak=false;
  let automatic=0,latency=0,resume;
  c.addEventListener('breakEndedAutomatically',e=>{automatic++;resume=e.detail;});
  c.addEventListener('latencyStarted',()=>latency++);
  await c.startInterval('break',60000,{breakType:kind==='short-break'?'short':'break'},15000,15000);
  window.__testTime=epoch+80000;c.testTick();assert.equal(c.getActiveIntervalState().phase,'end-buffer');
  window.__testTime=epoch+90000+delayed;c.testTick();
  assert.equal(c.getActiveIntervalState(),undefined,JSON.stringify({kind,delayed,automatic,latency,policy:c.autoResumeBreaks,events:c.captureState().events}));
  assert.equal(c.uiState.trip_active,true);assert.equal(automatic,1);assert.equal(latency,0,'automatic resume never opens latency');
  const ended=c.captureState().events.findLast(e=>e.event==='interval.ended');
  assert(ended);assert.equal(Date.parse(ended.timestamp),epoch+90000,'delayed tick stores exact scheduled boundary');
  assert.equal(Date.parse(resume.actualEndTime),epoch+90000);
  window.__testTime+=30000;c.testTick();assert.equal(automatic,1,'later ticks do not repeat resume');
 }
 console.log('PASS automatic Break/Short Break resume, exact boundary, delayed ticks, historical policy override, midnight-crossing buffers, no latency and one notification');
} finally {for(const c of timers)c.remove();await window.happyDOM.close();}
