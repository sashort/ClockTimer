const assert=require('node:assert/strict');
const fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
 try{
  const p=f.page,op=require('./retained-page-operation.cjs')(p);
  await p.route('**/api/trips/**',route=>{
   if(!new URL(route.request().url()).searchParams.has('startTime'))return route.fallback();
   return route.fulfill({json:{aggregateBreakdown:{production:{tripCount:1,standardTimeMilliseconds:1800000,actualTimeMilliseconds:1200000,countedTimeMilliseconds:1200000},nonProduction:{trips:[]}}}});
  });
  await op(async()=>{
   await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();
   while(!WMOFAccountSettings.loaded||document.documentElement.dataset.layoutSettingsPending==='true')await new Promise(r=>setTimeout(r,20));
   clockTimer.configure({goal_type:'auto',trip_goal:'120%',total_goal:'110%',goal_bounding:false,auto_goal:false,auto_goal_override:null});
   document.querySelector('#percentageDisplayBar').click();await WMOFLayoutMotion.whenSettled();
   await clockTimer.start({standardTime:'0:30:00'});
  });
  await p.clock.fastForward(10*60000);await p.clock.runFor(500);
  const read=()=>p.evaluate(()=>{
   const at=new Date(),grid=clockTimer.getGoalGridSnapshot(at),summary=clockTimer.getSummarySnapshot(at),bar=clockTimer.getGoalBarSnapshot(at);
   return {bar,grid,productive:summary.trip.productiveTimeMilliseconds,
    shown:[...document.querySelectorAll('.goal-bar-node')].filter(e=>e.getAttribute('aria-hidden')!=='true').map(e=>({id:e.dataset.nodeId,time:e.querySelector('.goal-bar-time').textContent}))};
  });
  const seconds=text=>{const m=String(text).match(/(-?)(\d+):(\d{2}):(\d{2})/);assert(m,'time value '+text);return (m[1]?-1:1)*(Number(m[2])*3600+Number(m[3])*60+Number(m[4]));};
  async function check(mode){
   const s=await read();
   for(const node of s.bar.nodes.filter(n=>!n.current)){
    const row=s.grid.rows.find(r=>r.id===node.id);
    if(mode==='remaining')assert(Math.abs(seconds(node.time)*1000-node.remaining_milliseconds)<1001,'live remaining '+node.id);
    else if(mode==='elapsed')assert(Math.abs(seconds(node.time)*1000-s.productive)<1001,'live Actual '+node.id);
    else assert.equal(node.time,row.display,'live End '+node.id);
   }
   for(const shown of s.shown.filter(n=>n.id!=='standard'&&n.time))assert(Math.abs(seconds(shown.time)-seconds(s.bar.nodes.find(n=>n.id===shown.id).time))<=1,'painted '+shown.id);
   return s;
  }
  for(const action of ['full','compact']){
   await op(async action=>{document.querySelector('#actionDisplay'+(action==='full'?'Full':'Compact')).click();await WMOFLayoutMotion.whenSettled();},action);
   for(const mode of ['remaining','elapsed','calculated-end']){
    await op(mode=>WMOFActions.toggleRenderedTime(mode),mode);await p.clock.runFor(350);
    const first=await check(mode);await p.clock.runFor(2000);const next=await check(mode);
    const a=first.bar.nodes.find(n=>n.id==='trip'),b=next.bar.nodes.find(n=>n.id==='trip');
    assert.equal(a.counted_position,b.counted_position,'readout updates preserve threshold geometry');
    if(mode==='remaining')assert(seconds(b.time)<seconds(a.time),'Remaining ticks down');
    if(mode==='elapsed')assert(seconds(b.time)>seconds(a.time),'Actual ticks up');
   }
  }
  await op(async()=>{clockTimer.includePendingDownTime=true;await clockTimer.startInterval('down');});
  for(const mode of ['remaining','elapsed','calculated-end']){
   await op(mode=>WMOFActions.toggleRenderedTime(mode),mode);await p.clock.runFor(350);
   const a=await check(mode);await p.clock.runFor(2000);const b=await check(mode);
   if(mode!=='calculated-end')assert.equal(b.bar.nodes.find(n=>n.id==='trip').time,a.bar.nodes.find(n=>n.id==='trip').time,'applied Down freezes work readouts');
   else assert.notEqual(b.bar.nodes.find(n=>n.id==='trip').time,a.bar.nodes.find(n=>n.id==='trip').time,'Down projects a moving End');
  }
  await op(()=>{clockTimer.includePendingDownTime=false;});
  await op(()=>WMOFActions.toggleRenderedTime('remaining'));await p.clock.runFor(350);
  const ignored=await check('remaining');await p.clock.runFor(2000);const after=await check('remaining');
  assert(after.bar.nodes.find(n=>n.id==='trip').remaining_milliseconds<ignored.bar.nodes.find(n=>n.id==='trip').remaining_milliseconds,'ignored Pending Down counts as work');
  await op(()=>clockTimer.endInterval());await op(()=>clockTimer.startInterval('break',60000));
  for(const mode of ['remaining','elapsed','calculated-end']){
   await op(mode=>WMOFActions.toggleRenderedTime(mode),mode);await p.clock.runFor(400);await check(mode);
  }
  assert.deepEqual(f.errors,[]);
  console.log('PASS live goal-bar time modes, repaint, stable positions, applied/ignored Down and Break');
 }finally{await f.close();}
})().catch(error=>{console.error(error);process.exit(1);});
