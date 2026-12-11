import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const windows=read('api/audio/themes/christmas/windows.json'),library=read('api/audio/instruments/library.json');
const score=read('docs/christmas-keypad-score.json').events;
assert.deepEqual(windows.windows.numberpad.controls.press.sequence.beats,score.map(e=>e.beat));
function setup(){
 const timers=new Map(),sources=[],gains=[];let serial=0;
 const scope=vm.createContext({console,URLSearchParams,WMOFSeasonalTheme:{active:true,theme:'christmas'},
  setTimeout(fn,ms){timers.set(++serial,{fn,ms});return serial;},clearTimeout(id){timers.delete(id);},
  fetch:async url=>({ok:true,json:async()=>url.includes('windows.json')?windows:library,arrayBuffer:async()=>new ArrayBuffer(4)})});
 vm.runInContext(fs.readFileSync('api/audio/HalloweenAudio.js','utf8'),scope);
 const param=()=>({value:0,events:[],setValueAtTime(v,t){this.events.push(['set',v,t]);},linearRampToValueAtTime(v,t){this.events.push(['ramp',v,t]);},setTargetAtTime(){},cancelAndHoldAtTime(t){this.events.push(['cancel',t]);}});
 const context={currentTime:0,destination:{},decodeAudioData:async()=>({duration:4}),
  createGain(){const n={gain:param(),connect(){},disconnect(){}};gains.push(n);return n;},
  createBufferSource(){const n={playbackRate:param(),connect(){},disconnect(){},addEventListener(){},start(t){this.at=t;},stop(t){(this.stops||=[]).push(t);}};sources.push(n);return n;}};
 const api=scope.WMOFHalloweenAudio,token={autoplay:true};
 const press=async(time,extra={})=>{context.currentTime=time;const entry={nodes:new Set()};await api.touchtones(context,context.destination,[697,1209],1,entry,{source:'trip-goal',keypadSession:token,control:'digit',...extra});return entry;};
 const drain=async()=>{for(let i=0;i<500;i++)await Promise.resolve();};
 return{api,token,context,sources,gains,timers,press,drain};
}
for(const bpm of [60,80,120,200]){
 const f=setup(),seconds=60/bpm;
 await f.api.prepare(f.context);
 for(let i=0;i<3;i++){const entry=await f.press((score[i].beat-score[0].beat)*seconds,{control:i===1?'meridiem':'digit'});entry.releaseAudioNodes?.();}
 await f.drain();assert(Math.abs(f.token.bpm-bpm)<.001);
 const count=score.reduce((n,e)=>n+e.notes.length,0);
 assert.equal(f.sources.length,count,'all 20 complete chords scheduled exactly once');
 let index=0;for(const event of score){for(const note of event.notes){const node=f.sources[index++];assert(Math.abs(node.at-(event.beat-score[0].beat)*seconds)<1e-8,`${bpm} BPM score timing`);}}
 const before=f.sources.length;await f.press(3*seconds);await f.press(30*seconds);
 assert.equal(f.sources.length,before,'typing during/after playback never doubles or loops');
 const last=f.sources.at(-1);assert(last.stops[0]>last.at,'last chord releases naturally');
 f.context.currentTime=.4;f.api.stopSequence(f.token);
 assert(last.stops.at(-1)<last.stops[0],'closing pad stops future scheduled notes');
 await f.press(.5);assert.equal(f.sources.length,before,'late async input cannot resurrect a closed session');
}
{
 const f=setup();for(const t of [0,.27,.3,.75,1.12])await f.press(t);await f.drain();
 assert(f.token.bpm>=40&&f.token.bpm<=240,'irregular opening uses a bounded estimate by the fifth press');
 f.api.cancelPending(true);assert.equal(f.token.closed,true,'theme/global stop cancels the session');
}
{
 const f=setup();await f.press(0);await f.press(.1875);await f.press(.375);f.api.stopSequence(f.token);await f.drain();
 assert.equal(f.sources.length,9,'closing during sample preparation prevents automatic notes');
}
{
 const f=setup();await f.press(0,{source:'approved-down-time'});await f.press(.1875,{source:'approved-down-time'});await f.press(.375,{source:'approved-down-time'});await f.drain();
 assert.equal(f.token.bpm,undefined,'Down approval remains positional');assert.equal(f.sources.length,6);
}
console.log('PASS score-aware tap tempo, automatic complete phrase, no duplicates/loops, close/theme cancellation and Down exception');
