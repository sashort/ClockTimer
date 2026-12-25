const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
 try{
  const p=f.page,op=require('./retained-page-operation.cjs')(p),root=p.locator('.compact-top-header');
  let settings={version:1};
  await p.route('**/api/settings/',async route=>{
   if(route.request().method()==='PATCH'){const body=route.request().postDataJSON();settings={...settings,[body.namespace]:{...settings[body.namespace],...body.changes}};}
   await route.fulfill({json:{userId:2,settings}});
  });
  await p.setViewportSize({width:390,height:844});
  await op(async()=>{
   await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();
   while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));
   document.querySelector('#actionDisplayCompact').click();await WMOFLayoutMotion.whenSettled();
   document.querySelector('#percentageDisplayBar').click();await WMOFLayoutMotion.whenSettled();
  });
  await p.clock.runFor(1200);
  if(!await root.isVisible())console.log('HEADER_BOOTSTRAP',JSON.stringify(await p.evaluate(()=>({app:document.querySelector('#app')?.dataset,header:document.querySelector('.compact-top-header')?.outerHTML,api:typeof WMOFCompactHeader,errors:globalThis.compactHeaderErrors}))),f.errors);
  assert(await root.isVisible());assert.equal(await p.locator('.compact-top-idle').innerText(),'No Trip');
  for(const lock of ['trip','standard',null]){
   await op(lock=>clockTimer.configure({goal_type:'auto',auto_goal_override:lock}),lock);await p.clock.runFor(400);
   const idle=await p.locator('.compact-top-idle').innerText();
   assert.match(idle,/Day.*—/s,'idle Auto shows aggregate regardless of saved lock');
  }
  await op(()=>clockTimer.configure({goal_type:'trip',trip_goal:'120%',total_goal:'110%',auto_goal:false,goal_bounding:false,auto_goal_override:null}));
  await op(()=>WMOFCoordinator.run('compact-header-start',()=>clockTimer.start({standardTime:'0:30:00'})));
  await p.clock.fastForward(20*60000);await p.clock.runFor(500);
  async function check(mode,goalType){
   await op(({mode,goalType})=>{clockTimer.configure({goal_type:goalType});WMOFActions.toggleRenderedTime(mode);},{mode,goalType});await p.clock.runFor(400);
   const result=await p.evaluate(()=>{
    const at=new Date(Number(document.querySelector('.compact-top-header').dataset.renderedAt));
    const grid=clockTimer.getGoalGridSnapshot(at),summary=clockTimer.getSummarySnapshot(at),app=document.querySelector('#app');
    return {grid,summary,cells:[...document.querySelectorAll('.compact-top-cell')].filter(e=>!e.hidden).map(e=>({id:e.dataset.goal,value:e.querySelector('output').textContent,metric:e.querySelector('.compact-top-metric').textContent,order:Number(e.style.order||0)})),rows:app.dataset.compactHeaderRows};
   });
   assert.equal(result.rows,'1');
   const expected=goalType==='auto'?['trip','total']:goalType==='total'?['total']:['trip'];
   assert.deepEqual(result.cells.filter(c=>c.id!=='standard').map(c=>c.id),expected);
   for(const cell of result.cells.filter(c=>c.id!=='standard')){
    const row=result.grid.rows.find(r=>r.id===cell.id);
    assert.equal(cell.value,row.display??await p.evaluate(v=>WMOFGoalGrid.duration(v),row.remaining));
   }
   const standard=result.cells.find(c=>c.id==='standard');
   assert.equal(standard.metric,'Remaining');
   assert.equal(standard.value,await p.evaluate(v=>WMOFGoalGrid.duration(v),goalType==='total'?-result.summary.total.netTimeMilliseconds:result.grid.rows.find(r=>r.id==='standard').remaining));
   if(goalType==='auto'){
    const sorted=result.cells.filter(c=>c.id!=='standard').sort((a,b)=>a.order-b.order);
    const values=sorted.map(c=>result.grid.rows.find(r=>r.id===c.id).remaining);
    assert(values[0]<=values[1],'Auto ordering follows Remaining in every display mode');
   }
  }
  for(const type of ['trip','total','auto'])for(const mode of ['remaining','elapsed','calculated-end'])await check(mode,type);
  await op(()=>clockTimer.configure({goal_type:'total',total_goal:'100%'}));await p.clock.runFor(400);
  assert.deepEqual(await p.locator('.compact-top-cell[data-next=true]').evaluateAll(es=>es.map(e=>e.dataset.goal).sort()),['standard','total'],'aggregate 100% and its Standard balance share next-goal styling');
  for(const lock of ['trip','total','standard']){
   await op(lock=>clockTimer.configure({goal_type:'auto',auto_goal_override:lock}),lock);await p.clock.runFor(350);
   assert.equal(await p.locator('.compact-top-cell[data-locked=true]').getAttribute('data-goal'),lock);
  }
  await op(()=>WMOFActions.toggleRenderedTime('remaining'));await p.clock.runFor(400);
  await p.locator('.compact-top-cell[data-goal=standard]').click();await p.clock.runFor(600);
  assert(await p.locator('#numberPadDialog').isVisible(),'Standard opens its numberpad');
  await p.locator('#numberPadDialog .number-pad-close').click();await p.clock.runFor(600);
  await p.locator('.compact-top-cell[data-goal=trip]').click();await p.clock.runFor(400);
  assert.notEqual(await p.evaluate(()=>clockTimer.getGoalGridSnapshot().mode),'remaining','primary value cycles shared mode');
  await p.locator('#breakButton').click();await p.clock.runFor(600);
  assert(await p.locator('.compact-top-interval .pending-break-main-preview').isVisible(),'pre-break countdown keeps wings in row two');
  await op(()=>document.querySelector('#breakDialog').close());await p.clock.runFor(500);
  await op(()=>clockTimer.startInterval('down'));await p.clock.runFor(700);
  assert.equal(await p.locator('#app').getAttribute('data-compact-header-rows'),'2');
  assert(await p.locator('.compact-top-interval .compact-interval-timer').isVisible());
  await op(()=>clockTimer.endInterval());await p.clock.runFor(500);
  await op(()=>clockTimer.startInterval('lunch',60000));await p.clock.runFor(600);
  assert.equal(await p.locator('#app').getAttribute('data-compact-header-rows'),'2');
  assert.match(await p.locator('.compact-top-interval').innerText(),/Lunch/);
  const output=path.resolve(__dirname,'artifacts/compact-header');fs.mkdirSync(output,{recursive:true});
  for(const theme of ['default','halloween','christmas']){
   await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);await p.clock.runFor(500);
   for(const width of [320,390,430]){
    await p.setViewportSize({width,height:width===320?560:844});await p.clock.runFor(800);
    const geometry=await p.locator('.compact-top-header').evaluate(root=>{
     const bounds=root.getBoundingClientRect();
     return [...root.querySelectorAll('.compact-top-cell:not([hidden])')].map(e=>({width:e.clientWidth,overflow:e.scrollWidth>e.clientWidth+1,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,bounds:[bounds.left,bounds.right],value:e.querySelector('output').getBoundingClientRect().width}));
    });
    for(const item of geometry){assert(!item.overflow,theme+' '+width+' no clipped cells '+JSON.stringify(item));assert(item.value<=item.width,theme+' values fit');}
    await p.screenshot({path:path.join(output,theme+'-'+width+'.png')});
    if(width===390){
     const contrast=await p.locator('.compact-top-header').evaluate(root=>{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      function luminance(color){ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);}
      function ratio(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
      const base=getComputedStyle(root).backgroundColor,values=[];
      for(const cell of root.querySelectorAll('.compact-top-cell:not([hidden])')){
       const style=getComputedStyle(cell),background=style.backgroundColor==='rgba(0, 0, 0, 0)'?base:style.backgroundColor;
       for(const child of cell.querySelectorAll('.compact-top-name,.compact-top-metric,.compact-top-value'))values.push(ratio(getComputedStyle(child).color,background));
      }
      return Math.min(...values);
     });
     assert(contrast>=4.5,theme+' readout contrast '+contrast);
     console.log('COMPACT_HEADER_IMAGE '+theme+' '+(await p.locator('.compact-top-header').screenshot()).toString('base64'));
    }
   }
  }
  await op(()=>clockTimer.endInterval());await p.clock.runFor(500);
  await p.clock.fastForward(2*3600000);await p.clock.runFor(500);
  assert.equal(await p.locator('.compact-top-cell[data-next=true]').count(),0,'all failed goals and Standard have no next-goal styling');
  await op(async()=>{document.querySelector('#actionDisplayFull').click();await WMOFLayoutMotion.whenSettled();});await p.clock.runFor(500);
  assert.equal(await p.locator('#app').getAttribute('data-compact-header'),null);
  assert.equal(await p.locator('.trip-summary > .compact-interval-timer').count(),1,'existing timer restored');
  assert(await p.locator('#standardTimeButton').isVisible(),'Full readouts restored');
  assert.deepEqual(f.errors,[]);console.log('PASS Compact Bar header: idle, Auto locks, all time modes, signed ordering, Standard editor, interval rows, three themes and narrow screens');
 } finally {await f.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
