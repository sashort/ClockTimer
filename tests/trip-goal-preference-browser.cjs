const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
 try{
  const p=f.page,op=require('./retained-page-operation.cjs')(p),saved=new Map([[2,{version:1}],[3,{version:1}]]);let owner=2;
  await p.route('**/api/users/',route=>route.fulfill({json:{csrfToken:'a'.repeat(64),user:{id:owner,username:'test'+owner,permissions:4}}}));
  await p.route('**/api/settings/',route=>{
   let settings=saved.get(owner);
   if(route.request().method()==='PATCH'){
    const body=route.request().postDataJSON();assert.equal(body.userId,owner);
    settings={...settings,[body.namespace]:{...settings[body.namespace],...body.changes}};saved.set(owner,settings);
   }
   return route.fulfill({json:{userId:owner,settings}});
  });
  const goal=()=>p.evaluate(()=>clockTimer.getGoalEditorSnapshot('trip').actual_percent);
  const login=async()=>{
   await op(async()=>{
    await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();
    while(!WMOFAccountSettings.loaded||document.documentElement.dataset.layoutSettingsPending==='true')await new Promise(r=>setTimeout(r,20));
   });
  };
  await login();assert.equal(await goal(),100,'new account defaults to 100%');
  await op(()=>WMOFActions.setTripGoal(123));await op(()=>WMOFAccountSettings.queue);
  assert.equal(saved.get(2).orderFiller['wmof.clock.tripGoal'],'123');
  for(const mode of ['auto','trip']){
   await op(mode=>clockTimer.configure({goal_type:mode}),mode);
   assert.equal(await goal(),123,'Auto and Trip use the same user goal');
  }
  await op(()=>clockTimer.start({standardTime:'0:30:00'}));
  await p.clock.fastForward(60000);await op(()=>clockTimer.stop());
  await op(()=>clockTimer.start({standardTime:'0:20:00'}));assert.equal(await goal(),123,'goal survives another trip');
  await p.clock.fastForward(60000);await op(()=>clockTimer.stop());
  // A derived End Time target must never replace the saved user goal.
  await op(()=>clockTimer.configure({calculated_trip_goal:'140%',calculated_goal_source:'end-time'}));
  await op(()=>WMOFAccountSettings.queue);assert.equal(saved.get(2).orderFiller['wmof.clock.tripGoal'],'123');
  await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.clocktimerAppReady==='true');
  await login();assert.equal(await goal(),123,'goal restored after full page reload');
  assert(!await p.evaluate(()=>clockTimer.getUIState().sync),'restoring a goal does not enable Sync');
  await op(()=>clockTimer.disconnect());owner=3;await login();assert.equal(await goal(),100,'second account does not inherit first account goal');
  await op(()=>WMOFActions.setTripGoal(112));await op(()=>WMOFAccountSettings.queue);
  assert.equal(saved.get(3).orderFiller['wmof.clock.tripGoal'],'112');
  await op(()=>clockTimer.disconnect());owner=2;
  const preferences=JSON.parse(saved.get(2).orderFiller?.['wmof.clock.tripPreferences']||'{}');
  saved.get(2).orderFiller['wmof.clock.tripPreferences']=JSON.stringify({...preferences,syncGoals:true});
  await login();assert.equal(await goal(),123);assert.equal(await p.evaluate(()=>clockTimer.autoSyncTripGoal),true,'settings restoration preserves saved Sync preference');
  await op(()=>clockTimer.configure({trip_goal:null}));await op(()=>WMOFAccountSettings.queue);
  assert.equal(saved.get(2).orderFiller['wmof.clock.tripGoal'],'100','clearing the user goal persists its default');
  assert.deepEqual(f.errors,[]);
  console.log('PASS per-account Trip goal, edits, modes, trips, reload, account isolation, temporary targets and Sync');
 }finally{await f.close();}
})().catch(error=>{console.error(error);process.exit(1);});
