const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
 try{
  const p=f.page,op=require('./retained-page-operation.cjs')(p),out=path.resolve('previews/compact-t-header');fs.mkdirSync(out,{recursive:true});
  await op(async()=>{
   await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();
   while(!WMOFAccountSettings.loaded||document.documentElement.dataset.layoutSettingsPending==='true')await new Promise(r=>setTimeout(r,20));
   document.querySelector('#actionDisplayCompact').click();await WMOFLayoutMotion.whenSettled();
   document.querySelector('#percentageDisplayBar').click();await WMOFLayoutMotion.whenSettled();
   clockTimer.configure({goal_type:'auto',trip_goal:'120%',total_goal:'110%',goal_bounding:false,auto_goal:false});
   await clockTimer.start({standardTime:'1:00:00'});
  });
  await p.setViewportSize({width:390,height:844});await p.clock.fastForward(12*60000);await p.clock.runFor(700);
  const modes=['trip','total','auto'],rows=[],samples=new Map();
  async function shape(){
   return p.evaluate(()=>{
    const root=document.querySelector('.compact-top-header'),svg=root.querySelector('.compact-top-backdrop'),r=root.getBoundingClientRect(),d=svg.querySelector('path').getAttribute('d'),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),outline=new Path2D(d);
    const host=[...root.querySelector('.compact-top-interval').children].find(n=>!n.hidden),wing=Number(host?.style.getPropertyValue('--buffer-wing-open'))||0;
    const panelWidth=Number(host?.querySelector(':scope > .timer-attention-frame')?.dataset.panelWidth)||0;
    const labelBoxes=host?[...host.querySelectorAll(':scope > .break-action-label,:scope > span:not(.break-buffer-side),:scope > output')].map(e=>e.getBoundingClientRect()):[];
    const center=labelBoxes.length?(Math.min(...labelBoxes.map(b=>b.left))+Math.max(...labelBoxes.map(b=>b.right)))/2-r.left:r.width/2;
    return {panelWidth,gaps:[center-panelWidth/2-Number(svg.dataset.stemLeft),Number(svg.dataset.stemRight)-center-panelWidth/2],kind:svg.dataset.shape,corners:(d.match(/Q/g)||[]).length,count:root.querySelectorAll('.compact-top-cell:not([hidden])').length,
     transparentCorners:!ctx.isPointInPath(outline,2,r.height-16)&&!ctx.isPointInPath(outline,r.width-2,r.height-16),
     center:ctx.isPointInPath(outline,r.width/2,r.height-12),top:ctx.isPointInPath(outline,16,16),wing,
     bounds:[Number(svg.dataset.stemLeft),Number(svg.dataset.stemRight)],pointer:getComputedStyle(svg).pointerEvents};
   });
  }
  async function capture(key,title){
   rows.push({key,title});
   for(const mode of modes){
    await op(mode=>clockTimer.configure({goal_type:mode}),mode);await p.clock.runFor(500);
    const s=await shape();assert.equal(s.kind,'t');assert.equal(s.corners,8,'all eight T corners use curves');
    assert(s.transparentCorners&&s.center&&s.top,'T silhouette keeps lower corners clear '+JSON.stringify(s));
    assert(s.panelWidth>0&&s.gaps.every(gap=>gap>=7.5),'at least eight pixels outside the animated panel border '+JSON.stringify(s));
    assert.equal(s.count,mode==='auto'?3:2);assert.equal(s.pointer,'none','backdrop cannot intercept input');
    const file=path.join(out,key+'-'+mode+'.png');await p.locator('.compact-top-header').screenshot({path:file});samples.set(key+'-'+mode,fs.readFileSync(file).toString('base64'));
   }
  }
  await op(()=>WMOFActions.openBreakMenu());await p.clock.runFor(500);
  await p.locator('#breakDialog').evaluate(e=>e.style.visibility='hidden');
  await capture('preview','Selector preview · To Break');
  await p.locator('#breakDialog').evaluate(e=>e.style.removeProperty('visibility'));
  await op(()=>document.querySelector('#breakDialog').close());await p.clock.runFor(600);
  for(const [kind,name,length,attributes]of [['break','Break',900000,{}],['lunch','Lunch',1800000,{}],['short','Short Break',600000,{breakType:'short'}]]){
   await op(({kind,length,attributes})=>clockTimer.startInterval(kind==='lunch'?'lunch':'break',length,attributes,150000,150000),{kind,length,attributes});await p.clock.runFor(600);
   await capture(kind+'-to','To '+name+' · wings expanded');
   await p.clock.fastForward(151000);await p.clock.runFor(400);
   await capture(kind+'-during',name+' · wings retracted');
   await p.clock.fastForward(length+1000);await p.clock.runFor(400);
   await capture(kind+'-from','From '+name+' · wings expanded');
   await op(()=>clockTimer.endInterval());await p.clock.runFor(400);
  }
  await op(()=>WMOFActions.startDownTime());await p.clock.runFor(500);await capture('down','Down Time · no wings');await op(()=>clockTimer.endInterval());
  const gallery=await f.browser.newPage({viewport:{width:1202,height:900},deviceScaleFactor:1});
  await gallery.setContent('<!doctype html><style>*{box-sizing:border-box}body{margin:0;padding:20px;background:#0d1b2b;color:#f5f7fa;font:16px Arial}h1{margin:0 0 8px;font-size:28px}p{margin:0 0 18px;color:#b9d3eb}.columns,.samples{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.columns{position:sticky;top:0;background:#0d1b2b;padding:12px 0;font-size:19px;font-weight:bold;text-align:center}section{margin:16px 0 22px}h2{font-size:17px;margin:0 0 10px;color:#c9e4f7}figure{margin:0;border:1px solid #4d647c;border-radius:10px;overflow:hidden;background:#002d84}img{display:block;width:100%;height:auto}</style><h1>Rounded T header · all interval presentations</h1><p>8 rounded corners · shared 8 px spacing · brighter blue next-goal highlight</p><div class="columns"><span>Trip · 2 above / 1 below</span><span>Aggregate · 2 above / 1 below</span><span>Auto · 3 above / 1 below</span></div>'+rows.map(row=>'<section><h2>'+row.title+'</h2><div class="samples">'+modes.map(mode=>'<figure><img src="data:image/png;base64,'+samples.get(row.key+'-'+mode)+'"></figure>').join('')+'</div></section>').join(''));
  await gallery.screenshot({path:path.join(out,'all-states.png'),fullPage:true});await gallery.close();
  cp.execFileSync('ffmpeg',['-version'],{stdio:'ignore'});
  for(const [mode,name]of [['trip','two-top'],['auto','three-top']]){
   await op(mode=>clockTimer.configure({goal_type:mode}),mode);
   await op(()=>{clockTimer.autoResumeBreaks=true;return clockTimer.startInterval('break',1500,{},1500,1500);});
   await p.clock.runFor(80);
   const folder=path.join(out,'frames-'+name);fs.mkdirSync(folder,{recursive:true});
   const clip=await p.evaluate(()=>{const root=document.querySelector('.compact-top-header'),b=root.getBoundingClientRect(),style=getComputedStyle(document.querySelector('#app'));return{x:Math.floor(b.left),y:Math.floor(b.top),width:Math.floor(b.width),height:parseFloat(style.getPropertyValue('--compact-top-primary-height'))+parseFloat(style.getPropertyValue('--compact-top-row-gap'))+parseFloat(style.getPropertyValue('--compact-top-interval-height'))-parseFloat(style.getPropertyValue('--compact-top-header-gap'))};});
   const widths=[];
   for(let i=0;i<76;i++){
    await p.clock.runFor(83);const s=await shape();widths.push(s.bounds[1]-s.bounds[0]);
    await p.screenshot({path:path.join(folder,'frame-'+String(i).padStart(3,'0')+'.png'),clip});
   }
   assert(widths.some((value,i)=>i&&Math.abs(value-widths[i-1])>.1),'background follows wing/row motion');
   cp.execFileSync('ffmpeg',['-y','-threads','1','-filter_complex_threads','1','-framerate','12','-i',path.join(folder,'frame-%03d.png'),'-filter_complex','[0:v]split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer','-loop','0',path.join(out,name+'.gif')],{stdio:'ignore'});
   fs.rmSync(folder,{recursive:true,force:true});
   await p.clock.runFor(500);
  }
  assert.deepEqual(f.errors,[]);
  console.log('PASS 33 T samples, 2/3 top readouts, eight rounded corners, transparent cutouts, all break phases, Down, eight-pixel border clearance, selector preview and two recorded wing/row animations');
 }finally{await f.close();}
})().catch(e=>{console.error(e);process.exit(1);});
