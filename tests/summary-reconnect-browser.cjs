const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./order-filler-master-fixture.cjs');
(async()=>{for(const mode of ['retry','login']){const f=await fixture({input:'transcript'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 await op(()=>WMOFCoordinator.run('start',()=>clockTimer.start({standardTime:'0:30:00'})));
 await p.clock.fastForward(20*60000);
 let offline=true,logs=[];
 await p.route('**/api/**',route=>{
  const request=route.request(),url=new URL(request.url());
  if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();
  if(offline)return route.abort('internetdisconnected');
  if(url.pathname.endsWith('/trips/')&&request.method()==='GET')return route.fulfill({json:{trips:logs,activeTrip:null}});
  return route.fallback();
 });
 await p.evaluate(()=>clockTimer.addEventListener('tripEnded',e=>globalThis.summaryStop=e.detail.stopTime,{once:true}));
 assert(await op(()=>WMOFActions.endTrip()));
 await p.waitForFunction(()=>document.querySelector('#tripTransitionOverlay').open&&!document.querySelector('#tripTransitionSummaryOk').disabled);
 await p.clock.runFor(1000);
 logs=await p.evaluate(()=>clockTimer.getLocalTripLog());
 assert(logs.length>0,'offline summary retains its completed trip');
 await p.locator('#tripSummaryRetry').waitFor({state:'visible'});assert(await p.locator('#tripSummaryLogin').isVisible());
 if(mode==='retry'&&process.env.SUMMARY_PREVIEW_DIR){fs.mkdirSync(process.env.SUMMARY_PREVIEW_DIR,{recursive:true});await p.screenshot({path:path.join(process.env.SUMMARY_PREVIEW_DIR,'summary-offline.png')});}
 if(mode==='retry')await p.locator('#tripSummaryRetry').click();
 else {
  await p.locator('#tripSummaryLogin').click();await p.clock.runFor(1000);
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),true);
  await op(async()=>{try{await WMOFActions.connectUser('test','test');}catch{}});
 }
 await p.waitForFunction(()=>!document.querySelector('#tripSummaryConnectionError').hidden);
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'failed login returns to the summary');
 assert(await p.locator('#tripSummaryRetry').isVisible());assert(await p.locator('#tripSummaryLogin').isVisible());
 assert(await p.locator('#tripTransitionSummaryOk').isVisible());
 if(mode==='retry'&&process.env.SUMMARY_PREVIEW_DIR)await p.screenshot({path:path.join(process.env.SUMMARY_PREVIEW_DIR,'summary-reconnect-failed.png')});
 offline=false;
 if(mode==='retry')await p.locator('#tripSummaryRetry').click();
 else {await p.locator('#tripSummaryLogin').click();await p.clock.runFor(1000);await op(()=>WMOFActions.connectUser('test','test'));}
 await p.clock.runFor(1500);
 await p.waitForFunction(()=>document.querySelector('#numberPadDialog').open);
 assert.equal(await p.locator('#tripTransitionOverlay').evaluate(e=>e.open),false,'successful summary refresh advances to successor input');
 for(const digit of '3000')await op(digit=>WMOFActions.enterNumberPadDigit(digit),digit);
 assert(await op(()=>WMOFActions.confirmNumberPad()));
 assert.equal(await p.evaluate(()=>Date.parse(clockTimer.captureState().events.find(e=>e.event==='trip.started').timestamp)),await p.evaluate(()=>Date.parse(summaryStop)));
 assert.deepEqual(f.errors,[]);
 console.log('PASS summary '+mode+' failure retains Retry/Login/OK with error; success refreshes results and opens successor with exact previous end');
}finally{await f.close();}}})().catch(e=>{console.error(e);process.exitCode=1;});
