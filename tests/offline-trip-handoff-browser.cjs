const assert=require('node:assert/strict');
const fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'});try{
 const p=f.page,operation=require('./retained-page-operation.cjs')(p);
 if(process.env.RECONNECT_FULL_STORAGE){
  await p.context().route('**/PersistenceWorker.js*',route=>{
   const source=require('node:fs').readFileSync(require('node:path').resolve('PersistenceWorker.js'),'utf8').replace('const db = await openDatabase();',`if(operation==='batch')throw Object.assign(new Error('Quota exceeded'),{name:'QuotaExceededError'});\n    const db = await openDatabase();`);
   return route.fulfill({contentType:'text/javascript',body:source});
  });
  await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.clocktimerAppReady==='true');
 }

 await operation(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 await operation(()=>WMOFCoordinator.run('start',()=>clockTimer.start({standardTime:'1:00:00'})));
 await p.clock.runFor(10000);
 await p.evaluate(()=>clockTimer.addEventListener('tripEnded',e=>globalThis.handoffStop=e.detail.stopTime,{once:true}));
 let offline=true,unauthorized=false,sessionReads=0;
 await p.route('**/api/**',route=>{const url=new URL(route.request().url());if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();if(url.pathname.endsWith('/users/')){sessionReads++;if(unauthorized)return route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({error:'unauthorized'})});}return offline?route.abort('internetdisconnected'):route.fallback();});
 assert(await operation(()=>WMOFActions.endTrip()));
 await p.waitForFunction(()=>document.querySelector('#tripTransitionOverlay').open&&!document.querySelector('#tripTransitionSummaryOk').disabled);
 assert(await p.locator('#tripSummaryRetry').isVisible());assert(await p.locator('#tripSummaryLogin').isVisible());
 await operation(()=>WMOFActions.confirmTripSummary());
 await p.waitForFunction(()=>document.querySelector('#numberPadDialog').open);
 const ended=await p.evaluate(()=>globalThis.handoffStop);
 assert(ended,'ended trip is retained');
 if(process.env.RECONNECT_FULL_STORAGE)assert(await p.evaluate(()=>clockTimer.hasTemporaryTripChanges),'secondary memory fallback is active');
 else {
  assert.equal(await p.locator('.trip-recovery-warning').getAttribute('data-storage'),'device');
  assert.match(await p.locator('.trip-recovery-warning').innerText(),/Saved on this device/);
  await p.waitForFunction(()=>/Next upload attempt in \d+s/.test(document.querySelector('.trip-recovery-warning')?.innerText));
  assert(!/Keep this page open/.test(await p.locator('.trip-recovery-warning').innerText()));
 }

 await operation(()=>WMOFActions.resumeNumberPadConnection());await p.clock.runFor(1000);
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'network-only cloud retry must not request credentials');
 assert(sessionReads>0,'cloud retries existing cookie session');
 for(const digit of '10000')await operation(digit=>WMOFActions.enterNumberPadDigit(digit),digit);
 assert(await operation(()=>WMOFActions.confirmNumberPad()),'next-trip numberpad confirmation succeeds');
 await p.waitForFunction(()=>clockTimer.uiState.trip_active);
 const next=await p.evaluate(()=>clockTimer.captureState().events.find(e=>e.event==='trip.started').timestamp);
 assert.equal(Date.parse(next),Date.parse(ended),'next start matches exact previous end, not later confirmation');
 if(process.env.RECONNECT_AUTOMATIC){
  await p.clock.runFor(2000);
  assert(await p.locator('.ui-confirmation-dialog[open]').count(),'offline successor offers optional reconnection');
  if(process.env.RECONNECT_PREVIEW)await p.screenshot({path:process.env.RECONNECT_PREVIEW});
  await p.clock.runFor(11000);
  assert.equal(await p.locator('.ui-confirmation-dialog[open]').count(),0,'ignored prompt dismisses after ten seconds');
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
  assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),true,'successor keeps running offline');
  const before=sessionReads;offline=false;await p.clock.fastForward(16000);
  await p.waitForFunction(()=>clockTimer.connected&&!clockTimer.hasPendingTripChanges);
  assert(sessionReads>before,'signal recovery reconnects without any button press');
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
  assert.equal(await p.locator('.ui-confirmation-dialog[open]').count(),0);
  assert.equal(await p.evaluate(()=>clockTimer.captureState().events.find(e=>e.event==='trip.started').timestamp),next);
  assert.deepEqual(f.errors,[]);
  console.log('PASS signal loss before End, offline summary OK, successor input, ignored ten-second prompt, running trip and automatic reconnect/sync');return;
 }
 if(await p.locator('.ui-confirmation-dialog[open]').count())await p.locator('.ui-confirmation-dialog button').filter({hasText:'Cancel'}).click();
 // A confirmed expired session still permits explicit cloud reauthentication.
 await p.clock.runFor(1000);offline=false;
 await p.locator('#scopeConnectionButton').dispatchEvent('click');
 await p.waitForFunction(()=>clockTimer.networkStatus==='online');await p.clock.runFor(1000);
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'valid session reconnects silently');
 assert(await p.locator('.connection-restored-popover').isVisible(),'manual reconnect confirms success');
 assert.equal(await p.locator('.connection-restored-popover').innerText(),'Reconnected');
 if(process.env.RECONNECT_PREVIEW)await p.screenshot({path:process.env.RECONNECT_PREVIEW});
 await p.clock.runFor(2600);
 assert.equal(await p.locator('.connection-restored-popover').isVisible(),false,'confirmation dismisses automatically');
 await p.waitForFunction(()=>!clockTimer.hasPendingTripChanges);
 assert.equal(await p.locator('.trip-recovery-warning').isVisible(),false,'manual reconnect saves memory fallback despite full storage');
 offline=true;await operation(()=>WMOFCoordinator.run('down-after-reconnect',()=>clockTimer.startInterval('down')));
 await p.clock.runFor(1000);unauthorized=true;
 await p.locator('#scopeConnectionButton').dispatchEvent('click');await p.clock.runFor(1000);
 await p.waitForFunction(()=>document.querySelector('#loginDialog').open);
 assert.equal(await p.evaluate(()=>clockTimer.authenticationRequired),true);
 console.log('PASS actual offline End opens next-trip keypad, preserves previous end, network retries avoid login, confirmed 401 requests login');
}finally{await f.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
