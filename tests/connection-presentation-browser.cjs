const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 let offline=false;
 await p.route('**/api/**',route=>{const url=new URL(route.request().url());if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();if(offline)return route.abort('internetdisconnected');return route.fallback();});
 const cloud=p.locator('#scopeConnectionButton');
 const lose=async()=>{offline=true;await op(async()=>{try{await clockTimer.calculateTripTotals('2026-12-15T00:00:00Z','2026-12-16T00:00:00Z');}catch{}});};
 async function reconnect(){
   offline=false;await op(()=>clockTimer.resumeConnection());
   for(let i=0;i<80&&await cloud.getAttribute('data-connection-phase')!=='restored-hold';i++){await p.clock.runFor(50);await p.waitForTimeout(20);}
   assert.equal(await cloud.getAttribute('data-connection-phase'),'restored-hold');
 }
 for(const theme of ['default','halloween','christmas']){
   await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);await p.clock.runFor(500);
   await p.evaluate(()=>{
    globalThis.cloudPhases=[];
    new MutationObserver(()=>{const phase=document.querySelector('#scopeConnectionButton').dataset.connectionPhase;if(cloudPhases.at(-1)?.phase!==phase)cloudPhases.push({phase,at:Date.now()});}).observe(document.querySelector('#scopeConnectionButton'),{attributes:true,attributeFilter:['data-connection-phase']});
   });
   await lose();await reconnect();
   assert.equal(await cloud.getAttribute('aria-busy'),'false','holding online is not a busy operation');
   assert.equal(await cloud.getAttribute('data-cloud-state'),'online');
   const hold=await p.evaluate(()=>cloudPhases.findLast(value=>value.phase==='restored-hold').at);
   const untilLast100=await p.evaluate(hold=>Math.max(0,hold+59900-Date.now()),hold);await p.clock.fastForward(untilLast100);
   assert.equal(await cloud.isVisible(),true);assert.equal(await cloud.getAttribute('data-connection-phase'),'restored-hold');
   assert.equal(await cloud.evaluate(e=>getComputedStyle(e).opacity),'1','fully visible throughout the minute');
   await p.clock.runFor(101);assert.equal(await cloud.getAttribute('data-connection-phase'),'restored-fade');assert.equal(await cloud.isVisible(),true);
   await p.clock.runFor(220);assert.equal(await cloud.isVisible(),false,'hidden after the quick fade');
   await lose();await reconnect();await p.clock.fastForward(30000);await lose();
   assert.equal(await cloud.isVisible(),true);assert.equal(await cloud.isDisabled(),false);
   for(let i=0;i<40&&await cloud.getAttribute('data-cloud-state')!=='offline';i++){await p.clock.runFor(50);await p.waitForTimeout(20);}
   assert.equal(await cloud.getAttribute('data-cloud-state'),'offline','new loss keeps the existing flip and restores its offline face');
   await p.clock.fastForward(40000);assert.equal(await cloud.isVisible(),true,'stale hold timer never hides a new disconnection');
   await reconnect();
 }
 await p.evaluate(()=>{
  globalThis.edgePromotions=[];
  for(const method of ['showPopover','hidePopover']){const original=HTMLElement.prototype[method];HTMLElement.prototype[method]=function(...args){if(this.matches('.christmas-atmosphere,speech-mic-bar'))edgePromotions.push({method,tag:this.localName});return original.apply(this,args);};}
 });
 await p.waitForTimeout(500);await p.evaluate(()=>edgePromotions.length=0);await p.waitForTimeout(600);
 assert.equal(await p.evaluate(()=>edgePromotions.length),0,'idle frost and mic stay in one top-layer order');
 await p.evaluate(()=>document.querySelector('#profileDialog').showModal());await p.clock.runFor(500);await p.waitForTimeout(500);
 assert(await p.locator('.christmas-atmosphere').evaluate(e=>e.matches(':popover-open')));assert(await p.locator('#speechMicBar').evaluate(e=>e.matches(':popover-open')));
 assert((await p.evaluate(()=>edgePromotions.length))<20,'opening a real dialog must settle without a promotion loop');
 await p.evaluate(()=>document.querySelector('#profileDialog').close());await p.clock.runFor(500);await p.waitForTimeout(500);
 await p.evaluate(()=>edgePromotions.length=0);await p.waitForTimeout(600);assert.equal(await p.evaluate(()=>edgePromotions.length),0,'closing a real dialog returns to a stable edge');
 assert.deepEqual(f.errors,[]);console.log('PASS one-minute reconnect hold, quick fade, interrupted hold, all themes and stable Christmas/mic top-layer ordering');
}finally{await f.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
