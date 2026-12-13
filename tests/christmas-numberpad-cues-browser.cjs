const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'});try{const p=f.page,op=require('./retained-page-operation.cjs')(p);await p.route('**/api/settings/',r=>r.fulfill({json:{userId:2,settings:{version:1}}}));await op(async()=>{await clockTimer.connect('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));await WMOFSeasonalTheme.setPreference('christmas',{persist:false});});
for(const source of ['trip-goal','approved-down-time','new-trip','standard-time','scheduled-start','Standard Time','Scheduled start']){await op(source=>WMOFVoiceEntry.open({mode:'duration',source,title:source,presentation:'trip-editor',initialValue:60000,confirmTarget:'none',cancelTarget:'none',onConfirm:()=>true}),source);if(await p.locator('#voicePadRecognitionDialog[open]').count())await p.locator('#voicePadRecognitionOk').click();await p.waitForSelector('#voiceEntrySurface[open]');await p.evaluate(()=>handoffAudio=[]);await op(()=>WMOFVoiceEntry.switchToTouch());await p.waitForSelector('#numberPadDialog[open]');await p.clock.runFor(400);const expected=['new-trip','standard-time','Standard Time'].includes(source)?'keypad-open':'keypad-open-down';assert((await p.evaluate(()=>handoffAudio)).includes('chime:'+expected),source+' chooses '+expected+' '+JSON.stringify(await p.evaluate(()=>({audio:handoffAudio,source:WMOFInteractionState.state.editor.source,theme:WMOFSeasonalTheme.theme}))));
await p.evaluate(()=>{window.keyContextTrace=[];WMOFAudio.startFrequencies=async(frequencies,options)=>{keyContextTrace.push({frequencies,source:options.source});return{stop(){}};};});for(const selector of ['#numberPadClear','#numberPadGrid [data-number="0"]']){await p.locator(selector).hover();await p.mouse.down();await p.mouse.up();}assert((await p.evaluate(()=>keyContextTrace)).every(key=>key.source===source),'pressed notes carry their numberpad source');
if(source==='approved-down-time'){await op(()=>WMOFSeasonalTheme.setPreference('halloween',{persist:false}));await p.clock.runFor(200);await p.evaluate(()=>handoffAudio=[]);await op(()=>WMOFSeasonalTheme.setPreference('christmas',{persist:false}));await p.clock.runFor(300);assert((await p.evaluate(()=>handoffAudio)).includes('chime:keypad-open-down'),'theme reload preserves Down approval context');}
await op(()=>WMOFActions.cancelNumberPadEdit());await p.clock.runFor(500);}
await p.evaluate(()=>handoffAudio=[]);await op(()=>WMOFActions.openStandardTimeSettings({tripScope:true}));await p.waitForSelector('#numberPadDialog[open]');await p.clock.runFor(400);assert((await p.evaluate(()=>handoffAudio)).includes('chime:keypad-open'),'Standard Time opens with the ensemble');await op(()=>WMOFActions.cancelNumberPadEdit());
await p.route('**/api/audio/samples/*.wav*',r=>r.fulfill({body:require('fs').readFileSync(require('path').join(process.cwd(),new URL(r.request().url()).pathname)),contentType:'audio/wav'}));
const score=require('../docs/christmas-keypad-score.json').events.map(e=>e.notes);
const result=await p.evaluate(async()=>{
 const token={},notes=[],peaks=[];
 for(let i=0;i<22;i++){
  const c=new OfflineAudioContext(1,22050,44100),entry={nodes:new Set()};
  await WMOFHalloweenAudio.touchtones(c,c.destination,[[697,770,852,941][i%4],[1209,1336,1477][i%3]],1,entry,{source:'trip-goal',keypadSession:token,control:i%2?'digit':'meridiem'});
  notes.push(entry.seasonalNotes);if([...entry.nodes].filter(n=>n instanceof AudioBufferSourceNode).length!==entry.seasonalNotes.length)throw Error('extra percussion voice');
  const buffer=await c.startRendering();let peak=0;for(const sample of buffer.getChannelData(0))peak=Math.max(peak,Math.abs(sample));peaks.push(peak);
 }
 const c=new OfflineAudioContext(1,22050,44100),entry=()=>({nodes:new Set()});
 for(const control of ['confirm','clear','reset']){const e=entry();await WMOFHalloweenAudio.touchtones(c,c.destination,[697,1209],1,e,{source:'trip-goal',keypadSession:token,control});if(e.nodes.size)throw Error('silent control made a sound');}
 const next=entry();await WMOFHalloweenAudio.touchtones(c,c.destination,[697,1209],1,next,{source:'trip-goal',keypadSession:token,control:'digit'});
 const reopened=entry();await WMOFHalloweenAudio.touchtones(c,c.destination,[697,1209],1,reopened,{source:'trip-goal',keypadSession:{},control:'digit'});
 const down=[];for(const frequencies of [[941,1209],[941,1336]]){const e=entry();await WMOFHalloweenAudio.touchtones(c,c.destination,frequencies,1,e,{source:'approved-down-time',keypadSession:token,control:'digit'});down.push(e.seasonalNote);}
 return {notes,peaks,next:next.seasonalNotes,reopened:reopened.seasonalNotes,down};
});
assert.deepEqual(result.notes,Array.from({length:22},(_,i)=>score[i%score.length]),'digits and AM/PM share the complete looping score');assert(result.peaks.every(peak=>peak>.001&&peak<.98),'every chord has headroom');assert.deepEqual(result.next,score[2],'silent controls do not move or reset the cursor');assert.deepEqual(result.reopened,score[0],'new pad starts at the first chord');assert.deepEqual(result.down,['D7','F7'],'Down approval keeps its original positional mapping');
// Render the automatic phrase with real decoded samples and Web Audio nodes.
// A proxy supplies deterministic tap times without changing the audio timeline.
const automatic=await p.evaluate(async()=>{
 const runs=[];
 for(const cancel of [false,true]){
  const audio=new OfflineAudioContext(1,7*44100,44100),token={autoplay:true},starts=[];let now=0;
  const context=new Proxy(audio,{get(target,key){if(key==='currentTime')return now;if(key==='createBufferSource')return()=>{const node=target.createBufferSource(),start=node.start.bind(node);node.start=at=>{starts.push(at);start(at);};return node;};const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
  await WMOFHalloweenAudio.prepare(context);
  for(const at of [0,.1875,.375]){now=at;const e={nodes:new Set()};await WMOFHalloweenAudio.touchtones(context,audio.destination,[697,1209],1,e,{source:'trip-goal',keypadSession:token,control:'digit'});e.releaseAudioNodes?.();}
  for(let i=0;i<500;i++)await Promise.resolve();
  if(cancel){now=.4;WMOFHalloweenAudio.stopSequence(token);}
  const buffer=await audio.startRendering(),samples=buffer.getChannelData(0);let peak=0,late=0,tail=0;
  for(let i=0;i<samples.length;i++){peak=Math.max(peak,Math.abs(samples[i]));if(i>44100)late=Math.max(late,Math.abs(samples[i]));if(i>6.5*44100)tail=Math.max(tail,Math.abs(samples[i]));}
  runs.push({bpm:token.bpm,starts,peak,late,tail});WMOFHalloweenAudio.stopSequence(token);
 }
 return runs;
});
assert.equal(automatic[0].bpm,80);assert.equal(automatic[0].starts.length,score.flat().length,'automatic phrase includes every defined chord voice');assert(automatic[0].peak>.001&&automatic[0].peak<.98,'automatic sample mix has headroom');assert(automatic[0].late>.001,'melody continues without more presses');assert(automatic[0].tail<.00001,'full phrase releases to silence without looping');assert(automatic[1].late<.00001,'closing fades and cancels future scheduled notes');
// Exercise actual app pointer handlers and the real AudioEngine delegation.
await p.evaluate(()=>{
 clockTimer.setAttribute('military-time','false');window.sugarAudioTrace=[];
 const delegate=Object.getPrototypeOf(WMOFAudio).startFrequencies.bind(WMOFAudio);window.uiToneCalls=0;
 WMOFAudio.startFrequencies=async(...args)=>{window.uiSequenceToken=args[1].keypadSession;try{return await delegate(...args);}finally{uiToneCalls++;}};
 const original=WMOFHalloweenAudio;
 globalThis.WMOFHalloweenAudio={...original,async touchtones(...args){await original.touchtones(...args);if(args[4].seasonalNotes)sugarAudioTrace.push({notes:args[4].seasonalNotes,control:args[5]?.control});}};
});
const openClock=async()=>{await op(()=>WMOFVoiceEntry.open({mode:'absolute',source:'scheduled-start',title:'Scheduled Start',initialValue:'2026-12-08T12:30:00Z',confirmUnchanged:true,confirmTarget:'none',cancelTarget:'none',onConfirm:()=>true}));await p.waitForSelector('#voiceEntrySurface[open]');await op(()=>WMOFVoiceEntry.switchToTouch());await p.waitForSelector('#numberPadDialog[open]');await p.clock.runFor(450);};
await openClock();
const press=async(selector,count)=>{await p.locator(selector).hover();await p.mouse.down();await p.waitForFunction(count=>uiToneCalls===count,count);await p.mouse.up();};
await press('#numberPadGrid [data-number="1"]',1);await press('#numberPadAM',2);await press('#numberPadPM',3);
await p.locator('#numberPadClear').click();assert.equal(await p.evaluate(()=>uiToneCalls),3,'Clear is silent');
await press('#numberPadGrid [data-number="2"]',4);await op(()=>WMOFActions.resetNumberPadValue());await press('#numberPadGrid [data-number="3"]',5);
await op(()=>WMOFActions.resetNumberPadValue());await p.waitForFunction(()=>!document.querySelector('#numberPadConfirm').disabled);await p.locator('#numberPadConfirm').evaluate(button=>button.setPointerCapture=()=>{});await p.locator('#numberPadConfirm').dispatchEvent('pointerdown',{pointerId:99});await p.locator('#numberPadConfirm').dispatchEvent('pointercancel',{pointerId:99});await p.waitForFunction(()=>uiToneCalls===6);assert.equal(await p.evaluate(()=>sugarAudioTrace.some(e=>e.control==='confirm')),false,'catalog silent OK creates no notes');
const manual=await p.evaluate(()=>({notes:sugarAudioTrace.map(e=>e.notes),bpm:uiSequenceToken.bpm}));assert(manual.bpm>=40&&manual.bpm<=240,'real app enables tempo detection');assert.deepEqual(manual.notes,score.slice(0,manual.notes.length),'initial notes stay ordered through Clear/Reset; later taps do not double autoplay');
await op(()=>WMOFActions.cancelNumberPadEdit());assert.equal(await p.evaluate(()=>uiSequenceToken.closed),true,'real Cancel closes the audio session');await p.clock.runFor(600);await openClock();await press('#numberPadGrid [data-number="1"]',7);assert.deepEqual(await p.evaluate(()=>sugarAudioTrace.at(-1).notes),score[0],'reopening restarts the actual UI sequence');await op(()=>WMOFActions.cancelNumberPadEdit());
assert.deepEqual(f.errors,[]);console.log('PASS Christmas Standard Time ensemble, Scheduled Start/other three-shake openings, complete looping Sugar Plum chords, silent controls and unchanged Down approvals');}finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1});
