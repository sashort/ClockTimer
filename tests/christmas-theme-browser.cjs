const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),fixture=require('./order-filler-master-fixture.cjs');
const out=path.resolve(__dirname,'../../outputs/christmas-implemented');fs.mkdirSync(out,{recursive:true});
(async()=>{const f=await fixture({input:'transcript'}),p=f.page,op=require('./retained-page-operation.cjs')(p);try{
 await p.route('**/api/audio/samples/*.wav*',route=>{const url=new URL(route.request().url());return route.fulfill({body:fs.readFileSync(path.join(__dirname,'..',url.pathname.slice(1))),contentType:'audio/wav'});});
 let settings={version:1,orderFiller:{'wmof.clock.theme':'default','wmof.clock.graphicalSettings':JSON.stringify({tripColor:'#1234ff'})}};
 await p.route('**/api/settings/',r=>{if(r.request().method()==='PATCH'){const b=r.request().postDataJSON();settings[b.namespace]={...settings[b.namespace],...b.changes};}return r.fulfill({json:{userId:2,settings}});});
 await p.route('**/api/trips/**',r=>{const q=new URL(r.request().url());if(q.searchParams.get('result')==='list')return r.fulfill({json:{trips:[],verbose:true}});return r.fulfill({json:{tripId:41,tripCount:0,standardTimeMilliseconds:0,actualTimeMilliseconds:0,countedTimeMilliseconds:0,aggregateBreakdown:{production:{tripCount:0,standardTimeMilliseconds:0,actualTimeMilliseconds:0,countedTimeMilliseconds:0},nonProduction:{trips:[]}}}});});
 await op(async()=>{await clockTimer.connect('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 const saved=settings.orderFiller['wmof.clock.graphicalSettings'];
 await p.locator('#menuButton').click();await p.locator('#settingsMenuButton').click();await p.locator('#themesMenuButton').click();await p.locator('label.christmas-theme-option').click();
 await p.waitForFunction(()=>WMOFSeasonalTheme.theme==='christmas'&&!document.querySelector('#christmasThemeToggle').disabled);
 assert.equal(settings.orderFiller['wmof.clock.theme'],'christmas');assert.equal(await p.locator('#halloweenThemeToggle').isChecked(),false);
 await p.evaluate(()=>document.querySelector('#mainMenu').hidePopover());
 await op(async()=>{document.querySelector('#actionDisplayCompact').click();document.querySelector('#percentageDisplayBar').click();await WMOFLayoutMotion.whenSettled();await clockTimer.start({standardTime:'0:30:00'});});await p.clock.runFor(1000);
 assert(await p.locator('.goal-bar-avatar.is-santa .christmas-santa').count());assert.equal(await p.locator('.halloween-skull').count(),0);
 const bounds=[];
 for(const size of [{width:360,height:740},{width:390,height:844},{width:430,height:932}]){
  await p.setViewportSize(size);
  for(const actions of ['Full','Compact'])for(const percent of ['Classic','Bar']){
   await op(async({actions,percent})=>{document.querySelector('#actionDisplay'+actions).click();document.querySelector('#percentageDisplay'+percent).click();await WMOFLayoutMotion.whenSettled();},{actions,percent});await p.clock.runFor(1300);
   const result=await p.evaluate(()=>{const c=document.querySelector('clock-timer'),root=testShadows.get(c),face=root.querySelector('#clock-face').getBoundingClientRect(),w=root.querySelector('.christmas-wreath').getBoundingClientRect(),r=document.querySelector('.clock-region').getBoundingClientRect();return{face:face.toJSON(),wreath:w.toJSON(),region:r.toJSON(),cx:Math.abs(face.x+face.width/2-w.x-w.width/2),cy:Math.abs(face.y+face.height/2-w.y-w.height/2),fits:getComputedStyle(root.querySelector('.christmas-wreath')).visibility==='hidden'||(w.left>=r.left-1&&w.right<=r.right+1&&w.top>=r.top-1&&w.bottom<=r.bottom+1)};});
   assert(result.cx<1&&result.cy<1,JSON.stringify(result));assert(result.fits,'wreath clips: '+JSON.stringify({size,actions,percent,result}));bounds.push({size,actions,percent,...result});
  }
 }
 await p.screenshot({path:path.join(out,'main.png')});
 await op(()=>WMOFActions.openGoalEditor({scope:'total'}));await p.waitForSelector('#numberPadDialog[open]');await p.screenshot({path:path.join(out,'numberpad.png')});
 await op(()=>WMOFActions.switchNumberPadToVoice());await p.waitForSelector('#voiceEntrySurface[open]');await p.screenshot({path:path.join(out,'voicepad.png')});await p.locator('#voiceEntryTouch').click();await p.waitForSelector('#numberPadDialog[open]');await p.locator('#numberPadCancel').click();
 const mic=await p.evaluate(()=>{const bar=testShadows.get(document.querySelector('speech-mic-bar'));return getComputedStyle(bar.querySelector('#mic')).backgroundColor;});assert(!/^rgba?\(0, (30|83),/.test(mic),'microphone retained blue');
 for(const [kind,pose] of [['break','break'],['down','down']]){
  await op(kind=>clockTimer.startInterval(kind,kind==='break'?900000:undefined),kind);await p.clock.runFor(1800);
  assert.equal(await p.locator('.goal-bar-avatar').getAttribute('data-pose'),pose);
  assert(await p.locator(kind==='down'?'.goal-bar-avatar.is-grinch .christmas-grinch':'.goal-bar-avatar.is-santa .christmas-santa').count());await p.screenshot({path:path.join(out,kind+'.png')});
  if(kind==='break'){const geometry=await p.locator('.goal-bar-avatar').evaluate(e=>({x:e.querySelector('.rig-head').getAttribute('cx'),y:e.querySelector('.rig-head').getAttribute('cy'),santa:e.querySelector('.christmas-santa').getAttribute('transform')}));assert.equal(geometry.santa,`translate(${Number(geometry.x)} ${Number(geometry.y)})`);}
  await op(()=>clockTimer.endInterval());await p.clock.runFor(1500);assert(await p.locator('.goal-bar-avatar.is-santa .christmas-santa').count());assert.equal(await p.locator('.is-grinch,.christmas-grinch').count(),0);
 }
 await p.locator('#scopeToggle').click();await p.locator('#scopeToggleDropdown [data-mode=auto]').click();await p.locator('.auto-pane-actions').waitFor();await p.screenshot({path:path.join(out,'auto.png')});await p.locator('.auto-pane-cancel').click();
 await op(()=>WMOFActions.openTripLog('pointer'));await p.waitForTimeout(400);await p.screenshot({path:path.join(out,'trip-log.png')});await p.evaluate(()=>document.querySelector('#tripLogDialog').close());
 // Render the approved first three-note chord and the unchanged Down pad, held and released.
 const audio=await p.evaluate(async()=>{const results=[];for(const source of ['trip-goal','approved-down-time']){
  const context=new OfflineAudioContext(1,44100*2,44100),entry={nodes:new Set()};await WMOFHalloweenAudio.prepare(context);await WMOFHalloweenAudio.touchtones(context,context.destination,[697,1209],.3,entry,{source,control:'digit'});
  const voices=[...entry.nodes].filter(n=>n instanceof AudioBufferSourceNode).length;const paused=context.suspend(.35),render=context.startRendering();await paused;entry.releaseAudioNodes();await context.resume();const buffer=await render,data=buffer.getChannelData(0);let peak=0,tail=0;for(const n of data)peak=Math.max(peak,Math.abs(n));for(let i=44100;i<data.length;i++)tail=Math.max(tail,Math.abs(data[i]));results.push({source,note:entry.seasonalNote,voices,peak,tail});}return results;});
 for(const key of audio){assert.equal(key.voices,key.source==='approved-down-time'?2:3);assert(key.peak>.001&&key.peak<.98);assert(key.tail<.0001,'released key did not become silent');}
 await op(()=>WMOFSeasonalTheme.setPreference('halloween',{persist:false}));assert.equal(await p.locator('.goal-bar-avatar.is-santa,.goal-bar-avatar.is-grinch,.christmas-grinch').count(),0);assert(await p.locator('.halloween-skull').count());
 await op(()=>WMOFSeasonalTheme.setPreference('default',{persist:false}));assert.equal(await p.locator('.halloween-skull,.christmas-santa').count(),0);assert.equal(await p.evaluate(()=>WMOFSoundCatalog.theme()),'default');
 assert.equal(settings.orderFiller['wmof.clock.graphicalSettings'],saved,'theme changed saved user colors');
 await op(()=>WMOFSeasonalTheme.setPreference('christmas',{persist:false}));
 await p.evaluate(()=>document.querySelector('#openGraphicalSettingsFrame').click());await p.waitForSelector('#clockTimerSettingsFrameDialog[open]');await p.waitForTimeout(900);
 const frame=p.frames().find(frame=>/settings\.(?:html|php)/.test(frame.url()));assert(frame);assert.equal(await frame.evaluate(()=>WMOFSeasonalTheme.theme),'christmas');await p.screenshot({path:path.join(out,'settings.png')});await p.evaluate(()=>document.querySelector('#clockTimerSettingsFrameDialog').close());
 await p.goto(new URL('drop-in.php?theme=christmas',p.url()).href);await p.waitForTimeout(700);assert.equal(await p.evaluate(()=>WMOFSoundCatalog.theme()),'christmas');await p.screenshot({path:path.join(out,'drop-in.png')});
 assert.deepEqual(f.errors,[]);fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({bounds,audio,mic},null,2));console.log('PASS Christmas persistence, exclusive theme switching, 12 responsive layouts, wreath bounds, Santa poses, dialogs, microphone, live layered keypad/release, settings frame and Drop In');
 }finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1});
