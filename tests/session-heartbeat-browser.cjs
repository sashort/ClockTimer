const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await p.context().route('**/PersistenceWorker.js*',route=>route.fulfill({contentType:'text/javascript',body:
  fs.readFileSync(path.resolve('PersistenceWorker.js'),'utf8').replace('const request = indexedDB.open("clocktimer-persistence", 2);',
   `const request = (()=>{throw new DOMException('Disk full','QuotaExceededError');})();`)}));
 await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.clocktimerAppReady==='true');
 let beats=0,offline=false,expired=false,serverError=false,sessionReads=0,hold=false,release;
 await p.route('**/api/session/',async route=>{
  beats++;
  if(hold)await new Promise(resolve=>release=resolve);
  if(offline)return route.abort('internetdisconnected');
  if(expired)return route.fulfill({status:401,json:{error:'unauthorized'}});
  return route.fulfill({status:serverError?500:200,json:serverError?{error:'server_error'}:{userId:2}});
 });
 await p.route('**/api/users/',route=>{if(route.request().method()==='GET')sessionReads++;return offline?route.abort('internetdisconnected'):expired?route.fulfill({status:401,json:{error:'unauthorized'}}):route.fallback();});
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 await p.clock.fastForward(299000);assert.equal(beats,0,'no heartbeat before five minutes');
 await p.clock.fastForward(2000);await p.waitForFunction(()=>clockTimer.connected);
 assert.equal(beats,1,'idle authenticated page sends a heartbeat despite full local storage');
 for(let i=0;i<5;i++)await p.clock.fastForward(301000);
 assert.equal(beats,6,'heartbeats continue beyond the server inactivity window');
 assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online');
 assert.equal(await p.evaluate(()=>clockTimer.authenticationRequired),false);
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
 serverError=true;await p.clock.fastForward(301000);assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online','HTTP 500 is not offline');serverError=false;
 const retryBeats=beats;await p.clock.fastForward(16000);assert.equal(beats,retryBeats+1,'reachable heartbeat failure retries after fifteen seconds');
 // Foreground notifications coalesce with the normal timer while a check is in flight.
 hold=true;await p.clock.fastForward(301000);const before=beats;
 await p.evaluate(()=>{window.dispatchEvent(new Event('pageshow'));document.dispatchEvent(new Event('visibilitychange'));});
 assert.equal(beats,before,'only one heartbeat is in flight');hold=false;release();await p.waitForTimeout(50);
 offline=true;await p.clock.fastForward(301000);await p.waitForFunction(()=>clockTimer.networkStatus==='offline');
 assert.equal(await p.evaluate(()=>clockTimer.authenticationRequired),false,'transport loss must not request login');
 offline=false;const reads=sessionReads;await p.clock.fastForward(16000);await p.waitForFunction(()=>clockTimer.connected);
 assert(sessionReads>reads,'heartbeat transport failure enters the reconnect loop');
 const recoveryBeats=beats;await p.clock.fastForward(2000);
 assert.equal(beats,recoveryBeats+1,'reconnecting reissues the heartbeat that failed');
 expired=true;await p.clock.fastForward(301000);await p.clock.runFor(2000);
 await p.waitForFunction(()=>document.querySelector('#loginDialog').open).catch(async error=>{console.log(await p.evaluate(()=>({auth:clockTimer.authenticationRequired,connected:clockTimer.connected,locks:WMOFCoordinator.lockCount,dialogs:[...document.querySelectorAll('[open]')].map(e=>e.id)})));throw error;});
 assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online','HTTP 401 is reachable but unauthenticated');
 assert.equal(await p.evaluate(()=>clockTimer.authenticationRequired),true);
 const paused=beats;await p.clock.fastForward(601000);assert.equal(beats,paused,'heartbeat stops while authentication is required');
 assert.deepEqual(f.errors,[]);
 console.log('PASS five-minute heartbeat with full disk, long idle session, coalescing, reachable errors, reconnect and confirmed expiry');
}finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
