const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{for(const outcome of ['login-before-summary','login-before-pad','confirm-before-login','cancel-before-login','timeout-reconnect','cancel-reconnect']){const f=await fixture({input:'transcript'});try{
 let initialCountdown;
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 await op(()=>WMOFCoordinator.run('start',()=>clockTimer.start({standardTime:'1:00:00'})));
 await p.clock.fastForward(60000);
 let expired=true,sessionReads=0;
 await p.route('**/api/**',route=>{
  const url=new URL(route.request().url());
  if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();
  if(url.pathname.endsWith('/users/')&&route.request().method()==='GET')sessionReads++;
  return expired?route.fulfill({status:401,json:{error:'unauthorized',message:'Login required'}}):route.fallback();
 });
 await p.evaluate(()=>clockTimer.addEventListener('tripEnded',e=>globalThis.summaryStop=e.detail.stopTime,{once:true}));
 assert(await op(()=>WMOFActions.endTrip()));
 await p.clock.runFor(1000);
 await p.waitForFunction(()=>document.querySelector('#tripTransitionOverlay').open);
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'expired session must not cover the completed-trip summary');
 // The summary must not consume the next-trip continuation when a reachable
 // server rejects its read because the session expired.
 if(outcome==='login-before-summary'){expired=false;await op(()=>WMOFActions.connectUser('test','test'));await p.clock.runFor(1000);}
 await op(()=>WMOFActions.confirmTripSummary());
 await p.clock.runFor(500);
 if(outcome==='login-before-pad'){expired=false;await op(()=>WMOFActions.connectUser('test','test'));}
 await p.clock.runFor(1000);
 await p.waitForFunction(()=>document.querySelector('#numberPadDialog')?.open);
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
 if(outcome==='cancel-before-login'){
  await op(()=>WMOFActions.cancelNumberPadEdit());await p.clock.runFor(2000);
  assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false);
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
  assert(await p.locator('.ui-confirmation-dialog[open]').count(),'canceling the pad offers reconnection');
  await p.locator('.ui-confirmation-dialog button').filter({hasText:'Cancel'}).click();await p.clock.runFor(500);
  assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),false,'cancel must not start a trip');
  assert.deepEqual(f.errors,[]);console.log('PASS next-trip cancellation precedes required login');continue;
 }
 for(const digit of '10000')await op(digit=>WMOFActions.enterNumberPadDigit(digit),digit);
 await p.evaluate(()=>{window.confirmTones=[];WMOFAudio.startFrequencies=async(frequencies,options)=>{confirmTones.push({frequencies,control:options.control,source:options.source});return{stop(){}};};});
 await p.locator('#numberPadConfirm').click();
 await p.waitForFunction(()=>clockTimer.uiState.trip_active);
 if(['confirm-before-login','timeout-reconnect','cancel-reconnect'].includes(outcome)){
  await p.clock.runFor(2000);
  assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false);
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'required login must wait for consent');
  assert(await p.locator('.ui-confirmation-dialog[open]').count(),'confirmed pad offers reconnection');
  assert.equal(await p.locator('.ui-confirmation-dialog h2').textContent(),'Connection Lost');
  assert.equal(await p.locator('.ui-confirmation-message').textContent(),'Log in now?');
  initialCountdown=Number((await p.locator('.ui-confirmation-countdown').textContent()).match(/Closes in (\d+)s/)?.[1]);
  assert(initialCountdown>0&&initialCountdown<=10,'visible prompt starts with at most ten seconds remaining');
  assert.equal(await p.evaluate(()=>clockTimer.hasPendingTripChanges),true,'confirmed successor is retained before reauthentication');
 }
 const times=await p.evaluate(()=>({end:summaryStop,start:clockTimer.captureState().events.find(e=>e.event==='trip.started').timestamp}));
 assert.equal(Date.parse(times.start),Date.parse(times.end),'reauthentication preserves the previous trip end as the next start');
 assert.deepEqual(await p.evaluate(()=>confirmTones),[{frequencies:[941,1477],control:'confirm',source:'new-trip'}],'Default trip-start OK retains its dual tone');
 if(outcome==='confirm-before-login'){
  await p.locator('.ui-confirmation-dialog .primary-action').click();await p.clock.runFor(500);
  await p.locator('#loginDialog[open]').waitFor();
  expired=false;await op(()=>WMOFActions.connectUser('test','test'));await p.clock.runFor(1000);
  await p.waitForFunction(()=>!clockTimer.hasPendingTripChanges);
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
 }
 if(outcome==='timeout-reconnect'||outcome==='cancel-reconnect'){
  if(outcome==='cancel-reconnect')await p.locator('.ui-confirmation-dialog button').filter({hasText:'Cancel'}).click();
  else {
   await p.clock.runFor(3000);
   const remaining=Number((await p.locator('.ui-confirmation-countdown').textContent()).match(/Closes in (\d+)s/)?.[1]);
   assert(remaining<initialCountdown,'the visible countdown decreases');
   await p.clock.runFor(remaining*1000+500);
  }
  await p.clock.runFor(500);
  assert.equal(await p.locator('.ui-confirmation-dialog[open]').count(),0,'Cancel or timeout dismisses the prompt');
  const reads=sessionReads;await p.clock.fastForward(31000);
  assert(sessionReads>reads,'declining login keeps the silent reconnect loop running');
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
  assert.equal(await p.locator('.ui-confirmation-dialog[open]').count(),0,'the prompt does not repeat');
  expired=false;await p.clock.fastForward(16000);await p.waitForFunction(()=>clockTimer.connected&&!clockTimer.hasPendingTripChanges);
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'a recovered cookie session syncs without login');
 }
 assert.deepEqual(f.errors,[]);
 console.log('PASS expired session at trip end retains summary-to-next-trip numberpad and exact start through login');
}finally{await f.close();}}})().catch(e=>{console.error(e);process.exitCode=1;});
