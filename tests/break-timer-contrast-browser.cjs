const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./order-filler-master-fixture.cjs');
const out=path.resolve('../outputs/break-timer-contrast');fs.mkdirSync(out,{recursive:true});
function luminance(rgb){return rgb.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);}
function ratio(a,b){a=luminance(a);b=luminance(b);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);}
(async()=>{const f=await fixture({input:'transcript'});const reports=[];try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);await p.setViewportSize({width:390,height:844});
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));await clockTimer.start({standardTime:'0:30:00'});const Real=Date;window.auditNow=Date.now();window.Date=class extends Real{constructor(...a){super(...(a.length?a:[auditNow]));}static now(){return auditNow;}static [Symbol.hasInstance](v){return v instanceof Real;}};await clockTimer.startInterval('lunch',60000,{},15000,15000);});
 for(const [phase,advance] of [['to-lunch',3000],['lunch',15000],['from-lunch',60000]]){
  await p.evaluate(ms=>auditNow+=ms,advance);await p.clock.runFor(1300);
  for(const theme of ['default','halloween','christmas']){
   await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);
   for(const display of ['Classic','Bar','Grid'])for(const action of ['Full','Compact']){
    await p.evaluate(({display,action})=>{document.querySelector('#percentageDisplay'+display).click();document.querySelector('#actionDisplay'+action).click();},{display,action});await op(()=>WMOFLayoutMotion.whenSettled());await p.clock.fastForward(1100);
    const key=[theme,display,action,phase].join('-');
    const labels=await p.evaluate(()=>[...document.querySelectorAll('[data-timer-attention]')].filter(e=>e.checkVisibility()).flatMap(e=>{const surface=e.querySelector('.timer-attention-surface');if(!surface)return[];const bg=getComputedStyle(surface).fill;return [...e.querySelectorAll(':scope > .break-action-label,:scope > .break-action-clock,:scope > output,:scope > span:not(.break-buffer-side)')].filter(n=>n.checkVisibility()&&n.textContent.trim()).map(n=>{const style=getComputedStyle(n);return{text:n.textContent.trim(),color:style.color,ink:style.webkitTextFillColor,background:bg};});}));
    assert(labels.length,key+' renders timer text');
    for(const label of labels){const parse=s=>s.match(/[\d.]+/g).map(Number);label.contrast=ratio(parse(label.ink==='currentcolor'?label.color:label.ink),parse(label.background));}
    reports.push({key,labels});if(display==='Grid'&&action==='Compact')console.log('Audited '+theme+' '+phase);
    if(phase==='to-lunch')await p.screenshot({path:path.join(out,key+'.png')});
   }
  }
 }
 fs.writeFileSync(path.join(out,'contrast.json'),JSON.stringify(reports,null,2));
 const failures=reports.flatMap(r=>r.labels.filter(l=>l.contrast<4.5).map(l=>r.key+': '+l.text+' '+l.contrast.toFixed(2)+':1 ('+l.ink+' on '+l.background+')'));
 assert.deepEqual(failures,[],'All visible break timer captions and countdowns require 4.5:1 contrast');
 assert.deepEqual(f.errors,[]);console.log('PASS break timer contrast across all themes, Classic/Bar/Grid, Full/Compact, and all three buffer phases');
}finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1});
