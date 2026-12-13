const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{const f=await fixture({input:'transcript'}),p=f.page,op=require('./retained-page-operation.cjs')(p),out=path.resolve(__dirname,'../../outputs/christmas-release-checks');fs.mkdirSync(out,{recursive:true});try{
 let settings={version:1,orderFiller:{'wmof.clock.theme':'default'}};
 await p.route('**/api/settings/',r=>{if(r.request().method()==='PATCH'){const b=r.request().postDataJSON();settings[b.namespace]={...settings[b.namespace],...b.changes};}return r.fulfill({json:{userId:2,settings}});});
 await op(async()=>{await clockTimer.connect('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));});
 assert.equal(await p.locator('#settingsSubmenu > .theme-settings-group').count(),1);assert.equal(await p.locator('#visualSettingsSubmenu #themesMenuButton').count(),0);
 const reports=[];
 async function openThemes(){await p.evaluate(()=>document.querySelector('#mainMenu').hidePopover());await p.locator('#menuButton').click();await p.locator('#settingsMenuButton').click();await p.locator('#themesMenuButton').click();await p.locator('label.christmas-theme-option').waitFor({state:'visible'});await p.clock.runFor(700);}
 for(const phase of ['idle','running','break','down']){
  if(phase==='running')await op(()=>clockTimer.start({standardTime:'0:30:00'}));
  if(phase==='break'||phase==='down')await op(kind=>clockTimer.startInterval(kind,kind==='break'?600000:undefined),phase);
  await p.clock.runFor(1800);await openThemes();
  const styles=await p.locator('#themesSubmenu').evaluate(e=>[...e.querySelectorAll('label')].map(label=>{const span=label.querySelector('span'),input=label.querySelector('input'),s=getComputedStyle(span),b=input.getBoundingClientRect();return{fontSize:s.fontSize,fontFamily:s.fontFamily,lineHeight:s.lineHeight,rowHeight:label.getBoundingClientRect().height,checkbox:[b.width,b.height]};}));
  assert.equal(styles.length,3);assert(styles.every(s=>s.rowHeight>=44&&s.checkbox.every(v=>v>=22)),phase+' theme rows must be visible, equal touch targets');assert.deepEqual(styles[0],styles[1],phase+' theme rows have different font/target sizing');
  assert.deepEqual(await p.locator('#themesSubmenu input').evaluateAll(inputs=>inputs.map(e=>({type:e.type,value:e.value}))),['default','halloween','christmas'].map(value=>({type:'radio',value})));
  for(const theme of ['christmas','halloween','default']){
   const target=theme;
   console.log('Theme menu switch',phase,theme);
   await p.locator('label.'+target+'-theme-option').click();
   await p.waitForFunction(theme=>WMOFSeasonalTheme.theme===theme&&![...document.querySelectorAll('#defaultThemeToggle,#halloweenThemeToggle,#christmasThemeToggle')].some(e=>e.disabled),theme);
   assert.equal(await p.locator('#themesSubmenu input:checked').count(),1);assert.equal(await p.locator('#'+theme+'ThemeToggle').isChecked(),true);
   await p.locator('label.'+theme+'-theme-option').click();assert.equal(await p.locator('#'+theme+'ThemeToggle').isChecked(),true,'selected radio cannot toggle off');
   await p.clock.runFor(1600);assert.equal(await p.evaluate(()=>WMOFSeasonalTheme.theme),theme,phase+' theme reverted on interval tick');assert.equal(settings.orderFiller['wmof.clock.theme'],theme);assert.equal(await p.evaluate(()=>WMOFSoundCatalog.theme()),theme,phase+' sound catalog is not synchronized with the selected theme');
  }
  reports.push({phase,styles});await p.screenshot({path:path.join(out,'theme-menu-'+phase+'.png')});await p.evaluate(()=>document.querySelector('#mainMenu').hidePopover());
  if(phase==='break'||phase==='down')await op(()=>clockTimer.endInterval());
 }
 assert.deepEqual(f.errors,[]);fs.writeFileSync(path.join(out,'theme-menu-verification.json'),JSON.stringify(reports,null,2));console.log('PASS Themes outside Visual Settings; equal captions and touch targets; persisted switching while idle/running/Break/Down survives interval ticks');
}finally{await f.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
