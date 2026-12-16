const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});try{
 const p=f.page,op=require('./retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));document.querySelector('#percentageDisplayGrid').click();});await p.clock.runFor(1500);
 assert.equal(await p.locator('#app').getAttribute('data-percentage-display'),'grid');
 assert.equal(await p.locator('#app').getAttribute('data-action-display'),'full');
 assert.equal(await p.locator('#goalGrid .goal-grid-row').count(),3);
 assert.equal(await p.locator('#goalGrid .goal-grid-heading [data-goal=standard]').count(),1);
 assert.equal(await p.locator('[data-goal=standard]').isVisible(),false,'Standard stays hidden without an active trip');
 await op(()=>clockTimer.configure({goal_type:'total'}));await p.clock.runFor(400);
 for(const display of ['Classic','Bar','Grid']){
   await p.locator('#percentageDisplay'+display).evaluate(e=>e.click());await p.clock.runFor(700);
   const empty=await p.evaluate(()=>({ui:clockTimer.getUIState(),grid:clockTimer.getGoalGridSnapshot()}));
   assert.equal(empty.ui.time_component.available,false,'empty aggregate has no bank value in '+display);
   assert.match(empty.ui.time_component.text,/^[-—]+$/,'empty aggregate displays dashes in '+display);
   assert.equal(empty.grid.rows.find(row=>row.id==='total').remaining,null);
 }
 await op(()=>clockTimer.configure({goal_type:'trip'}));
 await op(()=>WMOFCoordinator.run('grid-start',()=>clockTimer.start({standardTime:'0:30:00'})));
 await p.clock.runFor(500);assert.equal(await p.locator('[data-goal=standard]').isVisible(),true,'Standard animates into an active trip');
 await p.clock.fastForward(25*60000);await op(()=>clockTimer.configure({trip_goal:'150%',total_goal:'100%'}));await p.clock.runFor(500);
 const read=()=>p.evaluate(()=>clockTimer.getGoalGridSnapshot());
 let s=await read();const trip=s.rows.find(r=>r.id==='trip');assert(trip.remaining<0);assert(s.rows.find(r=>r.id==='total').remaining>0);
 assert.equal(await p.locator('.goal-grid-negative > .goal-grid-row').getAttribute('data-goal'),'trip');
 assert.equal(await p.locator('.goal-grid-nonnegative > .goal-grid-row').getAttribute('data-goal'),'total');
 assert.equal(await p.locator('.goal-grid-divider').isVisible(),true);
 assert.match(await p.locator('[data-goal=trip] .goal-grid-remaining').innerText(),/^−/);
 assert.doesNotMatch(await p.locator('[data-goal=total] .goal-grid-remaining').innerText(),/^\+/);
 assert.equal(await p.locator('[data-goal=trip] .goal-grid-actual').innerText(),Math.ceil(trip.actual)+'%');
 await p.clock.runFor(1000);assert.equal(await p.locator('[data-goal=trip]').evaluate(e=>e.getAnimations().length),0,'steady ticks do not animate');
 for(const mode of ['elapsed','calculated-end','remaining']){
   await op(mode=>WMOFActions.toggleRenderedTime(mode),mode);await p.clock.runFor(500);
   assert.equal((await read()).mode,mode);if(mode==='calculated-end')assert.match(await p.locator('[data-goal=trip] .goal-grid-remaining').innerText(),/\d{1,2}:\d{2}/,'End Time resolves requirement timestamps');assert.equal(await p.locator('.goal-grid-negative > .goal-grid-row').getAttribute('data-goal'),'trip','sort remains signed remaining even when readout changes');
 }
 await p.locator('.goal-grid-time-heading').click();await p.clock.runFor(500);assert.notEqual((await read()).mode,'remaining','header press cycles the readout');
 await op(()=>WMOFActions.toggleRenderedTime('remaining'));
 await p.locator('[data-goal=standard] button').click();await p.clock.runFor(600);assert(await p.locator('#numberPadDialog').isVisible(),'Standard duration is editable');
 await p.locator('#numberPadDialog .number-pad-close').click();await p.clock.runFor(500);
 await p.locator('[data-goal=trip] .goal-grid-target').click();await p.clock.runFor(600);assert(await p.locator('#numberPadDialog').isVisible(),'Trip target opens the goal numberpad');
 await p.locator('#numberPadDialog .number-pad-close').click();await p.clock.runFor(500);
 assert.equal(await p.locator('#goalGrid select').count(),0,'aggregate selection is handled by the top control');
 await op(()=>WMOFActions.changeGoalMode('week'));await p.clock.runFor(1000);
 assert.match(await p.locator('[data-goal=total] .goal-grid-label').innerText(),/^Week \d+$/,'plain aggregate label follows the top selection');
 await op(async()=>{await WMOFActions.changeGoalMode('day');await WMOFActions.changeGoalMode('trip');});await p.clock.runFor(700);
 await op(()=>clockTimer.configure({goal_type:'auto',auto_goal:true,auto_goal_override:'trip'}));await p.clock.runFor(500);
 assert.equal(await p.locator('.goal-grid-sync').isDisabled(),true);assert.equal((await read()).locked,true);assert((await read()).rows.find(row=>row.id==='trip').remaining<0,'Auto ignores Sync and retains configured Trip goal');
 assert.equal(await p.locator('[data-goal=trip]').getAttribute('data-locked'),'true');
 await op(()=>clockTimer.configure({goal_type:'trip',auto_goal:true}));await p.clock.runFor(500);assert.equal((await read()).rows.find(row=>row.id==='trip').goal,100,'Trip Sync shows the derived target, not the saved manual goal');
 await op(()=>clockTimer.configure({goal_type:'trip',auto_goal:false,trip_goal:'100%'}));await p.clock.runFor(500);
 assert.equal(await p.locator('.goal-grid-negative').getAttribute('data-empty'),'true');assert.equal(await p.locator('.goal-grid-divider').isVisible(),false);
 // Exercise exact zero independently of wall-clock sampling and verify stable keyed rows.
 await p.evaluate(()=>{
   const view=new WMOFGoalGrid.GoalGrid(document.querySelector('#app'),{edit(){},sync(){},toggleTime(){},aggregate(){}});view.element.id='zeroGrid';view.element.hidden=false;
   const base={rows:[{id:'standard',standard:1800000,remaining:0},{id:'trip',goal:100,actual:100,remaining:0},{id:'total',goal:100,actual:99,remaining:-1}]};
   view.render(base,{aggregate:'day',scopes:[{id:'day',label:'Day'}]});globalThis.zeroGridView=view;
 });
 assert.equal(await p.locator('#zeroGrid .goal-grid-nonnegative [data-goal=trip]').count(),1,'zero is positive side');
 await p.evaluate(()=>{zeroGridView.element.remove();delete globalThis.zeroGridView;});
 for(const theme of ['default','halloween','christmas']){
   await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);await p.clock.runFor(700);
   assert.equal(await p.locator('#endTripButton').evaluate(e=>getComputedStyle(e).color),'rgb(17, 17, 17)');
   const contrast=await p.locator('.goal-grid-row[data-selected=true]').evaluate(row=>{
     const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');
     const rgb=value=>{context.fillStyle=value;context.fillRect(0,0,1,1);return [...context.getImageData(0,0,1,1).data].slice(0,3);};
     const luminance=values=>values.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
     const bg=luminance(rgb(getComputedStyle(row).backgroundColor)),fg=luminance(rgb(getComputedStyle(row.querySelector('.goal-grid-label')).color));
     return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
   });assert(contrast>=4.5,theme+' selected-row text contrast '+contrast);

   for(const size of [{width:390,height:844},{width:360,height:640}]){
     await p.setViewportSize(size);await p.clock.runFor(800);
     const boxes=await p.evaluate(()=>{const r=q=>document.querySelector(q).getBoundingClientRect().toJSON();return {grid:r('#goalGrid'),actions:r('#tripActionControls'),clock:r('#clockTimer'),mic:r('#speechMicBar')};});
     assert(boxes.actions.bottom<=boxes.grid.top+1,'grid follows Classic actions');assert(boxes.grid.bottom<=boxes.mic.top+1,'grid stays above mic');assert(boxes.clock.bottom<=boxes.mic.top+1,'clock stays above mic');
   }
 }
 await op(()=>WMOFActions.endTrip());await p.clock.runFor(1000);
 assert.equal(await p.locator('[data-goal=standard]').isVisible(),false,'Standard collapses when the trip ends');
 await op(()=>WMOFActions.confirmTripSummary());await p.clock.runFor(700);assert(await p.locator('#numberPadDialog').isVisible());
 await p.locator('#numberPadDialog .number-pad-close').click();await p.clock.runFor(600);
 assert.equal((await read()).active,false);assert.equal(await p.locator('[data-goal=standard]').isVisible(),false,'dismissing the successor numberpad leaves Standard hidden');
 await op(()=>clockTimer.configure({external_standard_time:'8:00:00',external_counted_time:'8:15:00'}));await p.clock.runFor(700);
 assert.equal((await read()).active,false);assert.equal(await p.locator('[data-goal=total] .goal-grid-remaining').getAttribute('data-caption'),'Over By');
 assert.equal(await p.locator('[data-goal=trip] .goal-grid-remaining').innerText(),'—');
 await op(()=>clockTimer.configure({external_counted_time:'7:45:00'}));await p.clock.runFor(500);assert.equal(await p.locator('[data-goal=total] .goal-grid-remaining').getAttribute('data-caption'),'Banked');
 await p.locator('#percentageDisplayClassic').evaluate(e=>e.click());await p.clock.runFor(900);assert.equal(await p.locator('#goalGrid').isVisible(),false);
 assert.deepEqual(f.errors,[]);console.log('PASS grid timing, signed order/zero, editing, aggregate label synchronization, Auto/Sync, idle bank, themes and short-screen fit');
 }finally{await f.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
