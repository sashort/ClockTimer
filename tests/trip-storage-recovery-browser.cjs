const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const f=await fixture({input:'transcript'});
 try {
  const p=f.page,operation=require('./retained-page-operation.cjs')(p);
  // Exercise a genuinely full disk: every IndexedDB write fails.
  await p.context().route('**/PersistenceWorker.js*',route=>{
   const source=fs.readFileSync(path.resolve('PersistenceWorker.js'),'utf8').replace('const db = await openDatabase();',
    `if(operation==='batch')throw Object.assign(new Error('Quota exceeded'),{name:'QuotaExceededError'});\n    const db = await openDatabase();`);
   return route.fulfill({contentType:'text/javascript',body:source});
  });
  await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.clocktimerAppReady==='true');
  await operation(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));document.querySelector('#percentageDisplayBar').click();document.querySelector('#actionDisplayCompact').click();});
  await operation(()=>WMOFCoordinator.run('start-first',()=>clockTimer.start({standardTime:'1:00:00'})));
  await p.clock.runFor(10000);
  let offline=true,queueSettingsWrites=0,holdRecovery=false,releaseRecovery;
  await p.route('**/api/**',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.pathname.endsWith('/settings/')&&request.method()==='PATCH'&&Object.hasOwn(request.postDataJSON().changes||{},'wmof.clock.completedTrips'))queueSettingsWrites++;
   if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();
   if(!offline&&holdRecovery&&url.pathname.endsWith('/trip-events/')&&request.method()==='POST')await new Promise(resolve=>releaseRecovery=resolve);
   return offline?route.abort('internetdisconnected'):route.fallback();
  });
  const transition=await operation(()=>WMOFCoordinator.run('end-and-start-offline',async()=>{
   await clockTimer.stop();await clockTimer.resetCompletedTrip();await clockTimer.prepareTrip();return clockTimer.start({standardTime:'1:00:00'});
  }));
  assert(transition,'combined transition must succeed with network and disk unavailable');
  const warning=p.locator('.trip-recovery-warning');
  await p.waitForFunction(()=>document.querySelector('.trip-recovery-warning strong')?.textContent.includes('Trip end and next start'));
  assert(await warning.isVisible());assert.equal(await p.locator('#scopeConnectionButton').evaluate(e=>e.hidden),false);
  await p.waitForFunction(()=>/Next save attempt in \d+s/.test(document.querySelector('.trip-recovery-warning')?.textContent));
  assert.match(await warning.innerText(),/Next save attempt in \d+s/);
  await p.clock.runFor(1100);
  await warning.locator('span').filter({hasText:/Next save attempt in (?:[5-9]|1[0-5])s/}).waitFor();
  const countdownSeconds=text=>Number(text.match(/Next save attempt in (\d+)s/)?.[1]??NaN);
  const beforeCountdown=countdownSeconds(await warning.locator('span').innerText());
  let afterCountdown=beforeCountdown;
  // The first in-flight recovery may settle during the first tick and start
  // its fresh 15-second wait. Check countdown progress after that settlement.
  for(let tick=0;tick<3&&!(afterCountdown<beforeCountdown);tick++){
   await p.clock.runFor(1100);
   await warning.locator('span').filter({hasText:/Next save attempt in \d+s/}).waitFor();
   afterCountdown=countdownSeconds(await warning.locator('span').innerText());
  }
  assert(afterCountdown<beforeCountdown,'countdown decreases while memory fallback is active: '+JSON.stringify({beforeCountdown,afterCountdown,text:await warning.locator('span').innerText()}));
  assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),true);
  assert.equal(await p.evaluate(()=>WMOFCoordinator.lockCount),0,'storage fallback releases interaction locks');
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'offline recovery does not put a login modal over trip controls');
  assert.equal(await p.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});return dispatchEvent(event);}),false,'unsaved memory state guards page unload');
  await p.clock.runFor(1000);
  await operation(()=>WMOFCoordinator.run('short-break-offline',()=>clockTimer.startInterval('break',60000,{breakType:'short'},15000,15000)));
  await p.clock.runFor(1000);
  assert.match(await warning.innerText(),/Short break start acknowledged, not saved/);
  assert.equal(await p.evaluate(()=>clockTimer.getActiveIntervalState().phase),'start-buffer');
  await p.clock.fastForward(76000);
  assert.equal(await p.evaluate(()=>clockTimer.getActiveIntervalState().phase),'end-buffer','failed saves never restart or freeze buffers');
  await operation(()=>WMOFCoordinator.run('end-break-offline',()=>clockTimer.endInterval()));
  await p.clock.runFor(1000);
  assert.match(await warning.innerText(),/Short break end acknowledged, not saved/);
  await operation(()=>WMOFCoordinator.run('down-offline',()=>clockTimer.startInterval('down')));
  await p.clock.runFor(1000);
  assert.match(await warning.innerText(),/Down time start acknowledged, not saved/);
  await operation(()=>WMOFCoordinator.run('end-down-offline',()=>clockTimer.endInterval()));
  await p.clock.runFor(1000);
  assert.match(await warning.innerText(),/Down time end acknowledged, not saved/);
  assert.equal(await p.locator('#loginDialog').evaluate(e=>e.open),false,'automatic retries remain nonblocking');
  assert.equal(queueSettingsWrites,0,'the completed queue never uses the account settings API');
  offline=false;holdRecovery=true;await p.clock.fastForward(16000);
  for(let attempt=0;attempt<100&&!releaseRecovery;attempt++)await p.waitForTimeout(50);
  assert(releaseRecovery,'the 15-second background timer resumes pending uploads');
  assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online');
  assert(await warning.isVisible(),'session reconnection alone cannot hide unacknowledged changes');
  assert.match(await warning.innerText(),/Retrying save/,'in-flight retries replace countdown');
  holdRecovery=false;releaseRecovery();
  await p.waitForFunction(()=>!clockTimer.hasTemporaryTripChanges);await p.clock.runFor(500);
  assert.equal(await warning.isVisible(),false,'server confirmation clears warning despite persistent disk quota failure');
  assert.equal(await p.evaluate(()=>clockTimer.uiState.trip_active),true,'the next trip remains running after recovery');
  assert.equal(await p.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});return dispatchEvent(event);}),true,'saved state no longer guards unload');
  await p.evaluate(()=>{
   window.recoveryMutations=0;
   window.recoveryObserver=new MutationObserver(records=>recoveryMutations+=records.length);
   recoveryObserver.observe(document.querySelector('.trip-recovery-warning'),{attributes:true,childList:true,subtree:true,characterData:true});
  });
  await p.clock.runFor(2200);
  assert.equal(await p.evaluate(()=>{recoveryObserver.disconnect();return recoveryMutations;}),0,'normal ticks must not churn the hidden recovery warning DOM');
  await p.evaluate(()=>{
   window.recoveryCaption={event:'trip.started',previousTripUnsaved:true};
   Object.defineProperty(clockTimer,'hasTemporaryTripChanges',{configurable:true,get:()=>true});
   Object.defineProperty(clockTimer,'temporaryTripAction',{configurable:true,get:()=>recoveryCaption});
   clockTimer.dispatchEvent(new CustomEvent('tripRecoveryStatusChanged'));
  });
  let checkedLayouts=0;
  for(const theme of ['default','halloween']){
   await operation(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);
   for(const width of [320,390]){
    await p.setViewportSize({width,height:width===320?568:844});
    for(const display of ['Classic','Bar'])for(const actions of ['Full','Compact']){
     await p.evaluate(({display,actions})=>{document.querySelector('#percentageDisplay'+display).click();document.querySelector('#actionDisplay'+actions).click();},{display,actions});
     await p.clock.runFor(800);
     for(const action of [{event:'trip.started',previousTripUnsaved:true},{event:'interval.deleted',type:'down'}]){
      await p.evaluate(action=>{recoveryCaption=action;clockTimer.dispatchEvent(new CustomEvent('tripRecoveryStatusChanged'));},action);
      await p.clock.runFor(500);await p.waitForTimeout(50);
      const geometry=await warning.evaluate(w=>{const b=w.getBoundingClientRect(),t=w.querySelector('strong'),s=w.querySelector('span'),r=document.querySelector('.trip-summary').getBoundingClientRect();return{width:innerWidth,height:b.height,text:t.textContent,titleHeight:t.getBoundingClientRect().height,inside:w.scrollWidth<=w.clientWidth&&s.getBoundingClientRect().bottom<=b.bottom-5,bottom:b.bottom,summaryTop:r.top,rootRecovery:document.querySelector('#app').hasAttribute('data-trip-recovery'),headerVariable:getComputedStyle(document.querySelector('#app')).getPropertyValue('--app-header-height'),rows:getComputedStyle(document.querySelector('#app')).gridTemplateRows,summaryParent:document.querySelector('.trip-summary').parentElement.className,summaries:[...document.querySelectorAll('.trip-summary')].map(e=>({top:e.getBoundingClientRect().top,parent:e.parentElement.className})),inline:document.querySelector('#app').style.cssText};});
      assert(geometry.text&&geometry.titleHeight>0&&geometry.inside&&geometry.bottom+14<=geometry.summaryTop,JSON.stringify({theme,display,actions,...geometry}));
      checkedLayouts++;
     }
    }
   }
  }
  assert.deepEqual(f.errors,[]);
  console.log('PASS '+checkedLayouts+' worst-case caption/layout combinations across both themes, Classic/Bar and Full/Compact');
  console.log('PASS real quota failure: combined trip end/start, buffered Break/Down actions, continuous buffers, warning, cloud, unload guard and online recovery');
 } finally {await f.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});


