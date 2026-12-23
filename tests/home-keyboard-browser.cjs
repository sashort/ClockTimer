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
 const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required'],...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
 try{
  const p=await browser.newPage({viewport:{width:915,height:412},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  p.on('console',message=>{if(['warning','error'].includes(message.type()))console.log('Browser:',message.text());});
  const base=process.env.HOME_KEYBOARD_BASE_URL?new URL('index.php',process.env.HOME_KEYBOARD_BASE_URL).href:'http://127.0.0.1:'+server.address().port+'/index.html',out=path.join(__dirname,'artifacts/home-keyboard');
  fs.mkdirSync(out,{recursive:true});await p.goto(base);
  if(process.env.HOME_KEYBOARD_BASE_URL){
   const response=await p.request.get(new URL('build-version.json?keyboard-verify='+Date.now(),base).href);
   assert(response.ok(),'live build-version.json is available');
   const build=await response.json();
   assert.equal(build.commit,process.env.GITHUB_SHA,'live build matches the deployed commit');
   assert.equal(await p.locator('#appVersion').textContent(),build.version);
   assert((await p.locator('script[src^="HomeKeyboard.js"]').getAttribute('src')).includes('build='+build.version));
   console.log('Verified live keyboard build '+JSON.stringify(build));
  }
  const open=async()=>{await p.locator('#homeKeyboardButton').click();await p.waitForFunction(()=>document.querySelector('#homeKeyboardDialog')?.open&&!document.querySelector('#homeKeyboardInstrument').disabled);};
  await open();assert.equal(await p.locator('.home-keyboard-row').count(),2);
  for(const row of await p.locator('.home-keyboard-row').all()){
   assert.equal(await row.locator('.is-white').count(),8);assert.equal(await row.locator('.is-black').count(),5);
  }
  const selection=await p.locator('#homeKeyboardInstrument option').evaluateAll(es=>es.map(e=>e.value));
  assert.equal(selection.length,30);assert(!selection.includes('neon-countdown-render'));
  assert.equal(await p.locator('#homeKeyboardOctaves').textContent(),'3–4');
  await p.evaluate(()=>{
   window.keyboardAudioCalls=[];window.keyboardOscillatorStarts=0;
   const create=AudioContext.prototype.createOscillator;
   AudioContext.prototype.createOscillator=function(){const node=create.call(this),start=node.start.bind(node);node.start=(...args)=>{keyboardOscillatorStarts++;return start(...args);};return node;};
   const start=WMOFAudio.startSong.bind(WMOFAudio);
   WMOFAudio.startSong=async(name,options)=>{
    const call={name,ready:false,stopped:false,note:(await WMOFAudio.prepare()).songs[name]?.events[0]?.tone};keyboardAudioCalls.push(call);
    const handle=await start(name,options);call.ready=true;
    return handle&&{...handle,stop(){call.stopped=true;handle.stop();}};
   };
  });
  const cdp=await p.context().newCDPSession(p);
  await cdp.send('DOM.enable');await cdp.send('CSS.enable');
  const tree=await cdp.send('DOM.getDocument');
  for(const row of [3,4])for(const color of ['is-white','is-black']){
   const selector='.home-keyboard-row[data-octave="'+row+'"] .'+color;
   const key=p.locator(selector).first(),before=await key.boundingBox();
   const result=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector});
   await cdp.send('CSS.forcePseudoState',{nodeId:result.nodeId,forcedPseudoClasses:['active']});
   await p.waitForTimeout(200);
   const after=await key.boundingBox();
   for(const axis of ['x','y','width','height'])assert(Math.abs(before[axis]-after[axis])<.2,'pressed piano key moves: '+JSON.stringify({row,color,before,after}));
   await cdp.send('CSS.forcePseudoState',{nodeId:result.nodeId,forcedPseudoClasses:[]});
  }
  const point=async(midi,id)=>{const box=await p.locator('.home-keyboard-key.is-white[data-midi="'+midi+'"]').first().boundingBox();return{x:box.x+box.width/2,y:box.y+box.height*.85,id};};
  const points=[await point(48,1),await point(52,2),await point(55,3)];
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points});
  await p.waitForFunction(()=>WMOFHomeKeyboard.voices.contacts.size===3&&keyboardAudioCalls.filter(x=>x.ready).length===3);
  assert.equal(await p.locator('#homeKeyboardHeld').textContent(),'C3 · E3 · G3');
  assert((await p.evaluate(()=>keyboardOscillatorStarts))>=3,'real shared oscillator renderer played the chord');
  await p.screenshot({path:path.join(out,'pixel-6-landscape-chord.png')});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[points[1]]});
  await p.waitForFunction(()=>WMOFHomeKeyboard.voices.contacts.size===2,null,{timeout:5000}).catch(async error=>{console.log('Partial-release state',await p.evaluate(()=>({contacts:[...WMOFHomeKeyboard.voices.contacts.entries()].map(([id,v])=>({id,midi:v.midi})),held:document.querySelector('#homeKeyboardHeld').textContent,calls:keyboardAudioCalls})));throw error;});
  assert.equal(await p.locator('#homeKeyboardHeld').textContent(),'C3 · G3');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.waitForFunction(()=>WMOFHomeKeyboard.voices.contacts.size===0);
  await p.waitForFunction(()=>keyboardAudioCalls.every(x=>x.stopped));
  const first=await point(48,4),second=await point(50,4);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[first]});
  await p.waitForFunction(()=>document.querySelector('#homeKeyboardHeld').textContent==='C3');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[second]});
  await p.waitForFunction(()=>document.querySelector('#homeKeyboardHeld').textContent==='D3');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await p.waitForFunction(()=>WMOFHomeKeyboard.voices.contacts.size===0);
  await p.locator('#homeKeyboardInstrument').selectOption('easter-egg-lead-flute');
  const sample=await point(48,5);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[sample]});
  await p.waitForFunction(()=>keyboardAudioCalls.at(-1)?.name.includes('easter-egg-lead-flute')&&keyboardAudioCalls.at(-1)?.ready,null,{timeout:30000});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.locator('#homeKeyboardUp').click();assert.equal(await p.locator('#homeKeyboardOctaves').textContent(),'4–5');
  await p.locator('#homeKeyboardDown').click();
  for(const size of [{width:915,height:412},{width:844,height:390},{width:740,height:320},{width:640,height:280},{width:393,height:851}]){
   await p.setViewportSize(size);
   const layout=await p.evaluate(()=>{
    const dialog=document.querySelector('#homeKeyboardDialog'),rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
    return{dialog:rect(dialog),width:dialog.clientWidth,scroll:dialog.scrollWidth,rows:[...dialog.querySelectorAll('.home-keyboard-row')].map(rect),actions:[...dialog.querySelectorAll('.home-keyboard-actions button')].map(rect)};
   });
   assert(layout.dialog.x>=-1&&layout.dialog.y>=-1&&layout.dialog.right<=size.width+1&&layout.dialog.bottom<=size.height+1,JSON.stringify({size,layout}));
   assert(layout.scroll<=layout.width+1,'no horizontal scrolling: '+JSON.stringify({size,layout}));
   for(const row of layout.rows){assert(row.height>=65&&row.bottom<=size.height+1,'usable visible keyboard rows: '+JSON.stringify({size,layout}));}
   for(const action of layout.actions)assert(action.right<=size.width+1&&action.bottom<=size.height+1,'toolbar stays in viewport');
  }
  await p.setViewportSize({width:915,height:412});await p.locator('#homeKeyboardFullscreen').click();
  await p.waitForFunction(()=>document.fullscreenElement===document.documentElement);
  assert.equal(await p.locator('#homeKeyboardFullscreen').getAttribute('aria-pressed'),'true');
  await p.locator('#homeKeyboardClose').click();await p.waitForFunction(()=>!document.fullscreenElement&&!document.querySelector('#homeKeyboardDialog').open);
  await open();assert.equal(await p.locator('#homeKeyboardInstrument').inputValue(),'easter-egg-lead-flute');
  await p.locator('#homeKeyboardClose').click();
  await p.addInitScript(()=>{Storage.prototype.getItem=function(){throw new DOMException('Blocked','SecurityError');};Storage.prototype.setItem=function(){throw new DOMException('Disk full','QuotaExceededError');};});
  await p.goto(base);await open();await p.locator('#homeKeyboardUp').click();
  await p.locator('#homeKeyboardInstrument').selectOption('eighties-poly');
  await p.locator('.home-keyboard-row[data-octave="5"] .is-white').first().focus();await p.keyboard.down('Space');
  await p.waitForFunction(()=>WMOFHomeKeyboard.voices.contacts.size===1);
  await p.keyboard.up('Space');await p.waitForFunction(()=>WMOFHomeKeyboard.voices.contacts.size===0);
  await p.locator('#homeKeyboardClose').click();assert.deepEqual(errors,[]);
  console.log('PASS mobile two-octave chords, real synth/sample playback, independent release/glide/cancel, landscape/portrait bounds, fullscreen and blocked storage');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
