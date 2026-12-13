const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));await WMOFSeasonalTheme.setPreference('christmas',{persist:false});});
 await p.waitForSelector('.christmas-snowflake');
 assert(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--christmas-frost-edge-image').includes('data:image/webp')),'frost uses cached artwork instead of rerasterizing SVG paths');
 await p.evaluate(()=>{
  window.resizeHistory=[];new MutationObserver(()=>resizeHistory.push(document.documentElement.hasAttribute('data-resizing'))).observe(document.documentElement,{attributes:true,attributeFilter:['data-resizing']});
 });
 await p.locator('#menuButton').click();await p.locator('#settingsMenuButton').click();
 await p.clock.runFor(1500);
 assert(await p.evaluate(()=>resizeHistory.includes(true)),'real hamburger geometry animation announces resizing');
 await p.waitForFunction(()=>!document.documentElement.hasAttribute('data-resizing'));
 await p.evaluate(()=>{window.resizeTarget=document.querySelector('#mainMenu');window.finishA=WMOFResizeState.begin(resizeTarget);window.finishB=WMOFResizeState.begin(resizeTarget);});
 assert.equal(await p.locator('.christmas-snowflake').first().evaluate(e=>getComputedStyle(e).animationPlayState),'paused');
 await p.evaluate(()=>finishA());assert.equal(await p.evaluate(()=>resizeTarget.hasAttribute('data-resizing')),true,'overlapping resize keeps its marker');
 await p.evaluate(()=>{finishA();finishB();});
 assert.equal(await p.evaluate(()=>document.documentElement.hasAttribute('data-resizing')),false,'last completion clears the marker once');
 assert.equal(await p.locator('.christmas-snowflake').first().evaluate(e=>getComputedStyle(e).animationPlayState),'running');
 await p.evaluate(()=>{window.resizeMotion=resizeTarget.animate([{width:'280px'},{width:'300px'}],{duration:1000});WMOFResizeState.track(resizeMotion);});
 assert.equal(await p.evaluate(()=>resizeTarget.hasAttribute('data-resizing')),true);
 await p.evaluate(async()=>{resizeMotion.cancel();await Promise.resolve();});
 assert.equal(await p.evaluate(()=>document.documentElement.hasAttribute('data-resizing')),false,'canceling WAAPI animation resumes the atmosphere');
 await p.evaluate(()=>{window.removed=document.createElement('div');removed.style.cssText='position:fixed;width:30px;height:30px;transition:width 1s';document.body.append(removed);removed.getBoundingClientRect();removed.style.width='100px';});
 await p.waitForFunction(()=>removed.hasAttribute('data-resizing'));
 await p.evaluate(()=>removed.remove());await p.waitForFunction(()=>!document.documentElement.hasAttribute('data-resizing'));
 await op(()=>WMOFSeasonalTheme.setPreference('default',{persist:false}));assert.equal(await p.locator('.christmas-atmosphere').count(),0);
 assert.deepEqual(f.errors,[]);console.log('PASS cached frost, real menu resize markers, paused/resumed snow, overlapping resize, cancellation, removed CSS transitions and theme cleanup');
}finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
