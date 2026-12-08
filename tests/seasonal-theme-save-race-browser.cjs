const assert=require('node:assert/strict'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'}),p=f.page,op=require('./retained-page-operation.cjs')(p),held=[];let hold=false,settings={version:1,orderFiller:{'wmof.clock.theme':'default'}};
try{
await p.route('**/api/settings/',async route=>{const request=route.request();if(request.method()==='PATCH'){const body=request.postDataJSON();settings[body.namespace]={...settings[body.namespace],...body.changes};const response=structuredClone({userId:2,settings});if(hold)await new Promise(resolve=>held.push({body,resolve}));await route.fulfill({json:response});}else await route.fulfill({json:{userId:2,settings}});});
await op(async()=>{await clockTimer.connect('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));await clockTimer.start({standardTime:'0:30:00'});await clockTimer.startInterval('down');});
await p.clock.runFor(1800);await p.locator('#menuButton').click();await p.locator('#settingsMenuButton').click();await p.locator('#themesMenuButton').click();await p.clock.runFor(700);
async function nextRequest(){const deadline=Date.now()+5000;while(!held.length){if(Date.now()>deadline)throw Error('Expected queued settings PATCH');await new Promise(r=>setTimeout(r,20));}return held.shift();}
for(const theme of ['christmas','halloween','default']){
 await p.waitForFunction(()=>!document.querySelector('#christmasThemeToggle').disabled);await p.evaluate(()=>document.querySelector('#mainMenu').hidePopover());await p.locator('#menuButton').click();await p.locator('#settingsMenuButton').click();await p.locator('#themesMenuButton').click();await p.locator('label.christmas-theme-option').waitFor({state:'visible'});await p.clock.runFor(700);hold=true;
 await p.evaluate(()=>{globalThis.themeRaceBackground=WMOFAccountSettings.write('orderFiller',{'wmof.clock.themeRaceProbe':'unchanged theme'});});
 const old=await nextRequest();const target=theme==='default'?'halloween':theme;await p.locator('label.'+target+'-theme-option').click();
 assert.equal(await p.evaluate(()=>WMOFSeasonalTheme.theme),theme,'selection applies immediately');
 old.resolve();const selected=await nextRequest();assert.equal(selected.body.changes['wmof.clock.theme'],theme);
 assert.equal(await p.evaluate(()=>WMOFSeasonalTheme.theme),theme,'unrelated older saved response must not revert '+theme);
 assert.equal(await p.locator('#'+target+'ThemeToggle').isChecked(),theme!=='default','checkbox must not revert while theme save is pending');
 await p.clock.runFor(1500);assert.equal(await p.evaluate(()=>WMOFSeasonalTheme.theme),theme,'Down interval ticks must not reapply stale theme');
 hold=false;selected.resolve();await p.waitForFunction(()=>!document.querySelector('#christmasThemeToggle').disabled);assert.equal(await p.evaluate(()=>WMOFSeasonalTheme.theme),theme);assert.equal(settings.orderFiller['wmof.clock.theme'],theme);assert.equal(await p.evaluate(()=>WMOFSoundCatalog.theme()),theme);
 console.log('PASS delayed settings save preserves '+theme+' selection during Down');
}
await p.route('**/api/settings/',route=>route.request().method()==='PATCH'&&route.request().postDataJSON().changes['wmof.clock.theme']==='christmas'?route.fulfill({status:503,json:{message:'Theme save rejected'}}):route.fallback());
assert.equal(await op(()=>WMOFSeasonalTheme.setPreference('christmas').then(()=>null,error=>error.message)),'Theme save rejected');assert.equal(await p.evaluate(()=>WMOFSeasonalTheme.theme),'default','a genuinely rejected theme save still restores the accepted preference');
assert.deepEqual(f.errors,[]);
}finally{hold=false;held.splice(0).forEach(r=>r.resolve());await f.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
