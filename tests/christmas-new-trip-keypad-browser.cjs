const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));await WMOFSeasonalTheme.setPreference('christmas',{persist:false});});
 await p.evaluate(()=>{
  window.sessions=[];window.startSpeech=[];
  WMOFAudio.startFrequencies=async(values,options)=>{sessions.push(options.keypadSession);return{stop(){}};};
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
 await p.evaluate(()=>{handoffAudio=[];startSpeech=[];window.finalAt=performance.now();sessions.at(-1).onFinalNote();});
 await p.waitForFunction(()=>clockTimer.uiState.trip_active);await p.clock.runFor(1200);
 assert.equal(await p.locator('#numberPadDialog').evaluate(e=>e.open),false,'last note returns to main UI without OK');
 assert.equal(await p.evaluate(()=>clockTimer.standardTimeMilliseconds),3600000);
 assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online');
 assert.equal(await p.evaluate(()=>clockTimer.hasPendingTripChanges),true,'main UI runs while the server upload is held');
 const audio=await p.evaluate(()=>({calls:handoffAudio,speech:startSpeech,finalAt}));
 assert(!audio.calls.some(c=>/^chime:trip-started/.test(c)),'Christmas trip start has no separate sleigh cue');
 assert(audio.speech.length,'trip start still speaks');assert(audio.speech[0].at-audio.finalAt>=250,'speech follows the final note rather than preceding it');
 let timeout;try{await Promise.race([held,new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error('Background upload never started')),10000))]);}finally{clearTimeout(timeout);}
 releaseUpload();await p.waitForFunction(()=>!clockTimer.hasPendingTripChanges);
 console.log('PASS actual new-trip Clear/Reset cancels and rearms, final note starts trip without OK, no start sleigh cue, speech follows the note');
}finally{await f.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
