const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
 try{
  const p=f.page,op=require('./retained-page-operation.cjs')(p),writes=[];
  p.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/trips/')&&!['GET','HEAD'].includes(r.method()))writes.push(r.url());});
  await op(async()=>{
   await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();
   while(!WMOFAccountSettings.loaded||document.documentElement.dataset.layoutSettingsPending==='true')await new Promise(r=>setTimeout(r,20));
   await clockTimer.start({standardTime:'1:00:00'});
  });
  const button=p.locator('#restartBreakTimerButton');
  await op(()=>WMOFActions.openBreakMenu());await p.clock.runFor(11000);
  await op(()=>WMOFActions.chooseBreakType('break'));
  const before=writes.length;
  await button.click();await p.clock.runFor(100);
  assert.match(await button.innerText(),/Restart/);assert.equal(await button.getAttribute('aria-label'),'Restart countdown');
  assert.equal(writes.length,before,'Restart only changes the uncommitted preview');
  assert.equal(await p.locator('#breakTypeOK').isDisabled(),false,'selected break and OK readiness survive Restart');
  assert.equal(await p.locator('[data-break-type=break]').getAttribute('class'),'break-type-button speech-focused');
  for(const selector of ['#breakDialog .break-picker-buffer-preview > output','.pending-break-main-preview > output'])assert.equal(await p.locator(selector).innerText(),'2:30','both previews restart immediately');
  await p.clock.runFor(2000);await op(()=>WMOFActions.confirmBreakType());await p.clock.runFor(400);
  let interval=await p.evaluate(()=>clockTimer.getActiveIntervalState());
  assert.equal(interval.intervalType,'break');assert(interval.elapsedMilliseconds>=2000&&interval.elapsedMilliseconds<4000,'confirmed break uses restarted timestamp '+JSON.stringify(interval));
  await op(()=>clockTimer.endInterval());await op(()=>WMOFActions.startDownTime());
  await op(()=>WMOFActions.openBreakMenu('down-break'));await p.clock.runFor(12000);
  await op(()=>WMOFActions.chooseBreakType('lunch'));await button.click();await p.clock.runFor(100);
  await op(()=>WMOFActions.confirmBreakType());await p.clock.runFor(3000);
  assert(await p.locator('#downBreakBufferDialog').isVisible());
  assert.equal(await p.evaluate(()=>clockTimer.getActiveIntervalState().intervalType),'down','Restart does not stop Down before confirmation');
  assert.match(await p.locator('#downBreakBufferDialog output').innerText(),/2:2[678]/,'buffer choice inherits restarted countdown');
  await p.locator('[data-start-buffer-choice=true]').click();await p.clock.runFor(400);
  interval=await p.evaluate(()=>clockTimer.getActiveIntervalState());
  assert.equal(interval.intervalType,'lunch');assert(interval.elapsedMilliseconds<5000,'Down to Lunch carries the restarted timestamp');
  await op(()=>clockTimer.endInterval());
  // Voice-only selection has no preemptive touch timer to restart.
  await op(()=>WMOFActions.openBreakStartMenu());await p.clock.runFor(300);
  assert.equal(await button.isVisible(),false);
  await op(()=>document.querySelector('#breakDialog').close());await p.clock.runFor(300);
  assert.equal(await op(()=>WMOFActions.setBreakTimerStart()),false,'closed picker cannot restart a stale timer');
  await op(()=>WMOFActions.openBreakMenu());await p.clock.runFor(500);
  assert.equal(await button.isVisible(),true,'touch picker restores Restart after voice selection');
  assert.equal(await p.locator('#breakTypeOK').isDisabled(),true,'Restart is independent of choosing a break');
  for(const theme of ['default','halloween','christmas']){
   await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);
   for(const width of [320,390,412]){
    await p.setViewportSize({width,height:844});await p.clock.runFor(400);
    const fit=await button.evaluate(e=>{
     const r=e.getBoundingClientRect(),d=e.closest('dialog').getBoundingClientRect(),ok=document.querySelector('#breakTypeOK').getBoundingClientRect();
     return {contained:r.left>=d.left&&r.right<=d.right,fit:e.scrollWidth<=e.clientWidth+1,sameRow:Math.abs(r.top-ok.top)<1,height:r.height};
    });
    assert(fit.contained&&fit.fit&&fit.sameRow&&fit.height>=44,theme+' '+width+' compact footer '+JSON.stringify(fit));
   }
   await p.setViewportSize({width:390,height:844});
   await op(()=>WMOFActions.chooseBreakType('break'));await button.click();await p.clock.runFor(300);
   console.log('BREAK_RESTART_IMAGE '+theme+' '+(await p.locator('#breakDialog').screenshot()).toString('base64'));
  }
  await op(()=>document.querySelector('#breakDialog').close());await p.clock.runFor(400);
  assert.equal(await p.locator('.pending-break-main-preview').isVisible(),false,'cancel removes the temporary countdown');
  assert.equal(await p.evaluate(()=>WMOFCoordinator.lockCount),0);
  assert.deepEqual(f.errors,[]);
  console.log('PASS countdown restart, selection, both previews, exact committed anchors, Down continuity, voice exclusion, cancellation and three-theme mobile footer');
 }finally{await f.close();}
})().catch(e=>{console.error(e);process.exit(1);});
