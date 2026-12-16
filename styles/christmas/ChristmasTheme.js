(() => {
 'use strict';
 const ns='http://www.w3.org/2000/svg',clocks=new WeakMap();
 const palette=['#081e1a','#103d32','#184d3e','#123d30','#153c30','#fff8e9','#efcf83','#c0dfcf','#68ac92','#8d3544','#bf4b59','#51a67b','#d593a0','#e5bd6d','#96a6af','#f0d48c','#dc6c73','#9d8b68','#79b6a1','#e5a49b','#c5dfd0','#286249','#542b35','#59615d','#a63d50','#9d7981'];
 const ranges={trip:'#51a67b','early-start':'#f0d48c',break:'#d593a0',lunch:'#e5bd6d','break-buffer':'#9d8b68',down:'#96a6af','approval-surplus':'#79b6a1','approval-deficit':'#e5a49b',tolerance:'#c5dfd0',overtime:'#dc6c73',latency:'#bf4b59'};
 const semantic=Object.entries(ranges).map(([k,v])=>`--clock-timer-${k}-color:${v}!important;`).join('')+'--clock-timer-hour-hand-color:#fff8e9!important;--clock-timer-minute-hand-color:#fff8e9!important;--clock-timer-second-hand-color:#efcf83!important;--clock-timer-time-color:#fff8e9!important;--clock-timer-tick-color:#fff8e9!important;--clock-timer-border-color:#103d32!important;';
 function mapColor([r,g,b],foreground){
  if(Math.max(r,g,b)-Math.min(r,g,b)<=18)return;
  if(b>r+12&&r>g*1.18)return foreground?'#e5bdc6':'#8d3544';
  if((b>r+12&&b>=g*.98)||(g>r+18&&b>r+18))return foreground?'#c0dfcf':Math.max(r,g,b)>185&&Math.min(r,g,b)>110?'#689e83':'#123d30';
  if(g>r+18&&g>b+12)return foreground?'#a7dbc0':'#286249';
  if(r>g*1.35&&r>b*1.12&&r>130)return foreground?'#f1b3bb':'#8d3544';
  if(r>140&&g>95&&b<130)return '#efcf83';
 }
 function componentCSS(host){
  if(host==='clock-timer')return `:host{${semantic}--clock-timer-face-background-color:#10372c!important;}#hands{filter:drop-shadow(0 0 1px #081e1a);}.christmas-wreath{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);overflow:visible;pointer-events:none;z-index:5;}`;
  if(host==='speech-mic-bar')return '#bar,#optionsPanel{background:#153c30!important;border-color:#688c79!important;}#optionsHeader{color:#efcf83!important;}#bar #mic{background:#286249!important;color:#fff1cf!important;}:host([state="listening"]) #bar #mic,:host([state="utterance"]) #bar #mic{background:#286249!important;color:#fff1cf!important;}:host([state="muted"]) #bar #mic{background:#555e58!important;color:#d9dfd9!important;}#bar #mic::before{background:currentColor!important;}#optionsClose{background:#153c30!important;color:#fff8e9!important;border-color:#688c79!important;}';
  return '';
 }
 function enhanceClock(root,enabled){
  const face=root.querySelector('#clock-face'),box=root.querySelector('#render-box');if(!face||!box)return;
  let entry=clocks.get(root);
  if(!entry&&enabled){
   const svg=document.createElementNS(ns,'svg');svg.classList.add('christmas-wreath');svg.dataset.halloweenGenerated='decoration';svg.setAttribute('viewBox','0 0 300 300');svg.setAttribute('aria-hidden','true');
   let markup='<circle cx="150" cy="150" r="143" fill="none" stroke="#245d41" stroke-width="7"/>';
   for(let i=0;i<48;i++){const a=i*Math.PI*2/48,x=150+143*Math.cos(a),y=150+143*Math.sin(a);markup+=`<ellipse cx="${x}" cy="${y}" rx="7" ry="2.6" fill="${i%2?'#477b51':'#2d6645'}" transform="rotate(${i*7.5+35} ${x} ${y})"/>`;}
   for(let i=0;i<8;i++){const a=i*Math.PI/4+.2,x=150+143*Math.cos(a),y=150+143*Math.sin(a);markup+=`<circle cx="${x}" cy="${y}" r="3.3" fill="#cf6570"/><circle cx="${x+4}" cy="${y+3}" r="2.4" fill="#af3d50"/>`;}
   markup+='<path d="M150 9Q127-5 126 8Q128 20 148 12Q173 23 175 8Q172-5 150 9M148 12L139 29L150 23L159 29L153 12" fill="#b64b59" stroke="#edcd86" stroke-width="1"/><circle cx="150" cy="10" r="4" fill="#e9c778"/>';svg.innerHTML=markup;
   root.append(svg);
   const align=()=>{
    const width=(face.offsetWidth+24)+'px',height=(face.offsetHeight+24)+'px';if(svg.style.width!==width)svg.style.width=width;if(svg.style.height!==height)svg.style.height=height;
    const region=root.host.closest('.clock-region'),bounds=svg.getBoundingClientRect(),clip=region?.getBoundingClientRect();
    const fits=!clip||(bounds.left>=clip.left-1&&bounds.right<=clip.right+1&&bounds.top>=clip.top-1&&bounds.bottom<=clip.bottom+1);
    const visibility=Math.min(face.offsetWidth,face.offsetHeight)>=48&&fits?'visible':'hidden';if(svg.style.visibility!==visibility)svg.style.visibility=visibility;
   };
   const observer=new ResizeObserver(align);entry={svg,observer,align};clocks.set(root,entry);
  }
  if(!entry)return;
  const display=enabled?'':'none';if(entry.svg.style.display!==display)entry.svg.style.display=display;
  if(enabled){entry.observer.observe(box);entry.observer.observe(root.host);const region=root.host.closest('.clock-region');if(region)entry.observer.observe(region);entry.align();}else entry.observer.disconnect();
 }
 let atmosphere=null,effectsEnabled=false,readyBound=false,promoting=false;
 function raiseAtmosphere(){if(!atmosphere||promoting||!effectsEnabled)return;promoting=true;queueMicrotask(()=>{try{if(atmosphere?.isConnected){if(atmosphere.matches(':popover-open'))atmosphere.hidePopover();atmosphere.showPopover?.();}}catch{}finally{promoting=false;}});}
 function frostDialog(target){if(!effectsEnabled||target===atmosphere||!target?.matches?.('dialog,.hamburger-menu-popover,.mode-dropdown,.voice-entry-surface')||target.querySelector(':scope > .christmas-dialog-frost'))return;const edge=document.createElement('div');edge.className='christmas-dialog-frost';edge.setAttribute('aria-hidden','true');edge.setAttribute('data-halloween-generated','christmas-frost');edge.inert=true;target.append(edge);}
 function setActive(enabled){effectsEnabled=enabled;if(!document.body){if(!readyBound){readyBound=true;document.addEventListener('DOMContentLoaded',()=>setActive(effectsEnabled),{once:true});}return;}
  if(!enabled){atmosphere?.remove();atmosphere=null;document.querySelectorAll('.christmas-dialog-frost').forEach(edge=>edge.remove());return;}
  try{if(parent!==window&&parent.WMOFSeasonalTheme)return;}catch{}
  if(atmosphere)return;atmosphere=document.createElement('div');atmosphere.className='christmas-atmosphere';atmosphere.setAttribute('popover','manual');atmosphere.setAttribute('data-top-layer-decoration','');atmosphere.setAttribute('aria-hidden','true');atmosphere.setAttribute('data-halloween-generated','christmas-atmosphere');atmosphere.inert=true;
  for(let i=0;i<12;i++){const flake=document.createElement('span');flake.className='christmas-snowflake';const crystal=document.createElementNS(ns,'svg');crystal.setAttribute('viewBox','0 0 24 24');crystal.setAttribute('fill','none');crystal.setAttribute('stroke','currentColor');crystal.setAttribute('stroke-width','1.25');crystal.setAttribute('stroke-linecap','round');crystal.innerHTML='<path d="M12 2V22M3.34 7L20.66 17M3.34 17L20.66 7M9 4L12 7L15 4M9 20L12 17L15 20M17 5L17.2 9L21 10M21 14L17.2 15L17 19M7 19L6.8 15L3 14M3 10L6.8 9L7 5"/>';flake.append(crystal);flake.style.cssText=`left:${(i*61+7)%100}%;--snow-size:${16+i%4*2}px;--snow-duration:${13+i%6}s;--snow-delay:${-i*1.8}s;--snow-drift:${i%2?26:-20}px;`;atmosphere.append(flake);}document.body.append(atmosphere);document.querySelectorAll('dialog[open],[popover]:popover-open').forEach(frostDialog);raiseAtmosphere();
 }
 document.addEventListener('toggle',event=>{if(event.newState==='open'&&event.target!==atmosphere&&event.target?.matches?.('dialog,[popover]')){frostDialog(event.target);raiseAtmosphere();}},true);
 globalThis.WMOFChristmasTheme=Object.freeze({palette,mapColor,semantic,componentCSS,enhanceClock,ranges,setActive});
})();
