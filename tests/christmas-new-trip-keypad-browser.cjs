const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 if(process.env.CHRISTMAS_HANDOFF_FULL_STORAGE==='1'){
  const fs=require('node:fs'),path=require('node:path');
  await p.context().route('**/PersistenceWorker.js*',route=>route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.resolve('PersistenceWorker.js'),'utf8').replace('const request = indexedDB.open("clocktimer-persistence", 2);',`const request = (()=>{throw new DOMException('Disk full','QuotaExceededError');})();`)}));
  await p.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('Disk full','QuotaExceededError');};});
  await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.clocktimerAppReady==='true');
 }
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));await WMOFSeasonalTheme.setPreference('christmas',{persist:false});});
 await p.evaluate(()=>{
  window.sessions=[];window.keypadCalls=[];window.startSpeech=[];
  WMOFAudio.startFrequencies=async(values,options)=>{sessions.push(options.keypadSession);keypadCalls.push({source:options.source,control:options.control});return{stop(){}};};
  const speak=WMOFAudio.speak;WMOFAudio.speak=(text,options)=>{startSpeech.push({text,at:performance.now()});return speak.call(WMOFAudio,text,options);};
 });
 await op(()=>WMOFActions.openStandardTimeSettings({tripScope:true}));await p.waitForSelector('#numberPadDialog[open]');await p.clock.runFor(500);
 const digit=n=>p.locator('#numberPadGrid [data-number="'+n+'"]').click();
 await digit(1);assert.equal(await p.evaluate(()=>sessions.at(-1).autoConfirm),true);
 await p.evaluate(()=>window.beforeClear=sessions.at(-1));await p.locator('#numberPadClear').click();
 await p.evaluate(()=>beforeClear.onFinalNote());assert.equal(await p.evaluate(()=>beforeClear.closed),true);
 assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),false,'canceled finish cannot start a trip');
 await digit(1);await p.evaluate(()=>window.beforeReset=sessions.at(-1));await p.locator('#numberPadReset').click({position:{x:70,y:90}});
 await p.evaluate(()=>beforeReset.onFinalNote());assert.equal(await p.evaluate(()=>beforeReset.closed),true);
 assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),false);
 await digit(0);await p.evaluate(()=>sessions.at(-1).onFinalNote());
 assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),false,'invalid zero duration cannot start automatically');
 await p.locator('#numberPadClear').click();
 for(const n of '10000')await digit(n);
 assert.equal(await p.evaluate(()=>sessions.at(-1).autoConfirm),true,'fresh tapping rearms the ending');
 let releaseUpload,markHeld;
 const held=new Promise(resolve=>markHeld=resolve);
 await p.route('**/api/trips/**',async route=>{
  if(route.request().method()==='POST'){await new Promise(resolve=>{releaseUpload=resolve;markHeld();});}
  return route.fallback();
 });
 await p.evaluate(()=>{
  const run=WMOFStateTransactions.run.bind(WMOFStateTransactions);
  window.holdFinalNoteTransaction=true;
  WMOFStateTransactions.run=(action,...args)=>action==='confirmNumberPad'&&holdFinalNoteTransaction
   ?new Promise(resolve=>window.releaseFinalNoteTransaction=()=>{window.holdFinalNoteTransaction=false;resolve(run(action,...args));}):run(action,...args);
  const prepare=clockTimer.prepareTrip.bind(clockTimer);
  clockTimer.prepareTrip=async options=>{await new Promise((resolve,reject)=>{window.releaseFinalNotePreparation=resolve;window.rejectFinalNotePreparation=reject;});return prepare(options);};
  handoffAudio=[];startSpeech=[];window.finalAt=performance.now();sessions.at(-1).onFinalNote();
 });
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false,'main UI is revealed at final-note onset before asynchronous trip preparation completes');
 await p.clock.runFor(300);
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false,'transaction capture cannot keep the numberpad over the final note');
 assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),false,'UI handoff does not wait for the queued transaction to execute');
 await p.evaluate(()=>releaseFinalNoteTransaction());await p.clock.runFor(32);
 await p.evaluate(()=>rejectFinalNotePreparation(Error('Simulated preparation failure')));
 await p.waitForFunction(()=>document.querySelector('#numberPadDialog').open);
 assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),false,'failed preparation does not start a trip');
 assert.equal(await p.evaluate(()=>sessions.at(-1).finishing),false,'failed confirmation returns to editable input');
 assert((await p.locator('#numberPadDisplay').textContent()).includes('1:00:00'),'failed confirmation retains the entered duration');
 await p.locator('#numberPadClear').click();for(const n of '10000')await digit(n);
 await p.evaluate(()=>{window.finalAt=performance.now();sessions.at(-1).onFinalNote();});
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false,'retry reveals main UI immediately too');
 await p.clock.runFor(32);
 await p.evaluate(()=>releaseFinalNotePreparation());
 await p.waitForFunction(()=>clockTimer.uiState.trip_active);await p.clock.runFor(80);
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false,'automatic final-note onset bypasses the ordinary 250 ms close animation');
 await p.clock.runFor(1120);
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false,'last note returns to main UI without OK');
 assert.equal(await p.evaluate(()=>clockTimer.standardTimeMilliseconds),3600000);
 assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online');
 assert.equal(await p.evaluate(()=>clockTimer.hasPendingTripChanges),true,'main UI runs while the server upload is held');
 const audio=await p.evaluate(()=>({calls:handoffAudio,speech:startSpeech,finalAt}));
 assert(!audio.calls.some(c=>/^chime:trip-started/.test(c)),'Christmas trip start has no separate sleigh cue');
 assert(audio.speech.length,'trip start still speaks');assert(audio.speech[0].at-audio.finalAt>=250,'speech follows the final note rather than preceding it');
 let timeout;try{await Promise.race([held,new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error('Background upload never started')),10000))]);}finally{clearTimeout(timeout);}
 releaseUpload();await p.waitForFunction(()=>!clockTimer.hasPendingTripChanges);
 await p.evaluate(()=>{handoffAudio=[];keypadCalls=[];});
 await op(()=>WMOFActions.openGoalEditor({scope:'standard'}));await p.clock.runFor(500);
 assert((await p.evaluate(()=>handoffAudio)).includes('chime:keypad-open-down'),'active Standard edit opens with three sleigh shakes');
 for(const n of '3500')await digit(n);
 assert.equal(await p.evaluate(()=>sessions.at(-1).autoConfirm),false);assert.equal(await p.evaluate(()=>sessions.at(-1).autoplay),false);
 await p.clock.fastForward(10000);assert(await p.locator('#numberPadDialog').isVisible(),'active edits stay open until manual confirmation');
 const activeId=await p.evaluate(()=>clockTimer.currentTripId);await p.locator('#numberPadConfirm').click();await p.clock.runFor(500);
 assert.equal(await p.evaluate(()=>clockTimer.standardTimeMilliseconds),35*60000);assert.equal(await p.evaluate(()=>clockTimer.currentTripId),activeId);
 assert((await p.evaluate(()=>keypadCalls)).some(call=>call.source==='active-standard-time'&&call.control==='confirm'),'active Standard OK uses its audible source exception');

 console.log('PASS new-trip Clear/Reset, final-note reveal before transaction capture/preparation, failed confirmation recovery, natural handoff and active Standard editing'+(process.env.CHRISTMAS_HANDOFF_FULL_STORAGE==='1'?' with IndexedDB/localStorage full':''));
}finally{await f.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
