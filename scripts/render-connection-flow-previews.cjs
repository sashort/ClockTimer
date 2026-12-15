const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const fixture=require('../tests/order-filler-master-fixture.cjs');
const out=path.resolve(process.env.CONNECTION_PREVIEW_DIR||'../outputs/connection-flow-v3');
fs.mkdirSync(out,{recursive:true});
const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',items=[];
async function record(page,key,action){
 const dir=path.join(out,key+'-frames');fs.mkdirSync(dir,{recursive:true});
 const cdp=await page.context().newCDPSession(page),frames=[];
 cdp.on('Page.screencastFrame',event=>{const file=path.join(dir,String(frames.length).padStart(4,'0')+'.jpg');fs.writeFileSync(file,Buffer.from(event.data,'base64'));frames.push({file,time:event.metadata.timestamp});void cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});});
 await cdp.send('Page.startScreencast',{format:'jpeg',quality:82,maxWidth:390,maxHeight:844,everyNthFrame:1});
 await action();await cdp.send('Page.stopScreencast');await cdp.detach();
 if(frames.length<2)throw Error('No animation frames for '+key);
 const concat=frames.map((f,i)=>`file '${f.file.replaceAll('\\','/')}'\nduration ${i+1<frames.length?Math.max(.016,Math.min(1,frames[i+1].time-f.time)):.3}`).join('\n')+'\n';
 fs.writeFileSync(path.join(dir,'frames.txt'),concat,'utf8');
 const encoded=cp.spawnSync(ffmpeg,['-y','-loglevel','error','-f','concat','-safe','0','-i',path.join(dir,'frames.txt'),'-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',path.join(out,key+'.mp4')],{encoding:'utf8'});
 if(encoded.status!==0)throw Error(encoded.stderr||'Video encoding failed');
}
(async()=>{for(const theme of ['default','halloween','christmas']){
 const f=await fixture({input:'transcript',clockTime:'2026-12-15T17:00:00Z',timezoneId:'America/New_York'});
 try{
  const p=f.page,op=require('../tests/retained-page-operation.cjs')(p);
  await op(async theme=>{await WMOFActions.connectUser('test','test');document.querySelector('#loginDialog').close();while(!WMOFAccountSettings.loaded)await new Promise(r=>setTimeout(r,20));await WMOFSeasonalTheme.setPreference(theme,{persist:false});},theme);
  await op(()=>WMOFCoordinator.run('preview-start',()=>clockTimer.start({standardTime:'0:30:00'})));await p.clock.fastForward(10*60000);
  let offline=false,expired=false;
  await p.route('**/api/**',route=>{const request=route.request(),url=new URL(request.url());if(/\.js$/.test(url.pathname)||/^\/api\/audio\/.*\.json$/.test(url.pathname))return route.fallback();if(offline)return route.abort('internetdisconnected');if(expired)return route.fulfill({status:401,json:{error:'unauthorized'}});if(url.pathname.endsWith('/session/'))return route.fulfill({json:{userId:2}});return route.fallback();});
  const layouts=[];for(const display of ['Classic','Bar'])for(const actions of ['Full','Compact'])layouts.push({display,actions,key:theme+'-'+display.toLowerCase()+'-'+actions.toLowerCase()});
  const layout=async item=>{await op(({display,actions})=>{document.querySelector('#percentageDisplay'+display).click();document.querySelector('#actionDisplay'+actions).click();},item);await p.clock.runFor(1000);};
  for(const item of layouts){
   await layout(item);
   await record(p,item.key,async()=>{
    await p.waitForTimeout(250);offline=true;
    await op(async()=>{try{await clockTimer.calculateTripTotals('2026-12-15T00:00:00Z','2026-12-16T00:00:00Z');}catch{}});
    await p.waitForTimeout(1150);offline=false;await op(()=>clockTimer.resumeConnection());await p.waitForTimeout(1300);
   });
   items.push(item);
  }
  if(process.env.CONNECTION_PREVIEW_ANIMATIONS_ONLY){console.log('Recorded updated '+theme+' cloud transitions');continue;}
  offline=true;await op(()=>WMOFActions.endTrip());await p.clock.runFor(2200);await p.locator('#numberPadDialog[open]').waitFor();
  for(const item of layouts){await layout(item);await p.screenshot({path:path.join(out,item.key+'-numberpad.png')});}
  for(const digit of '3000')await op(digit=>WMOFActions.enterNumberPadDigit(digit),digit);
  await op(()=>WMOFActions.confirmNumberPad());await p.clock.runFor(1800);await p.locator('#tripTransitionOverlay[open]').waitFor();
  for(const item of layouts){await layout(item);await p.screenshot({path:path.join(out,item.key+'-summary.png')});}
  offline=false;expired=true;await p.clock.runFor(2200);await p.waitForFunction(()=>clockTimer.authenticationRequired);
  for(const item of layouts){await layout(item);await p.screenshot({path:path.join(out,item.key+'-login-required.png')});}
  await op(()=>WMOFActions.confirmTripSummary());await p.clock.runFor(900);
  for(const item of layouts){await layout(item);await p.screenshot({path:path.join(out,item.key+'-main-warning.png')});}
  if(f.errors.length)throw Error(f.errors.join('\n'));
  console.log('Rendered '+theme+': four layouts, all reconnect states and actual cloud animations');
 }finally{await f.close();}
}
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connection flow previews</title><style>
*{box-sizing:border-box}body{margin:0;background:#101c29;color:#f4f8fc;font:16px system-ui}header{position:sticky;top:0;background:#223548;padding:18px;z-index:2;border-bottom:1px solid #65788b}h1{margin:0 0 12px;font-size:24px}nav{display:flex;gap:10px;flex-wrap:wrap}label{display:flex;align-items:center;gap:8px}select{background:#10263c;color:white;border:1px solid #9bbbd4;border-radius:7px;padding:9px;font:inherit}main{padding:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;max-width:1800px;margin:auto}section{background:#1b2b3b;border:1px solid #62798c;border-radius:12px;padding:12px;min-width:0}h2{font-size:17px;margin:0 0 10px}img,video{display:block;width:100%;max-width:390px;margin:auto;border-radius:8px}p{max-width:960px;margin:14px auto 0;color:#c8d9e7;font-size:14px}
</style><header><h1>Connection flow</h1><nav><label>Theme <select id="theme"><option value="default">Default</option><option value="halloween">Halloween</option><option value="christmas">Christmas</option></select></label><label>Display <select id="display"><option value="classic">Classic</option><option value="bar">Bar</option></select></label><label>Actions <select id="actions"><option value="full">Full</option><option value="compact">Compact</option></select></label></nav><p>Failed summary → numberpad with automatic reconnect → completed-trip summary. OK closes it; unresolved connection status stays on the main screen. Retry opens login when required. No countdown dialog.</p></header><main>${[['numberpad','1 · Numberpad while reconnecting'],['summary','2 · Summary while reconnecting'],['login-required','3 · Login required'],['main-warning','4 · Main screen after OK']].map(([key,label])=>'<section><h2>'+label+'</h2><img data-state="'+key+'" alt="'+label+'"></section>').join('')}<section><h2>Disconnect / reconnect · recorded animation</h2><video controls loop muted playsinline></video></section></main><script>
function update(){const prefix=[theme.value,display.value,actions.value].join('-');for(const image of document.querySelectorAll('img[data-state]'))image.src=prefix+'-'+image.dataset.state+'.png';document.querySelector('video').src=prefix+'.mp4';document.documentElement.dataset.theme=theme.value;}for(const select of document.querySelectorAll('select'))select.addEventListener('change',update);update();
</script></html>`;
fs.writeFileSync(path.join(out,'index.html'),html,'utf8');console.log(path.join(out,'index.html'));
})().catch(error=>{console.error(error);process.exitCode=1;});
