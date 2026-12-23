const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),root=path.resolve(__dirname,'..');
const json=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/api/users/'){res.writeHead(401,{'Content-Type':'application/json'});return res.end(JSON.stringify({message:'Not signed in'}));}
 if(pathname==='/api/audio/'||pathname==='/api/audio'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(json('api/audio/catalog.json')));}
 const file=path.resolve(root,'.'+pathname.replace(/\.php$/,'.html'));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':file.endsWith('.wav')?'audio/wav':'text/html');
 res.end(fs.readFileSync(file));
});

(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']});
 try{
  for(const instrument of ['cinematic-pulse-bass','piano','easter-egg-lead-flute']){
   for(const chord of [false,true]){
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');
    await page.evaluate(()=>{
     window.renderContext=new OfflineAudioContext(2,48000*4,48000);
     renderContext.resume=async()=>{};
     window.AudioContext=function(){return renderContext;};
    });
    await page.addScriptTag({url:'/api/audio/AudioEngine.js'});
    await page.addScriptTag({url:'/HomeKeyboard.js'});
    const result=await page.evaluate(async({instrument,chord})=>{
     const catalog=await WMOFAudio.prepare();
     if(!catalog.instruments[instrument])return {skip:instrument};
     const adapter=new WMOFHomeKeyboard.KeyboardAudio(WMOFAudio,catalog,{[instrument]:{}});
     const handles=await Promise.all((chord?[48,52,55,60]:[48]).map(note=>adapter.play(note,instrument)));
     const rendered=await renderContext.startRendering();
     let peak=0,clipped=0,squares=0,jump=0,samples=0;
     for(let c=0;c<rendered.numberOfChannels;c++){
      const data=rendered.getChannelData(c);
      for(let i=4800;i<data.length;i++){const a=Math.abs(data[i]);peak=Math.max(peak,a);if(a>=1)clipped++;squares+=a*a;samples++;if(i>48000)jump=Math.max(jump,Math.abs(data[i]-data[i-1]));}
     }
     handles.forEach(handle=>handle?.stop());
     return {instrument,chord,peak,clipped,rms:Math.sqrt(squares/samples),jump};
    },{instrument,chord});
    console.log(JSON.stringify(result));await page.close();
   }
  }
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
