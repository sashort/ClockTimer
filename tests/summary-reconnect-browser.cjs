const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 await op(()=>WMOFCoordinator.run('start',()=>clockTimer.start({standardTime:'0:30:00'})));
 await p.clock.fastForward(60000);await p.evaluate(()=>clockTimer.addEventListener('tripEnded',e=>globalThis.summaryStop=e.detail.stopTime,{once:true}));
 assert(await op(()=>WMOFActions.endTrip()));await p.clock.runFor(1200);await p.locator('#tripTransitionOverlay[open]').waitFor();
 assert.equal(await p.evaluate(()=>Boolean(document.querySelector('#numberPadDialog')?.open)),false,'healthy connection keeps the normal summary-first flow');
 await op(()=>WMOFActions.confirmTripSummary());await p.clock.runFor(700);await p.locator('#numberPadDialog[open]').waitFor();
 for(const digit of '3000')await op(digit=>WMOFActions.enterNumberPadDigit(digit),digit);
 await p.evaluate(()=>{window.confirmTones=[];WMOFAudio.startFrequencies=async(frequencies,options)=>{confirmTones.push({frequencies,control:options.control,source:options.source});return{stop(){}};};});
 await p.locator('#numberPadConfirm').click();await p.clock.runFor(1200);await p.waitForFunction(()=>clockTimer.uiState.trip_active);
 assert.equal(await p.locator('#tripTransitionOverlay').evaluate(e=>e.open),false,'successful input does not replay a healthy summary');
 assert.equal(await p.evaluate(()=>Date.parse(clockTimer.captureState().events.find(e=>e.event==='trip.started').timestamp)),await p.evaluate(()=>Date.parse(summaryStop)));
 assert.deepEqual(await p.evaluate(()=>confirmTones),[{frequencies:[941,1477],control:'confirm',source:'new-trip'}]);
 assert.deepEqual(f.errors,[]);console.log('PASS healthy summary-first handoff, exact successor start and Default OK sound remain unchanged');
}finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
