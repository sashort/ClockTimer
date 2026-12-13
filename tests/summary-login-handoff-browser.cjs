const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{for(const loginFirst of [false,true]){const f=await fixture({input:'transcript'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 await op(()=>WMOFCoordinator.run('start',()=>clockTimer.start({standardTime:'1:00:00'})));
 await p.clock.fastForward(60000);
 let expired=true;
 await p.route('**/api/**',route=>{
  const url=new URL(route.request().url());
  if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();
  return expired?route.fulfill({status:401,json:{error:'unauthorized',message:'Login required'}}):route.fallback();
 });
 await p.evaluate(()=>clockTimer.addEventListener('tripEnded',e=>globalThis.summaryStop=e.detail.stopTime,{once:true}));
 assert(await op(()=>WMOFActions.endTrip()));
 await p.clock.runFor(1000);
 await p.waitForFunction(()=>document.querySelector('#tripTransitionOverlay').open);
 // The summary must not consume the next-trip continuation when a reachable
 // server rejects its read because the session expired.
 if(loginFirst){expired=false;await op(()=>WMOFActions.connectUser('test','test'));await p.clock.runFor(1000);}
 await op(()=>WMOFActions.confirmTripSummary());
 await p.clock.runFor(500);
 if(!loginFirst){expired=false;await op(()=>WMOFActions.connectUser('test','test'));}
 await p.clock.runFor(1000);
 await p.waitForFunction(()=>document.querySelector('#numberPadDialog')?.open);
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
 for(const digit of '10000')await op(digit=>WMOFActions.enterNumberPadDigit(digit),digit);
 await p.evaluate(()=>{window.confirmTones=[];WMOFAudio.startFrequencies=async(frequencies,options)=>{confirmTones.push({frequencies,control:options.control,source:options.source});return{stop(){}};};});
 await p.locator('#numberPadConfirm').click();
 await p.waitForFunction(()=>clockTimer.uiState.trip_active);
 const times=await p.evaluate(()=>({end:summaryStop,start:clockTimer.captureState().events.find(e=>e.event==='trip.started').timestamp}));
 assert.equal(Date.parse(times.start),Date.parse(times.end),'reauthentication preserves the previous trip end as the next start');
 assert.deepEqual(await p.evaluate(()=>confirmTones),[{frequencies:[941,1477],control:'confirm',source:'new-trip'}],'Default trip-start OK retains its dual tone');
 assert.deepEqual(f.errors,[]);
 console.log('PASS expired session at trip end retains summary-to-next-trip numberpad and exact start through login');
}finally{await f.close();}}})().catch(e=>{console.error(e);process.exitCode=1;});
