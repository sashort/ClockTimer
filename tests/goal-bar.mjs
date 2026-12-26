import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
const window=new Window({url:'https://clock.example/'});
window.__testTime=Date.parse('2026-09-18T16:00:00Z');
window.eval(`const RealTestDate=Date;window.Date=class extends RealTestDate {constructor(...args){super(...(args.length?args:[window.__testTime]));}static now(){return window.__testTime;}};`);
const css=window.CSS;css.registerProperty=()=>{};Object.defineProperty(window,'CSS',{value:css});
Object.defineProperty(window,'AbortController',{value:globalThis.AbortController});Object.defineProperty(window,'AbortSignal',{value:globalThis.AbortSignal});
window.Element.prototype.animate=()=>({finished:Promise.resolve(),cancel(){},finish(){},play(){},pause(){},effect:{getComputedTiming(){return {progress:1}}}});
let standard=2160000,counted=2160000,id=1;
const empty={tripCount:0,standardTimeMilliseconds:0,actualTimeMilliseconds:0,countedTimeMilliseconds:0};
window.fetch=async(url,options={})=>{
 const path=new URL(url,'https://clock.example/').pathname;
 const data=path.endsWith('/users/')?{csrfToken:'a'.repeat(64),user:{id:2},calendars:[]}:path.endsWith('/trip-events/')?{eventId:id++}:{tripId:1,aggregateBreakdown:{production:{...empty,tripCount:1,standardTimeMilliseconds:standard,actualTimeMilliseconds:counted,countedTimeMilliseconds:counted},nonProduction:{trips:[]}}};
 return {ok:true,status:200,json:async()=>({...data,accepted:true}),clone(){return this;}};
};
for(const name of ['TemporalFormat','RingContainer','TimeRangeModel', 'TimeRangeElement','ClockTimer'])window.eval(fs.readFileSync(new URL('../'+name+'.js',import.meta.url),'utf8'));
const c=window.document.createElement('clock-timer');window.document.body.append(c);
await c.connect('test','test');
c.configure({goal_bounding:false,goal_type:'auto',trip_goal:'110%',total_goal:'110%',auto_goal:false});
await c.calculateTripTotals('2026-09-01T04:00:00Z','2026-09-19T03:59:59.999Z');
c.setAttribute('goal-bar','');
assert.equal(c.getGoalEditorSnapshot('total').inferred_percent,null,'idle has no inferred value');
const idle=c.getUIState().goal_bar;assert.equal(idle.active,false);assert.deepEqual(Array.from(idle.nodes,n=>Number(n.percent.toFixed(6))),[100,110,110]);assert.equal(idle.scale_min,0);assert(Math.abs(idle.scale_max-110)<1e-9);assert(idle.nodes.every(n=>n.time===null&&!n.failed&&!n.current));
await c.start({standardTime:'0:30:00'});window.__testTime+=1200000;c.setAttribute('goal-bar','');
assert.equal(c.getGoalEditorSnapshot('total').actual_percent,110);assert.equal(c.getGoalEditorSnapshot('total').inferred_percent,125);assert.equal(c.getGoalEditorSnapshot('total',120).inferred_percent,158);assert.equal(c.getGoalEditorSnapshot('total').actual_percent,110,'preview never changes saved goal');
let state=c.getUIState(),bar=state.goal_bar;assert.equal(bar.available,true);
assert.equal(bar.next_goal.label,'Total');assert.equal(bar.next_goal.remaining_milliseconds,240000);assert.equal(bar.next_goal.clock,'0:04:00');
window.__testTime+=250;assert.equal(c.getUIState().goal_bar.next_goal.clock,'0:03:59','running next-goal countdown follows the main duration correction policy');window.__testTime-=250;
c.setAttribute('total-label','Week');c.configure({trip_goal:'125%'});assert.equal(c.getUIState().goal_bar.next_goal.label,'Trip/Week','coincident goals share a slash-separated caption');c.configure({trip_goal:'110%'});c.removeAttribute('total-label');

