const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'});try{const p=f.page,op=require('./retained-page-operation.cjs')(p);
await op(async()=>{await clockTimer.connect('test','test');document.querySelector('#loginDialog').close();});
await p.evaluate(async()=>{
 window.keypadControls=Object.fromEntries(await Promise.all(['default','halloween','christmas'].map(async theme=>[theme,(await(await fetch('api/audio/themes/'+theme+'/windows.json')).json()).windows.numberpad.controls])));
 window.seasonalAudioTrace=[];HTMLButtonElement.prototype.setPointerCapture=()=>{};WMOFAudio.unlock=async()=>true;
 WMOFAudio.playNumberPadCue=async kind=>{seasonalAudioTrace.push({type:'cue',kind,at:performance.now()});return{stop(){seasonalAudioTrace.push({type:'cue-stop',kind,at:performance.now()});}};};
 WMOFAudio.startFrequencies=async(frequencies,options)=>{const configured=keypadControls[WMOFSeasonalTheme.theme]?.[options.control];if(configured?.kind==='silent'&&(!configured.sources||configured.sources.includes(options.source)))return{stop(){}};seasonalAudioTrace.push({type:'tone',frequencies,reason:options.reason,at:performance.now()});return{stop(){seasonalAudioTrace.push({type:'tone-stop',at:performance.now()});}};};
 WMOFAudio.startSong=async name=>{const special=['trip-started','trip-started-early','trip-started-late','trip-ended'].includes(name);seasonalAudioTrace.push({type:'song',name,at:performance.now()});return{hasChime:true,chimeEndsInMs:special?1000:0,speechStartsInMs:WMOFSeasonalTheme.active&&special?1000:null,finished:new Promise(r=>setTimeout(()=>r({reason:'ended'}),special?9000:0))};};
 WMOFAudio.speak=(text,options={})=>{seasonalAudioTrace.push({type:'speech',text,at:performance.now()});queueMicrotask(()=>options.onEnd?.());return true;};
 await WMOFSeasonalTheme.setPreference('halloween',{persist:false});
});
await op(()=>WMOFActions.openGoalEditor({scope:'trip'}));await p.waitForFunction(()=>document.querySelector('#numberPadDialog')?.open);await p.clock.runFor(700);
let trace=await p.evaluate(()=>seasonalAudioTrace);assert(trace.some(e=>e.type==='song'&&e.name==='keypad-open'),'opening chord requested');assert(!trace.some(e=>e.reason==='number-pad-ambient'),'no default dual-tone drone');
await p.evaluate(()=>WMOFActions.clearNumberPadValue());await p.locator('[data-number="1"]').hover();await p.mouse.down();await p.clock.runFor(500);trace=await p.evaluate(()=>seasonalAudioTrace);assert(trace.some(e=>e.type==='tone'&&e.reason==='number-pad'));const stops=trace.filter(e=>e.type==='tone-stop').length;await p.mouse.up();await p.clock.runFor(100);assert((await p.evaluate(()=>seasonalAudioTrace)).filter(e=>e.type==='tone-stop').length>stops,'pointerup releases held voice');
await op(()=>WMOFActions.resetNumberPadValue());const before=await p.evaluate(()=>seasonalAudioTrace.filter(e=>e.type==='tone').length);await p.locator('#numberPadConfirm').dispatchEvent('pointerdown',{pointerId:9});assert.equal(await p.evaluate(()=>seasonalAudioTrace.filter(e=>e.type==='tone').length),before+1,'OK has positional sound');await p.locator('#numberPadConfirm').dispatchEvent('pointerup',{pointerId:9});
await op(()=>WMOFActions.cancelNumberPadEdit());await p.clock.runFor(700);await p.evaluate(()=>seasonalAudioTrace=[]);
for(const theme of ['default','halloween','christmas']){
 await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);await op(()=>WMOFActions.openStandardTimeSettings({tripScope:true}));await p.waitForSelector('#numberPadDialog[open]');await op(()=>WMOFActions.enterNumberPadDigit('1'));await p.clock.runFor(500);const before=await p.evaluate(()=>seasonalAudioTrace.filter(e=>e.type==='tone').length);await p.locator('#numberPadConfirm').dispatchEvent('pointerdown',{pointerId:19});await p.clock.runFor(50);assert.equal(await p.evaluate(()=>seasonalAudioTrace.filter(e=>e.type==='tone').length),before+(theme==='default'?1:0),'Default Start Trip OK uses its dual tone; seasonal OK uses catalog silence in '+theme);await p.locator('#numberPadConfirm').dispatchEvent('pointercancel',{pointerId:19});await op(()=>WMOFActions.cancelNumberPadEdit());await p.clock.runFor(500);
}
for(const theme of ['halloween','christmas']){
 await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);
 assert.equal(await p.evaluate(async()=>{const c=new OfflineAudioContext(1,4410,44100),entry={nodes:new Set()};await WMOFHalloweenAudio.touchtones(c,c.destination,[941,1477],1,entry,{source:'new-trip',keypadSession:{},control:'confirm'});return entry.nodes.size;}),0,'real seasonal adapter creates no voices for configured silent OK');
}
await op(()=>WMOFSeasonalTheme.setPreference('halloween',{persist:false}));await p.evaluate(()=>seasonalAudioTrace=[]);
await op(()=>clockTimer.start({standardTime:'0:02:00'}));await p.clock.runFor(2300);
trace=await p.evaluate(()=>seasonalAudioTrace);const start=trace.find(e=>e.type==='song'&&/^trip-started/.test(e.name)),speech=trace.find(e=>e.type==='speech'&&/trip started/i.test(e.text)&&start&&e.at>=start.at);assert(start&&speech,'start cue and speech both occur');assert(speech.at-start.at>=990&&speech.at-start.at<1050,'speech follows one-second cue mark, not nine-second tail: '+JSON.stringify({start,speech}));
assert.equal(trace.filter(e=>e.type==='song'&&/^trip-started/.test(e.name)).length,1,'no extra start song');assert.deepEqual(f.errors,[]);console.log('PASS seasonal numberpad opening, no ambient dual tone, held key release, positional OK and silent programmatic Reset and one-second trip-start speech handoff');
}finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1});
