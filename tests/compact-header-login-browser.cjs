const assert=require('node:assert/strict');
const fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const layouts=[['full','classic'],['full','bar'],['full','grid'],['compact','classic'],['compact','bar']];
 for(const [action,display] of layouts)for(const mode of ['total','auto']){
  const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
  try{
   const p=f.page,op=require('./retained-page-operation.cjs')(p),requests=[];
   let settings={version:1,orderFiller:{
    'wmof.clock.actionDisplay':action,'wmof.clock.percentageDisplay':display,
    'wmof.clock.percentMode':mode,'wmof.clock.tripLogRange':'week',
    'wmof.clock.autoGoalOverride':action==='compact'&&display==='bar'?'trip':null
   }};
   await p.route('**/api/settings/',async route=>{
    if(route.request().method()==='PATCH'){
     const body=route.request().postDataJSON();
     settings={...settings,[body.namespace]:{...settings[body.namespace],...body.changes}};
    }else await new Promise(resolve=>setTimeout(resolve,350));
    await route.fulfill({json:{userId:2,settings}});
   });
   await p.route('**/api/trips/**',async route=>{
    const url=new URL(route.request().url());
    if(!url.searchParams.has('startTime'))return route.fallback();
    const span=Date.parse(url.searchParams.get('endTime'))-Date.parse(url.searchParams.get('startTime'));
    const week=span>6*86400000;
    requests.push({span,week});
    await route.fulfill({json:{aggregateBreakdown:{
     production:{tripCount:week?2:0,standardTimeMilliseconds:week?5400000:0,
      actualTimeMilliseconds:week?3600000:0,countedTimeMilliseconds:week?3600000:0},
     nonProduction:{trips:[]}
    }}});
   });
   await op(async()=>{
    await WMOFActions.connectUser('test','test');
    document.querySelector('#loginDialog').close();
   });
   await p.waitForFunction(()=>WMOFAccountSettings.loaded&&document.documentElement.dataset.layoutSettingsPending==='false');
   await p.clock.runFor(1800);
   await p.waitForFunction(()=>clockTimer.getGoalGridSnapshot().rows.find(r=>r.id==='total')?.actual===150);
   assert.equal(await p.locator('#app').getAttribute('data-action-display'),action);
   assert.equal(await p.locator('#app').getAttribute('data-percentage-display'),display);
   assert(requests.some(r=>r.week),'restored account range fetches its own totals after login');
   assert.equal(await p.locator('#app').getAttribute('data-trip-state'),'ready');
   assert.equal(await p.locator('#app').getAttribute('data-trip-list-state'),'closed','login must not open Trip Log');
   const state=await p.evaluate(()=>clockTimer.getUIState());
   if(display==='grid'){
    assert(await p.locator('#goalGrid').isVisible());
    assert.equal(await p.locator('.goal-grid-row[data-goal=total] .goal-grid-actual').innerText(),'150%');
    assert.match(await p.locator('.goal-grid-row[data-goal=total] .goal-grid-remaining').innerText(),/30:00/);
   }else if(action==='compact'&&display==='bar'){
    assert.match(await p.locator('.compact-top-idle-percent').innerText(),/150.00%/);
    assert.match(await p.locator('.compact-top-idle-time').innerText(),/30:00/);
    if(mode==='auto')assert.equal(state.auto_goal_override,'trip','idle aggregate does not clear saved Trip lock');
    for(const theme of ['default','halloween','christmas']){
     await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);
     for(const size of [{width:390,height:844},{width:320,height:568}]){
      await p.setViewportSize(size);await p.clock.runFor(500);
      const gap=await p.evaluate(()=>document.querySelector('.compact-top-header').getBoundingClientRect().top-document.querySelector('.app-header').getBoundingClientRect().bottom);
      assert(gap>=5.5,`header gap: ${theme} ${size.width}: ${gap}`);
      assert.match(await p.locator('.compact-top-idle-percent').innerText(),/150.00%/);
     }
    }
   }else{
    assert.equal(await p.locator('#renderedTimeValue').innerText(),state.time_component.text);
    assert.equal(await p.locator('#currentPercentValue').textContent(),state.current_percent_component.text);
    if(mode==='total'){
     assert.equal(state.current_percent_component.text,'150.00%');
     assert.match(await p.locator('#renderedTimeValue').innerText(),/30:00/);
    }
   }
   assert.deepEqual(f.errors,[]);
   console.log('PASS delayed account login',action,display,mode,JSON.stringify(requests));
  }finally{await f.close();}
 }
})().catch(error=>{console.error(error);process.exit(1);});
