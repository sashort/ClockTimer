const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixture=require('../tests/order-filler-master-fixture.cjs');
const out=path.resolve('../outputs/goal-grid-implemented');fs.mkdirSync(out,{recursive:true});
async function recordGrouping(page,op,theme){
 const ffmpeg=process.env.FFMPEG_PATH;if(!ffmpeg)return;
 const cp=require('node:child_process'),folder=path.join(out,theme+'-frames');fs.mkdirSync(folder,{recursive:true});
 const session=await page.context().newCDPSession(page),frames=[];
 session.on('Page.screencastFrame',event=>{const file=path.join(folder,String(frames.length).padStart(4,'0')+'.jpg');fs.writeFileSync(file,Buffer.from(event.data,'base64'));frames.push({file,time:event.metadata.timestamp});void session.send('Page.screencastFrameAck',{sessionId:event.sessionId});});
 await session.send('Page.startScreencast',{format:'jpeg',quality:85,maxWidth:390,maxHeight:844,everyNthFrame:1});
 for(const goal of ['100%','150%']){
   await op(goal=>clockTimer.configure({trip_goal:goal}),goal);
   for(let i=0;i<16;i++){await page.clock.runFor(30);await page.waitForTimeout(30);}
 }
 await session.send('Page.stopScreencast');await session.detach();
 if(frames.length<2)throw Error('Missing grouping animation frames');
 fs.writeFileSync(path.join(folder,'frames.txt'),frames.map((frame,i)=>"file '"+frame.file.replaceAll('\\','/')+"'\nduration "+(i+1<frames.length?Math.max(.016,frames[i+1].time-frame.time):.4)).join('\n')+'\n');
 const result=cp.spawnSync(ffmpeg,['-y','-loglevel','error','-f','concat','-safe','0','-i',path.join(folder,'frames.txt'),'-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',path.join(out,theme+'-grouping.mp4')],{encoding:'utf8'});
 if(result.status!==0)throw Error(result.stderr);
}
(async()=>{
 const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
 try{
 const p=f.page,op=require('../tests/retained-page-operation.cjs')(p);
 await op(async()=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));document.querySelector('#percentageDisplayGrid').click();});
 await op(()=>WMOFCoordinator.run('grid-preview-start',()=>clockTimer.start({standardTime:'0:30:00'})));
 await op(()=>clockTimer.configure({trip_goal:'150%',total_goal:'100%'}));
 await p.clock.fastForward(25*60000);await p.clock.runFor(1200);
 console.log('Initial grid',JSON.stringify(await p.evaluate(()=>clockTimer.getGoalGridSnapshot())));
 for(const theme of ['default','halloween','christmas']){
   await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);await p.clock.runFor(1000);
   await p.screenshot({path:path.join(out,theme+'-active.png')});
   await recordGrouping(p,op,theme);
 }
 let offline=false;await p.route('**/api/**',route=>{const url=new URL(route.request().url());if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();if(offline)return route.abort('internetdisconnected');return route.fallback();});
 offline=true;
 await op(async()=>{try{await clockTimer.calculateTripTotals('2026-12-15T00:00:00Z','2026-12-16T00:00:00Z');}catch{}return WMOFCoordinator.run('preview-buffer-event',()=>clockTimer.startDownTime());});
 await op(()=>WMOFCoordinator.run('preview-return-to-work',()=>clockTimer.endInterval()));
 await p.clock.runFor(1000);
 for(const theme of ['default','halloween','christmas']){
   await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);await p.clock.runFor(800);
   await p.screenshot({path:path.join(out,theme+'-warning.png')});
 }
 offline=false;await op(()=>clockTimer.resumeConnection());
 await op(()=>WMOFCoordinator.run('grid-preview-stop',async()=>{await clockTimer.stop();clockTimer.resetCompletedTrip();}));await op(()=>WMOFActions.cancelTripSummary());
 for(const balance of ['banked','over']){
   await op(balance=>clockTimer.configure({external_standard_time:'8:00:00',external_counted_time:balance==='banked'?'7:45:00':'8:15:00'}),balance);await p.clock.runFor(1000);
   for(const theme of ['default','halloween','christmas']){
     await op(theme=>WMOFSeasonalTheme.setPreference(theme,{persist:false}),theme);await p.clock.runFor(700);
     await p.screenshot({path:path.join(out,theme+'-'+balance+'.png')});
   }
 }
 assert.deepEqual(f.errors,[]);
 const states=[['active','Active trip'],['warning','Connectivity warning'],['banked','No trip · Banked'],['over','No trip · Over By']];
 const html='<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Implemented goal grid</title><style>*{box-sizing:border-box}body{margin:0;padding:18px;background:#101923;color:#fff;font:16px Arial}nav{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px}button{background:#29435b;border:1px solid #a8c5da;color:white;border-radius:5px;padding:10px;font:inherit}button[aria-pressed=true]{background:#526b7a}main{display:flex;gap:18px;justify-content:center}section{width:390px;flex:none}h2{text-align:center;font-size:20px;margin:0 0 14px}img{display:block;width:100%;border-radius:9px}@media(max-width:800px){main{flex-wrap:wrap}section{max-width:100%}}</style><nav>'+states.map(([id,label])=>'<button data-state="'+id+'">'+label+'</button>').join('')+'</nav><main>'+['default','halloween','christmas'].map(theme=>'<section><h2>'+theme[0].toUpperCase()+theme.slice(1)+'</h2><img data-theme="'+theme+'" src="'+theme+'-active.png"></section>').join('')+'</main><script>for(const b of document.querySelectorAll("button"))b.onclick=()=>{for(const image of document.querySelectorAll("img"))image.src=image.dataset.theme+"-"+b.dataset.state+".png";for(const button of document.querySelectorAll("button"))button.setAttribute("aria-pressed",String(button===b));};document.querySelector("button").click();</script></html>';
 fs.writeFileSync(path.join(out,'index.html'),html);
 // A separate page keeps gallery screenshots independent of live-app lifecycle hooks.
 const gallery=await f.browser.newPage({viewport:{width:1242,height:965}});
 for(const [state]of states){
   const composed=html.replace(/<script>[\s\S]*<\/script>/,'').replaceAll('-active.png','-'+state+'.png').replace(/src="([^"]+\.png)"/g,(_,file)=>'src="data:image/png;base64,'+fs.readFileSync(path.join(out,file)).toString('base64')+'"');
   await gallery.setContent(composed);await gallery.screenshot({path:path.join(out,state+'.png'),fullPage:true});
 }
 await gallery.close();console.log('Rendered '+path.join(out,'index.html'));
 }finally{await f.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
