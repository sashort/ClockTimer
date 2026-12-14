const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 let offline=false,expired=false,serverError=false,invalidCSRF=false,rejectCommand=false,reads=0,checks=0;
 await p.route('**/api/**',route=>{
  const request=route.request(),url=new URL(request.url());
  if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();
  if(url.pathname.endsWith('/users/')&&request.method()==='GET')reads++;
  if(offline)return route.abort('internetdisconnected');
  if(expired)return route.fulfill({status:401,json:{error:'unauthorized'}});
  if(serverError&&url.pathname.endsWith('/trips/'))return route.fulfill({status:500,json:{message:'Server busy'}});
  if(url.pathname.endsWith('/command-check/')){
   checks++;
   if(invalidCSRF){invalidCSRF=false;return route.fulfill({status:403,json:{error:'invalid_csrf'}});}
   if(rejectCommand)return route.fulfill({json:{accepted:false,reason:'Rejected operation retained for review'}});
  }
  return route.fallback();
 });
 const probe=()=>op(async()=>{try{await clockTimer.calculateTripTotals('2026-12-12T00:00:00Z','2026-12-13T00:00:00Z');}catch{}});
 offline=true;await probe();assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'offline');
 assert.equal(await p.evaluate(()=>clockTimer.hasPendingTripChanges),false,'idle disconnect has no queued trips');
 const before=reads;await p.clock.fastForward(16000);assert(reads>before,'idle disconnect starts the reconnect loop');
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'network loss alone never asks for credentials');
 offline=false;await p.clock.fastForward(16000);await p.waitForFunction(()=>clockTimer.connected&&clockTimer.networkStatus==='online');
 assert.equal(await p.locator('#profileMenuButton').evaluate(e=>e.hidden),false,'authenticated account controls return after automatic reconnect');
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'cookie session resumes automatically');
 serverError=true;await probe();assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online','reachable HTTP 500 is not offline');serverError=false;
 await op(()=>WMOFCoordinator.run('start-with-stale-csrf',()=>clockTimer.start({standardTime:'1:00:00'})));
 invalidCSRF=true;await op(()=>WMOFCoordinator.run('down-with-stale-csrf',()=>clockTimer.startInterval('down')));
 assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online','invalid CSRF is a session issue, not loss of connectivity');
 assert.equal(await p.evaluate(()=>clockTimer.authenticationRequired),false);
 const csrfReads=reads;await p.clock.fastForward(16000);await p.waitForFunction(()=>clockTimer.connected&&!clockTimer.hasPendingTripChanges);
 assert(reads>csrfReads,'CSRF renewal probes the cookie session and syncs queued events');
 assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
 expired=true;await probe();await p.waitForFunction(()=>document.querySelector('#loginDialog').open);
 assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online','confirmed 401 keeps network reachable');
 assert.equal(await p.evaluate(()=>clockTimer.authenticationRequired),true);
 const expiredReads=reads;await p.clock.fastForward(45000);assert(reads>expiredReads,'confirmed expired session keeps checking silently for a usable session');
 expired=false;await p.clock.fastForward(16000);await p.waitForFunction(()=>clockTimer.connected);await p.clock.runFor(1200);
 assert.equal(await p.evaluate(()=>clockTimer.authenticationRequired),false);assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false);
 offline=true;await op(()=>WMOFCoordinator.run('resume-while-offline',()=>clockTimer.endInterval()));
 offline=false;rejectCommand=true;await p.clock.fastForward(16000);await p.waitForFunction(()=>document.querySelector('.trip-recovery-warning')?.textContent.includes('Rejected operation'));
 const rejectedChecks=checks;await p.clock.fastForward(45000);assert.equal(checks,rejectedChecks,'permanent server rejection stops automatic resubmission');
 assert.equal(await p.evaluate(()=>clockTimer.hasPendingTripChanges),true,'rejected data is retained');
 assert(await p.locator('.trip-recovery-retry').isVisible());rejectCommand=false;
 await p.locator('.trip-recovery-retry').click();await p.waitForFunction(()=>!clockTimer.hasPendingTripChanges);
 await p.route('https://wmof.sashort-apps.com/index.php',r=>r.fulfill({contentType:'text/html',body:'Signed out'}));p.on('dialog',d=>d.accept());rejectCommand=false;const loggedOutReads=reads;await p.evaluate(()=>{void WMOFActions.disconnectUser();});await p.waitForURL(url=>!url.pathname.endsWith('/order-filler.php'));assert.equal(reads,loggedOutReads,'deliberate logout exits rather than starting another session');
 console.log('PASS idle reconnect loop, valid session recovery, reachable HTTP errors, CSRF renewal, 401 login pause, rejected-operation retention and deliberate logout');
}finally{await f.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
