const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript',clockTime:'2026-11-03T17:00:00Z',timezoneId:process.env.CLOCKTIMER_TEST_TIMEZONE});try{const p=f.page,operation=require('./retained-page-operation.cjs')(p);
// The fixture clock is fixed before bootstrap so initial and refreshed ranges share one day.
await p.route('**/api/settings/',route=>route.fulfill({json:{userId:2,settings:{version:1}}}));await operation(async()=>{await clockTimer.connect('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));clockTimer.configure({goal_type:'trip',trip_goal:'120%',goal_bounding:false,auto_goal:false});document.querySelector('#percentageDisplayBar').click();await WMOFLayoutMotion.whenSettled();await clockTimer.start({standardTime:'0:30:00'});});console.log('setup complete');await p.clock.fastForward(20*60000);await p.waitForTimeout(500);
const clockLabel=next=>next.label;
const timer=p.locator('.compact-interval-timer'),read=()=>p.evaluate(()=>({next:clockTimer.uiState.goal_bar.next_goal,text:document.querySelector('.compact-interval-timer output').textContent,caption:document.querySelector('.compact-interval-timer > span').textContent,top:document.querySelector('#renderedTimeValue').textContent}));
await p.evaluate(()=>clockTimer.configure({goal_type:'trip',trip_goal:'90%',goal_bounding:false}));
await p.waitForFunction(()=>document.querySelector('.compact-interval-timer > span').textContent==='Standard In');
for(const scope of ['day','week','year']){
 await p.evaluate(scope=>{const select=document.querySelector('#tripLogRangeSelect');select.value=scope;select.dispatchEvent(new Event('change',{bubbles:true}));clockTimer.configure({goal_type:'total',total_goal:'120%'});},scope);
 const title=scope==='week'?'Week 40':scope[0].toUpperCase()+scope.slice(1);await p.waitForFunction(title=>document.querySelector('.compact-interval-timer > span').textContent===title+' Goal In',title);
 await p.evaluate(()=>clockTimer.configure({goal_type:'auto',trip_goal:'120%',total_goal:'120%'}));await p.waitForFunction(title=>document.querySelector('.compact-interval-timer > span').textContent==='Trip/'+title+' Goal In',title);
}
// Lock identity controls both the caption and exact countdown, not the highest node.
for(const bounding of [false,true])for(const lock of ['standard','total','trip']){
 await p.evaluate(({lock,bounding})=>clockTimer.configure({goal_type:'auto',trip_goal:'110%',total_goal:'140%',goal_bounding:bounding,auto_goal_override:lock}),{lock,bounding});
 await p.waitForFunction(lock=>{const s=clockTimer.uiState;return s.goal_bar.next_goal?.ids.length===1&&s.goal_bar.next_goal.ids[0]===lock&&document.querySelector('.compact-interval-timer output').textContent===s.goal_bar.next_goal.clock;},lock);
 const s=await p.evaluate(()=>{const b=clockTimer.uiState.goal_bar;return {next:b.next_goal,node:b.nodes.find(n=>n.id===b.next_goal.ids[0]),caption:document.querySelector('.compact-interval-timer > span').textContent};});
 assert.equal(s.next.remaining_milliseconds,s.node.remaining_milliseconds);assert.equal(s.next.label,s.node.label);assert.equal(s.caption,lock==='standard'?'Standard In':s.node.label+' Goal In');
}
await p.evaluate(()=>clockTimer.configure({goal_type:'auto',trip_goal:'120%',total_goal:'120%',auto_goal_override:'trip'}));
await p.waitForFunction(()=>clockTimer.uiState.goal_bar.next_goal.ids.join()==='trip');
assert.equal((await read()).caption,'Trip Goal In','a shared percentage does not merge the locked caption');
await p.evaluate(()=>clockTimer.configure({auto_goal_override:null}));
await p.waitForFunction(()=>clockTimer.uiState.goal_bar.next_goal.ids.length===2);
assert.match((await read()).caption,/^Trip\/Year Goal In$/,'clearing the lock restores shared upcoming goals');
await p.evaluate(()=>clockTimer.configure({trip_goal:'150%',total_goal:'120%',auto_goal_override:'trip'}));
await p.clock.fastForward(90*1000);await p.waitForTimeout(300);
const missed=await read();assert.deepEqual(missed.next.ids,['trip']);assert(missed.next.remaining_milliseconds<0,'missed locked goal keeps signed overdue time');assert.equal(missed.caption,'Trip Goal In');assert.equal(missed.text,missed.next.clock);
await p.evaluate(()=>clockTimer.configure({auto_goal_override:null}));
await p.waitForFunction(()=>clockTimer.uiState.goal_bar.next_goal.ids.join()==='total');
await p.evaluate(()=>clockTimer.configure({goal_type:'trip',trip_goal:'120%'}));await p.waitForFunction(()=>document.querySelector('.compact-interval-timer > span').textContent==='Trip Goal In');
for(const mode of ['full','compact']){console.log('checking '+mode);await operation(async mode=>{document.querySelector('#actionDisplay'+(mode==='full'?'Full':'Compact')).click();await WMOFLayoutMotion.whenSettled();},mode);await p.waitForTimeout(500);
if(mode==='compact'){
 await p.clock.runFor(500);
 assert(await p.locator('.compact-top-header').isVisible(),'Compact Bar uses primary goal readouts');
 assert.equal(await timer.isVisible(),false,'running goals share the primary row');
 for(const lock of ['standard','total','trip']){
  await p.evaluate(lock=>clockTimer.configure({goal_type:'auto',auto_goal_override:lock}),lock);await p.clock.runFor(400);
  assert.equal(await p.locator('.compact-top-cell[data-locked=true]').getAttribute('data-goal'),lock);
 }
 for(const interval of ['down','break']){
  await operation(interval=>clockTimer.startInterval(interval,...(interval==='break'?[60000]:[])),interval);await p.clock.runFor(400);
  assert(await timer.isVisible(),'Compact interval remains visible');
  assert.equal(await p.locator('#app').getAttribute('data-compact-header-rows'),'2');
  await operation(()=>clockTimer.endInterval());await p.clock.runFor(400);
  assert.equal(await timer.isVisible(),false,'resuming returns to one row');
 }
 continue;
}
assert(await timer.isVisible(),mode+' shows goal countdown');
for(const lock of ['standard','total','trip']){await p.evaluate(lock=>clockTimer.configure({goal_type:'auto',auto_goal_override:lock}),lock);await p.waitForFunction(lock=>clockTimer.uiState.goal_bar.next_goal.ids.join()===lock&&document.querySelector('.compact-interval-timer output').textContent===clockTimer.uiState.goal_bar.next_goal.clock,lock);const locked=await read();assert.equal(locked.caption,lock==='standard'?'Standard In':clockLabel(locked.next)+' Goal In');}
await p.evaluate(()=>clockTimer.configure({goal_type:'trip',auto_goal_override:null}));await p.waitForFunction(()=>document.querySelector('.compact-interval-timer > span').textContent==='Trip Goal In');let s=await read();assert.equal(s.caption,'Trip Goal In');assert(!/[⁺⁻]$/.test(s.text),'running countdown omits transient fractional signs');const timerBox=await timer.boundingBox(),standardBox=await p.locator('#standardTimeButton').boundingBox(),mainBox=await p.locator('.rendered-time-cell').boundingBox();assert(timerBox.y<standardBox.y&&Math.abs(timerBox.y-mainBox.y)<2,'next goal occupies former Standard slot; Standard sits alone beneath');assert.equal(s.text,s.next.clock);assert.notEqual(s.text,s.top,'countdown is goal-based; main readout stays Standard-based');const before=s.next.remaining_milliseconds;await p.clock.runFor(2100);s=await read();assert(s.next.remaining_milliseconds<before,'goal countdown ticks');assert.equal(s.text,s.next.clock);
await operation(()=>clockTimer.startInterval('down'));await p.waitForTimeout(400);assert.equal(await timer.isVisible(),mode==='compact');if(mode==='compact')assert.match(await timer.textContent(),/Down Timer/);await operation(()=>clockTimer.endInterval());await p.waitForTimeout(400);assert(await timer.isVisible(),'countdown returns after Down');
await operation(()=>clockTimer.startInterval('break',60000));await p.waitForTimeout(400);assert.equal(await timer.isVisible(),mode==='compact');if(mode==='compact')assert.match(await timer.textContent(),/Break/);await operation(()=>clockTimer.endInterval());await p.waitForTimeout(400);
await operation(async()=>{document.querySelector('#percentageDisplayClassic').click();await WMOFLayoutMotion.whenSettled();});assert.equal(await timer.isVisible(),false,'Classic omits next-goal countdown');await operation(async()=>{document.querySelector('#percentageDisplayBar').click();await WMOFLayoutMotion.whenSettled();});}
await operation(()=>clockTimer.stop());await p.waitForTimeout(400);assert.equal(await timer.isVisible(),false,'idle omits undefined countdown');assert.deepEqual(f.errors,[]);console.log('PASS locked Standard/aggregate/Trip countdowns, bounding, ties, clear, overdue targets, Full/Compact captions, ticking, interval priority and idle visibility');}finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1});