assert.equal(bar.nodes.find(n=>n.id==='total').percent,125,'Day 110% infers 125% trip requirement');
assert.deepEqual(Array.from(bar.nodes,n=>Number(n.percent.toFixed(6))),[100,110,125,150]);
assert.deepEqual(Array.from(bar.nodes,n=>n.time),['0:10:00','0:07:16','0:04:00','0:10:00']);
for(const mode of ['elapsed','calculated-end','remaining']){
 c.renderedTimeMode=mode;state=c.getUIState();bar=state.goal_bar;
 const now=new window.Date('2026-09-18T16:24:00Z');const tripEnd=[now.getHours(),now.getMinutes(),now.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
 assert.equal(bar.nodes.find(n=>n.current).time,mode==='remaining'?'0:10:00':mode==='elapsed'?'0:20:00':tripEnd,'Current uses trip '+mode+' readout');
 if(mode==='elapsed')assert.equal(bar.nodes.find(n=>n.id==='standard').time,'0:20:00','Actual labels show work counted now, without aggregate history');
 assert(bar.nodes.every(n=>typeof n.time==='string'&&n.time.length>0),'all '+mode+' positions have a time');
}
// Missing a target must not replace the Standard-based remaining baseline.
{
 const atTwentyMinutes=window.__testTime;
 c.renderedTimeMode='remaining';c.configure({goal_type:'auto'});
 window.__testTime=atTwentyMinutes+239000;const before=c.getUIState();
 window.__testTime=atTwentyMinutes+241000;const after=c.getUIState();
 assert.equal(before.goal_bar.nodes.find(n=>n.id==='total').failed,false);
 assert.equal(after.goal_bar.nodes.find(n=>n.id==='total').failed,true);
 assert.equal(before.time_component.value-after.time_component.value,2000,'crossing the inferred goal consumes only the two counted seconds, with no target jump');
 assert.equal(before.time_component.value,361000);assert.equal(after.time_component.value,359000);
 assert.equal(after.time_component.text,after.goal_bar.nodes.find(n=>n.current).time,'top and Current stay on the same Standard baseline');
 window.__testTime=atTwentyMinutes+600000;const atStandard=c.getUIState();
 assert.equal(atStandard.time_component.value,0,'remaining reaches zero at Standard / 100%');
 assert.equal(atStandard.goal_bar.nodes.find(n=>n.current).percent,100);
 window.__testTime+=1000;assert.equal(c.getUIState().time_component.value,-1000,'remaining goes negative after Standard');
 window.__testTime=atTwentyMinutes;
}
// Mode changes affect visibility, never the units or historical scope of labels.
for (const timeMode of ['remaining','elapsed','calculated-end']) {
 c.configure({goal_type:'auto'});c.renderedTimeMode=timeMode;
 const baseline=c.getUIState().goal_bar;
 for (const [goalMode,ids] of [['trip',['standard','trip','current']],['total',['standard','total','current']],['auto',['standard','trip','total','current']]]) {
  c.configure({goal_type:goalMode});const ui=c.getUIState(),projected=ui.goal_bar;
  const trip=c.getSummarySnapshot().trip;
  assert.equal(ui.time_header_text,timeMode==='remaining'?'Time Remaining':timeMode==='elapsed'?'Time Elapsed':'End Time');
  assert.equal(ui.time_component.text,projected.nodes.find(n=>n.current).time,'main '+timeMode+' readout exactly matches bar Current in '+goalMode);
  if(timeMode==='remaining')assert.equal(ui.time_component.value,600000,'main remaining is Standard minus counted time, independent of goal');
  if(timeMode==='elapsed')assert.equal(ui.time_component.value,1200000,'main elapsed excludes prior aggregate trips');
  assert.deepEqual(Array.from(projected.nodes,n=>n.id),ids,goalMode+' visible nodes');
  for(const node of projected.nodes){const original=baseline.nodes.find(n=>n.id===node.id);assert.equal(node.percent,original.percent);if(!(timeMode==='calculated-end'&&node.current))assert.equal(node.time,original.time,'trip-based '+timeMode+' label survives scope change');}
 }
}
c.renderedTimeMode='remaining';
await c.startInterval('down');window.__testTime+=180000;
state=c.getUIState();assert.equal(state.time_component.text,state.goal_bar.nodes.find(n=>n.current).time,'Down readouts match');assert.equal(state.goal_bar.down,true);assert.equal(state.goal_bar.nodes.find(n=>n.current).percent,150,'Down does not advance counted percentage');
for(const mode of ['remaining','elapsed','calculated-end']){c.renderedTimeMode=mode;const paused=c.getUIState();assert.equal(paused.time_component.text,paused.goal_bar.nodes.find(n=>n.current).time??'---','Down '+mode+' parity');}c.renderedTimeMode='remaining';
c.configure({total_goal:'115%'});state=c.getUIState();assert.notEqual(state.goal_bar.nodes.find(n=>n.id==='total').percent,125,'goal edits recalculate during Down');
await c.endInterval();window.__testTime+=600000;
state=c.getUIState();assert.equal(state.goal_bar.nodes.find(n=>n.current).percent,100);assert.equal(state.goal_bar.nodes.find(n=>n.current).time,'0:00:00');assert.equal(state.goal_bar.nodes.find(n=>n.id==='standard').time,'0:00:00','Standard is always zero remaining');
c.renderedTimeMode='elapsed';state=c.getUIState();assert.equal(state.goal_bar.nodes.find(n=>n.current).time,'0:30:00');assert.equal(state.goal_bar.nodes.find(n=>n.id==='standard').time,'0:30:00','Current and Standard elapsed coincide at 100%');c.renderedTimeMode='remaining';
window.__testTime+=600000;c.configure({goal_type:'trip',trip_goal:'110%'});
bar=c.getUIState().goal_bar;assert.deepEqual(Array.from(bar.nodes.filter(n=>n.failed),n=>n.id),['standard','trip'],'hidden aggregate never enters failed-goal choices');assert.equal(bar.all_failed,true);assert.equal(bar.next_goal,null,'no countdown remains after all goals fail');assert.equal(bar.phase,'overtime');
await c.stop();const ended=c.getUIState().goal_bar;assert.equal(ended.active,false);assert(ended.nodes.every(n=>n.time===null&&!n.failed&&!n.current),'ending restores configured nodes without stale failure/time state');assert.deepEqual(Array.from(ended.nodes,n=>Number(n.percent.toFixed(6))),[100,110]);
for(const [mode,ids] of [['total',['standard','total']],['auto',['standard','trip','total']]]){c.configure({goal_type:mode});assert.deepEqual(Array.from(c.getUIState().goal_bar.nodes,n=>n.id),ids,'idle '+mode+' visibility');}
c.remove();await window.happyDOM.close();console.log('PASS inferred nodes, counted positions, all display modes, paused goal edits and all-failed overtime');
