const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
 try{
  const p=await browser.newPage({viewport:{width:390,height:230}});
  await p.setContent('<main class="app" data-action-display="compact" data-percentage-display="bar" data-compact-header="true" style="display:block;width:100%;height:100%;padding:12px"><section class="trip-summary"><section class="compact-top-header"><div class="compact-top-readouts">'+['Trip','Day','Standard'].map((label,i)=>'<button class="compact-top-cell" type="button" data-goal="'+label.toLowerCase()+'" data-next="'+(i===0)+'" data-selected="'+(i===0)+'" data-locked="false"><span class="compact-top-name"><span class="compact-top-lock" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span><span class="compact-top-label">'+label+'</span></span><span class="compact-top-metric">Remaining</span><output class="compact-top-value">'+['5:16','13:00','8:00'][i]+'</output></button>').join('')+'</div></section></section></main>');
  for(const file of ['styles/default/app.css','styles/halloween/index.css','styles/christmas/index.css','CompactHeader.css']){
   if(process.env.NEXT_GOAL_STYLE_BASE_URL){
    const response=await fetch(new URL(file+'?focused-style='+Date.now(),process.env.NEXT_GOAL_STYLE_BASE_URL));
    assert(response.ok,'live stylesheet '+file);
    const content=await response.text();assert.equal(content,require('node:fs').readFileSync(path.resolve(file),'utf8'),'deployed stylesheet matches release '+file);
    await p.addStyleTag({content});
   }else await p.addStyleTag({path:path.resolve(file)});
  }
  await p.emulateMedia({reducedMotion:'reduce'});
  for(const theme of ['default','halloween','christmas']){
   await p.evaluate(theme=>document.documentElement.dataset.seasonalTheme=theme,theme);
   for(const width of [320,390]){
    await p.setViewportSize({width,height:230});
    for(const locked of [false,true]){
     await p.evaluate(locked=>{const e=document.querySelector('.compact-top-cell');e.dataset.locked=String(locked);e.querySelector('.compact-top-lock').hidden=!locked;},locked);
     const actual=await p.evaluate(()=>{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      const rgba=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data];};
      const luminance=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
      const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
      const cell=document.querySelector('[data-next=true]'),fill=rgba(getComputedStyle(cell).backgroundColor),base=rgba(getComputedStyle(document.querySelector('.compact-top-header')).backgroundColor);
      return {fill,base,contrast:contrast(fill,base),border:getComputedStyle(cell).boxShadow,
       texts:[...cell.querySelectorAll('.compact-top-name,.compact-top-metric,.compact-top-value,.compact-top-lock')].filter(e=>e.checkVisibility()).map(e=>({text:e.textContent,color:getComputedStyle(e).color,contrast:contrast(rgba(getComputedStyle(e).color),fill)})),
       other:[...document.querySelectorAll('[data-next=false]')].map(e=>rgba(getComputedStyle(e).backgroundColor)),
       fits:cell.scrollWidth<=cell.clientWidth+1};
     });
     assert(actual.contrast>=3,'distinct '+theme+' background '+JSON.stringify(actual));
     assert(actual.texts.every(t=>t.contrast>=4.5),'readable '+theme+' text and lock '+JSON.stringify(actual));
     assert(actual.other.every(color=>color[3]===0),'ordinary goals retain their existing surface');
     assert.notEqual(actual.border,'none','existing next-goal border remains');
     assert(actual.fits,'highlight does not alter fit');
     console.log('PASS',theme,width,locked?'locked':'selected',JSON.stringify(actual));
    }
   }
   await p.setViewportSize({width:390,height:230});
   console.log('GOAL_FILL_IMAGE '+theme+' '+(await p.locator('.compact-top-header').screenshot()).toString('base64'));
  }
  await p.evaluate(()=>{const e=document.querySelector('[data-next=true]');e.dataset.next='false';});
  assert.equal(await p.locator('.compact-top-cell').first().evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)','expired goals lose the highlight');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
