const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
 try{
  const p=f.page,op=require('./retained-page-operation.cjs')(p),output=path.resolve('previews/compact-header-spacing');fs.mkdirSync(output,{recursive:true});
  await op(async()=>{
   await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();
   while(!WMOFAccountSettings.loaded||document.documentElement.dataset.layoutSettingsPending==='true')await new Promise(r=>setTimeout(r,20));
   document.querySelector('#actionDisplayCompact').click();await WMOFLayoutMotion.whenSettled();
   document.querySelector('#percentageDisplayBar').click();await WMOFLayoutMotion.whenSettled();
   clockTimer.configure({goal_type:'auto',trip_goal:'120%',total_goal:'110%',goal_bounding:false,auto_goal:false});
   await clockTimer.start({standardTime:'0:30:00'});
  });
  await p.clock.fastForward(12*60000);await p.clock.runFor(700);
  async function check(winged){
   const g=await p.evaluate(()=>{
    const root=document.querySelector('.compact-top-header'),r=root.getBoundingClientRect(),readouts=root.querySelector('.compact-top-readouts').getBoundingClientRect(),interval=root.querySelector('.compact-top-interval').getBoundingClientRect();
    const cells=[...root.querySelectorAll('.compact-top-cell:not([hidden])')].map(e=>({rect:e.getBoundingClientRect().toJSON(),fits:e.scrollWidth<=e.clientWidth+1})).sort((a,b)=>a.rect.left-b.rect.left);
    const host=root.querySelector('.compact-top-interval > :not([hidden])'),frame=host?.querySelector(':scope > .timer-attention-frame')?.getBoundingClientRect();
    return {rows:document.querySelector('#app').dataset.compactHeaderRows,left:cells[0].rect.left-r.left,right:r.right-cells.at(-1).rect.right,
     gaps:cells.slice(1).map((c,i)=>c.rect.left-cells[i].rect.right),fits:cells.every(c=>c.fits),rowGap:interval.top-readouts.bottom,
     padding:[...['Top','Right','Bottom','Left']].map(s=>parseFloat(getComputedStyle(root)['padding'+s])),
     frame:frame&&{left:frame.left-r.left,right:r.right-frame.right},wings:host?[...host.querySelectorAll(':scope > .break-buffer-side')].map(e=>{const a=e.getBoundingClientRect();return{left:a.left-r.left,right:r.right-a.right};}):[]};
   });
   assert(g.fits,'readouts fit '+JSON.stringify(g));
   for(const value of [...g.padding,g.left,g.right,...g.gaps])assert(Math.abs(value-8)<.6,'uniform eight-pixel outer and cell spacing '+JSON.stringify(g));
   if(winged){
    assert.equal(g.rows,'2');assert(Math.abs(g.rowGap-8)<.6,'eight-pixel row gap '+JSON.stringify(g));
    assert(g.frame&&g.frame.left>=7.5&&g.frame.right>=7.5,'border respects the shared outer padding '+JSON.stringify(g));
    assert.equal(g.wings.length,2);assert(g.wings.every(w=>w.left>=7.5&&w.right>=7.5),'wings remain inside the inset '+JSON.stringify(g));
   }
   return g;
  }
  await check(false);
  await op(()=>WMOFActions.openBreakMenu());await p.clock.runFor(700);await check(true);
  await op(()=>document.querySelector('#breakDialog').close());await p.clock.runFor(700);await check(false);
  await op(()=>clockTimer.startInterval('break',900000,{},150000,150000));await p.clock.runFor(700);
  for(const theme of ['default','halloween','christmas']){
   await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);
   for(const width of [320,390,412])for(const height of [568,844]){
    await p.setViewportSize({width,height});await p.clock.runFor(600);await check(true);
   }
   await p.setViewportSize({width:390,height:844});await p.clock.runFor(700);
   const clip=await p.evaluate(()=>{const a=document.querySelector('.app-header').getBoundingClientRect(),b=document.querySelector('.compact-top-header').getBoundingClientRect();return{x:0,y:Math.floor(a.top),width:innerWidth,height:Math.ceil(b.bottom-a.top)};});
   await p.screenshot({path:path.join(output,theme+'.png'),clip});
  }
  await op(()=>clockTimer.endInterval());await p.clock.runFor(700);await check(false);
  await op(async()=>{document.querySelector('#actionDisplayFull').click();await WMOFLayoutMotion.whenSettled();});await p.clock.runFor(500);
  assert.equal(await p.locator('#app').getAttribute('data-compact-header'),null);
  assert.deepEqual(f.errors,[]);
  console.log('PASS shared eight-pixel padding, cell gaps and row gap, bounded wings/frames, touch preview, three themes, narrow/short screens and Full restoration');
 }finally{await f.close();}
})().catch(e=>{console.error(e);process.exit(1);});
