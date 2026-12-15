const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{for(const scenario of ['offline-confirm','expired-confirm','offline-cancel','offline-dismiss','expired-dismiss']){const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 await op(()=>WMOFCoordinator.run('start',()=>clockTimer.start({standardTime:'0:30:00'})));
 await p.clock.fastForward(60000);
 let failed=true,attempts=0,summaryReads=0;
 await p.route('**/api/**',route=>{
  const request=route.request(),url=new URL(request.url());
  if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();
  if(url.pathname.endsWith('/users/')&&request.method()==='GET')attempts++;
  if(url.pathname.endsWith('/session/')){attempts++;if(!failed)return route.fulfill({json:{userId:2}});}
  if(url.pathname.endsWith('/trips/')&&request.method()==='GET')summaryReads++;
  if(failed)return scenario.startsWith('expired')?route.fulfill({status:401,json:{error:'unauthorized'}}):route.abort('internetdisconnected');
  return route.fallback();
 });
 await p.evaluate(()=>clockTimer.addEventListener('tripEnded',e=>globalThis.failedStop=e.detail.stopTime,{once:true}));
 assert(await op(()=>WMOFActions.endTrip()));
 await p.clock.runFor(2000);await p.locator('#numberPadDialog[open]').waitFor();
 assert.equal(await p.locator('#tripTransitionOverlay').evaluate(e=>e.open),false,'failed summary skips directly to successor input');
 const before=attempts;await p.clock.runFor(3200);assert(attempts>=before+2,'input retries each second');
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'input must not be interrupted by login');
 if(scenario==='offline-cancel')await op(()=>WMOFActions.cancelNumberPadEdit());
 else {
  for(const digit of '3000')await op(digit=>WMOFActions.enterNumberPadDigit(digit),digit);
  assert(await op(()=>WMOFActions.confirmNumberPad()));
 }
 await p.clock.runFor(1800);await p.locator('#tripTransitionOverlay[open]').waitFor();
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false);
 assert.equal(await p.locator('.ui-confirmation-dialog[open]').count(),0,'there is no countdown/reconnect prompt');
 assert.match(await p.locator('#tripSummaryConnectionError').innerText(),/Attempting to reconnect/);
 assert.equal(await p.locator('#tripTransitionSummaryCancel').isVisible(),false);
 assert(await p.locator('#tripTransitionSummaryOk.needs-reconnect .trip-summary-reconnect-icon').count(),'disconnected OK has a warning triangle');
 if(scenario.startsWith('expired')){
  assert.match(await p.locator('#tripSummaryConnectionError').innerText(),/Login required/);
  assert(await p.locator('#tripSummaryRetry').isVisible());
  assert.equal(await p.locator('#tripSummaryLogin').isVisible(),false);
 }else assert.equal(await p.locator('#tripSummaryRetry').isVisible(),false,'automatic reconnect needs no manual Retry until login is required');
 const summaryAttempts=attempts;await p.clock.runFor(3200);assert(attempts>=summaryAttempts+2,'summary continues one-second polling');
 if(scenario!=='offline-cancel')assert.equal(await p.evaluate(()=>Date.parse(clockTimer.captureState().events.find(e=>e.event==='trip.started').timestamp)),await p.evaluate(()=>Date.parse(failedStop)));
 if(scenario.endsWith('dismiss')){
  await op(()=>WMOFActions.confirmTripSummary());await p.clock.runFor(500);
  assert.equal(await p.locator('#tripTransitionOverlay').evaluate(e=>e.open),false);
  assert.match(await p.locator('.trip-recovery-warning').innerText(),/Attempting to reconnect/);
  if(scenario.startsWith('expired'))assert.match(await p.locator('.trip-recovery-warning').innerText(),/Login required/);
  const reads=summaryReads,before=attempts;await p.clock.runFor(2200);
  assert.equal(summaryReads,reads,'closed summary stops reading trip results');assert(attempts>before,'main UI keeps reconnecting');
  if(scenario.startsWith('expired')){await p.locator('.trip-recovery-retry').click();await p.locator('#loginDialog[open]').waitFor();failed=false;await op(()=>WMOFActions.connectUser('test','test'));}
  else failed=false;
  await p.clock.runFor(2500);await p.waitForFunction(()=>clockTimer.connected&&!clockTimer.hasPendingTripChanges);
  assert.equal(await p.locator('.trip-recovery-warning').isVisible(),false,'main warning clears after recovery');
  assert.equal(await p.locator('#tripTransitionOverlay').evaluate(e=>e.open),false);
  assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),true);
  assert.deepEqual(f.errors,[]);console.log('PASS failed-summary handoff: '+scenario);continue;
 }
 if(scenario==='expired-confirm'){
  await p.locator('#tripSummaryRetry').click();await p.locator('#loginDialog[open]').waitFor();
  failed=false;await op(()=>WMOFActions.connectUser('test','test'));await p.clock.runFor(1200);
 }else {failed=false;await p.clock.runFor(2200);}
 await p.waitForFunction(()=>clockTimer.connected&&!clockTimer.hasPendingTripChanges);
 await p.clock.runFor(1200);
 assert.equal(await p.locator('#tripTransitionOverlay').evaluate(e=>e.open),true,'recovery preserves the summary');
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false,'recovery cannot reopen successor input');
 assert.equal(await p.locator('#tripSummaryConnectionError').isVisible(),false);
 const reads=summaryReads;await p.clock.runFor(2200);assert(summaryReads>reads,'visible summary keeps polling after recovery');
 await op(()=>WMOFActions.confirmTripSummary());await p.clock.runFor(500);
 assert.equal(await p.locator('#tripTransitionOverlay').evaluate(e=>e.open),false);
 const stopped=summaryReads;await p.clock.runFor(3200);assert.equal(summaryReads,stopped,'closing summary stops its polling');
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false,'OK does not create a second successor');
 assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),scenario!=='offline-cancel');
 assert.deepEqual(f.errors,[]);console.log('PASS failed-summary handoff: '+scenario);
}finally{await f.close();}}})().catch(e=>{console.error(e);process.exitCode=1;});
