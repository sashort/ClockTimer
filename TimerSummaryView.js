(() => {
 'use strict';
 // Owns fitting for the shared Order Filler / Drop-In percentage row.
 // Text is measured at the preferred responsive size; the Sync column never scales.
 class PercentSummaryLayout {
  static instances=new WeakMap();
  static attach(row){
   if(!row || this.instances.has(row))return;
   this.instances.set(row,new this(row));
  }
  constructor(row){
   this.row=row;
   this.context=row.ownerDocument.createElement('canvas').getContext('2d');
   const schedule=()=>{
    if(this.frame)return;
    this.frame=requestAnimationFrame(()=>{this.frame=0;this.fit();});
   };
   this.resize=new ResizeObserver(schedule);
   this.resize.observe(row);
   this.reference=row.closest('.app')?.querySelector('.scope-connection-button');
   if(this.reference)this.resize.observe(this.reference);
   this.mutations=new MutationObserver(records=>{
    if(records.some(record=>!(record.target.closest?.('.goal-bar-svg') || record.target.parentElement?.closest?.('.goal-bar-svg'))))schedule();
   });
   this.mutations.observe(row,{childList:true,characterData:true,attributes:true,attributeFilter:['hidden'],subtree:true});
   const app=row.closest('.app'),clock=app?.querySelector('clock-timer');
   if(clock)this.resize.observe(clock);
   if(app){const keys=['data-speech-active','data-trip-log-pinned','data-action-display','data-percentage-display','data-compact-header','data-compact-header-rows','data-compact-timed','data-goal-countdown','data-interval-state'],snapshot=()=>keys.map(k=>app.getAttribute(k)).join('|');this.layoutKey=snapshot();this.layoutChanges=new MutationObserver(()=>{const key=snapshot();if(key!==this.layoutKey){this.layoutKey=key;this.watchBalance();}});this.layoutChanges.observe(app,{attributes:true,attributeFilter:keys});}
   row.ownerDocument.fonts?.ready.then(schedule);
   schedule();
  }
  watchBalance(){
   this.balanceUntil=performance.now()+1100;if(this.balanceFrame)return;
   const step=()=>{this.balance();if(performance.now()<this.balanceUntil)this.balanceFrame=requestAnimationFrame(step);else this.balanceFrame=0;};this.balanceFrame=requestAnimationFrame(step);
  }
  balance(){
   const row=this.row,app=row.closest('.app'),clock=app?.querySelector('clock-timer');if(!clock||app.clientHeight<300)return;
   const visible=e=>e&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden';
   const timer=app.querySelector('.compact-interval-timer'),readouts=[...app.querySelectorAll('#standardTimeLabel,#standardTimeValue,#renderedTimeLabel,#renderedTimeValue')],topElements=app.dataset.compactHeader==='true'?[app.querySelector('.compact-top-header')]:visible(timer)&&!timer.hidden?timer.dataset.kind==='goal'?[...readouts,...timer.children]:[...timer.children]:readouts;
   const top=Math.max(...topElements.filter(visible).map(e=>e.getBoundingClientRect().bottom));
   const controls=app.querySelector('.trip-action-controls');let bottom;
   if(app.dataset.actionDisplay!=='compact'&&visible(controls)&&controls.getBoundingClientRect().height>0)bottom=controls.getBoundingClientRect().top;
   else if(visible(clock)){
    const rect=clock.getBoundingClientRect(),insets=[...clock.children].filter(e=>e.localName==='ring-container'&&parseFloat(e.renderedWidth)>0).map(e=>parseFloat(e.renderedInset)).filter(Number.isFinite);
    bottom=rect.top+(insets.length?Math.min(...insets):0);
   }
   if(!Number.isFinite(top)||!Number.isFinite(bottom))return;
   let barTop,barBottom;
   if(row.dataset.percentageDisplay==='bar'){
    const svg=row.querySelector('.goal-bar-svg');if(!svg||!svg.dataset.visibleTop)return;const rect=svg.getBoundingClientRect();barTop=rect.top+Number(svg.dataset.visibleTop);barBottom=rect.top+Number(svg.dataset.visibleBottom);
   }else{
    const boxes=[...row.querySelectorAll(':scope > strong,:scope > span,:scope > .percent-value-button')].filter(visible).map(e=>e.getBoundingClientRect());if(!boxes.length)return;barTop=Math.min(...boxes.map(b=>b.top));barBottom=Math.max(...boxes.map(b=>b.bottom));
   }
   const old=Number(row.dataset.verticalBalance)||0,height=barBottom-barTop;if(bottom-top<height+8)return;
   const shift=(barTop+barBottom)/2+old-(top+bottom)/2;
   if(Math.abs(shift-old)>.15){row.dataset.verticalBalance=String(shift);row.style.translate=`0 ${-shift}px`;}
   row.dataset.topGap=String(barTop+old-shift-top);row.dataset.bottomGap=String(bottom-barBottom-old+shift);
  }
  fit(){
   const row=this.row,box=row.getBoundingClientRect();
   if(!box.width || !this.context)return;
   const visible=!row.querySelector('.goal-sync-button')?.hidden;
   const badgeWidth=visible?40:0;
   const reference=this.reference?.getBoundingClientRect();
   // Fit against the destination inset, not its animated intermediate value.
   const inset=!visible?0:reference?.width
    ?Math.max(0,box.right-(reference.left+reference.width/2)-20):6;
   row.style.setProperty('--summary-sync-inset',`${inset}px`);
   const style=getComputedStyle(row),base=parseFloat(style.fontSize);
   const cells=[row.querySelector('#currentPercentValue'),row.querySelector(':scope > span'),row.querySelector('#goalPercentValue')];
   if(cells.some(cell=>!cell))return;
   if(row.dataset.percentageDisplay==='bar'){
    row.style.gridTemplateColumns=`minmax(0, 1fr) ${badgeWidth}px`;
    GoalBar.instances.get(row)?.schedule();return;
   }
   const widths=cells.map(cell=>{
    const textStyle=getComputedStyle(cell);
    this.context.font=`${textStyle.fontStyle} ${textStyle.fontWeight} ${base}px ${textStyle.fontFamily}`;
    const spacing=parseFloat(textStyle.letterSpacing)||0;
    return Math.max(1,this.context.measureText(cell.textContent).width+spacing*cell.textContent.length);
   });
   const gap=parseFloat(style.getPropertyValue('--summary-text-gap'))||12;
   // Reserve only the real Sync track plus its cloud-aligned right inset.
   // Two equal flexible spaces center the entire expression before that track.
   const available=Math.max(1,row.clientWidth-inset-badgeWidth-4*gap-3);
   const scale=Math.min(1,available/widths.reduce((sum,width)=>sum+width,0));
   row.style.setProperty('--summary-percent-font-size',`${base*scale}px`);
   row.style.gridTemplateColumns=`minmax(0, 1fr) ${widths[0]*scale+1}px ${widths[1]*scale+1+2*gap}px ${widths[2]*scale+1}px minmax(0, 1fr) ${badgeWidth}px`;this.balance();
  }
 }
 const svgNS='http://www.w3.org/2000/svg';
 const svgElement=(name,attributes={})=>{const e=document.createElementNS(svgNS,name);for(const [key,value] of Object.entries(attributes))e.setAttribute(key,value);return e;};
 const barElement=(className,tag='div',attributes={})=>{const element=document.createElement(tag);if(className)element.className=className;for(const [name,value] of Object.entries(attributes))element.setAttribute(name,value);return element;};
 const barRect=(element,{x=0,y=0,width=0,height=0,radius=0})=>{for(const [name,value] of Object.entries({x,y,width,height,radius}))element.style.setProperty('--bar-'+name,value+'px');};
 const barTextY=(element,y)=>{element.dataset.baseline=String(y);element.style.top=y+'px';};
 const barTextWidth=element=>element.getBoundingClientRect().width;
 const barTextBounds=element=>{const rect=element.getBoundingClientRect();return{x:-rect.width/2,y:Number(element.dataset.baseline||0)-rect.height*.8,width:rect.width,height:rect.height};};
 function goalFont(parts,size){parts.group.style.setProperty('--goal-label-size',size+'px');}
 const near=(a,b)=>Math.abs(a-b)<1e-6;
 // Eight cubic segments in both forms: the facing curves become the corridor.
 function goalShape(radius,merged=false,center,neck){
  const f=n=>Number(n.toFixed(4));let values=[];
  if(!merged){
   const step=Math.PI/4,k=4/3*Math.tan(step/4);values=[0,-radius];
   for(let i=0;i<8;i++){const a=-Math.PI/2+i*step,b=a+step;values.push(radius*(Math.cos(a)-k*Math.sin(a)),radius*(Math.sin(a)+k*Math.cos(a)),radius*(Math.cos(b)+k*Math.sin(b)),radius*(Math.sin(b)-k*Math.cos(b)),radius*Math.cos(b),radius*Math.sin(b));}
  }else{
   const r=radius,h=neck??r*.45,gap=4,c=center??Math.sqrt(r*r-h*h)+gap/2,k=.55228475*r;
   values=[0,-h,gap/2,-h,c-r*.8,-r,c,-r,c+k,-r,c+r,-k,c+r,0,c+r,k,c+k,r,c,r,c-r*.8,r,gap/2,h,0,h,-gap/2,h,-c+r*.8,r,-c,r,-c-k,r,-c-r,k,-c-r,0,-c-r,-k,-c-k,-r,-c,-r,-c+r*.8,-r,-gap/2,-h,0,-h];
  }
  return `M ${values.slice(0,2).map(f).join(' ')} `+Array.from({length:8},(_,i)=>'C '+values.slice(2+i*6,8+i*6).map(f).join(' ')).join(' ')+' Z';
 }
 function goalClip(radius,merged,center,x,y,neck){let i=0;const shifted=goalShape(radius,merged,center,neck).replace(/-?\d+(?:\.\d+)?/g,value=>Number((Number(value)+(i++%2?y:x)).toFixed(4)));return `path("${shifted}")`;}
 class TimerSpaceLayout{
  static views=new WeakMap();
  static attach(app){if(!app?.querySelector('.clock-region')||this.views.has(app))return;this.views.set(app,new this(app));}
  constructor(app){this.app=app;const schedule=()=>{if(this.frame)return;this.frame=requestAnimationFrame(()=>{this.frame=0;this.fit();});};this.resize=new ResizeObserver(schedule);this.resize.observe(app);this.mutations=new MutationObserver(schedule);this.mutations.observe(app,{attributes:true,attributeFilter:['data-percentage-display','data-action-display','data-trip-state','data-interval-state','data-speech-active','data-trip-log-pinned','data-compact-header','data-compact-header-rows','data-compact-timed','data-goal-countdown']});window.addEventListener('wmof-seasonal-theme-change',schedule);schedule();}
  fit(){
   const app=this.app;if(app.dataset.percentageDisplay!=='bar'||app.clientHeight<300)return;
   const style=getComputedStyle(app),px=name=>parseFloat(style.getPropertyValue(name))||0;
   const compact=app.dataset.actionDisplay==='compact',down=app.dataset.intervalState==='down';
   const header=app.querySelector('.app-header')?.getBoundingClientRect().height||42,summary=app.dataset.compactHeader==='true'?px('--compact-top-primary-height')+(app.dataset.compactHeaderRows==='2'?px('--compact-top-row-gap')+px('--compact-top-interval-height'):0):px('--timer-summary-header-height')||78;
   const footer=px('--trip-log-row-height')+px('--speech-command-row-height')+px('--speech-mic-row-height');
   const rails=compact?(app.clientHeight<=650?104:132):0;
   const contentWidth=app.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),contentHeight=app.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
   const clock=down&&!compact?0:compact?Math.max(0,contentWidth-rails):contentWidth*.8;
   const controls=compact?0:down?(app.clientHeight<=650?156:230):app.querySelector('.trip-action-controls')?.getBoundingClientRect().height||0;
   const reserve=app.dataset.compactHeader==='true'?0:(compact&&app.dataset.compactTimed==='true'||app.dataset.goalCountdown==='true')?(app.clientHeight<=650?64:76):0;
   const avatarExtra=(globalThis.WMOFGoalBarAvatar?.scale??2)-1,extra=(down?68:48)*avatarExtra;
   const minimum=(down?168:140)+extra;const spare=contentHeight-header-summary-footer-controls-reserve-clock-24-minimum;
   const height=Math.round(Math.max(minimum,Math.min(200+extra,minimum+Math.max(0,spare)*.5)));
   if(app.style.getPropertyValue('--goal-bar-height')!==height+'px')app.style.setProperty('--goal-bar-height',height+'px');
   const space=contentHeight-header-summary-footer-controls-reserve;const diameter=Math.max(0,Math.min(clock,space-height-16)),leading=down&&!compact?0:Math.max(0,(space-height-diameter-16)/2);
   for(const [name,value] of [['--goal-bar-leading-space',leading],['--clock-stage-diameter',diameter]])if(app.style.getPropertyValue(name)!==value+'px')app.style.setProperty(name,value+'px');
  }
 }
 class GoalBar{
  static instances=new WeakMap();
  static attach(row){if(!this.instances.has(row))this.instances.set(row,new this(row));return this.instances.get(row);}
  constructor(row){
   this.row=row;this.nodes=new Map();this.previous=new Map();this.units=[];this.motion=new Map();
   // The historical class name is retained for layout compatibility; this is HTML.
   this.surface=barElement('goal-bar-elements goal-bar-svg','div',{role:'group','aria-label':'Goal bar · Edit goals'});
   this.track=barElement('goal-bar-track goal-bar-rect');this.outline=barElement('goal-bar-outline goal-bar-rect','div',{'aria-hidden':'true'});this.fill=barElement('goal-bar-fill goal-bar-rect');this.segment=barElement('goal-bar-segment goal-bar-rect');
   this.ticks=barElement('goal-bar-scale-ticks','div',{'aria-hidden':'true'});this.tickNodes=new Map();
   this.connectors=barElement('goal-bar-connectors','div',{'aria-hidden':'true'});this.layer=barElement('goal-bar-nodes');
   this.leftCompression=barElement('goal-bar-compression goal-bar-compression-left','div',{'aria-hidden':'true'});this.rightCompression=barElement('goal-bar-compression goal-bar-compression-right','div',{'aria-hidden':'true'});
   let press=null,suppressClick=false,suppressUntil=0;
   const choicesForNode=node=>{if(!node)return null;const choices=String(node.dataset.members||node.dataset.nodeId).split(' ').filter(id=>['trip','total','standard'].includes(id));const snapshot=this.state?.goal_bar?.nodes||[];if(choices.some(id=>near(snapshot.find(n=>n.id===id)?.percent,100))&&!choices.includes('standard'))choices.push('standard');return choices;};
   const nodeChoices=event=>{
    const shape=event.target.closest?.('.goal-bar-marker,.goal-bar-info-hit'),node=shape?.closest('.goal-bar-node');
    if(!shape||!node||node.getAttribute('aria-hidden')==='true'||node.classList.contains('is-current')||getComputedStyle(shape).pointerEvents==='none')return null;
    // CSS clipping owns the hit contour, including rounded corners and merged cutouts.
    // Recheck the point when touch/pointer capture keeps targeting the pressed element.
    const hit=document.elementFromPoint(event.clientX,event.clientY);
    if(hit?.closest('.goal-bar-marker,.goal-bar-info-hit')!==shape)return null;
    return choicesForNode(node);
   };
   const gesture=(choices,edit)=>this.row.dispatchEvent(new CustomEvent(edit?'goal-bar-edit':'goal-bar-select',{bubbles:true,detail:{choices}}));
   this.surface.addEventListener('pointerdown',event=>{suppressClick=false;if(this.state?.goal_type!=='auto')return;const choices=nodeChoices(event);if(!choices?.length)return;press={x:event.clientX,y:event.clientY,timer:setTimeout(()=>{suppressClick=true;suppressUntil=performance.now()+1000;gesture(choices,false);press=null;},550)};});
   const cancel=()=>{if(press)clearTimeout(press.timer);press=null;};
   this.surface.addEventListener('pointermove',e=>{if(press&&(!nodeChoices(e)||Math.hypot(e.clientX-press.x,e.clientY-press.y)>8))cancel();});this.surface.addEventListener('pointercancel',cancel);this.surface.addEventListener('pointerleave',cancel);this.surface.addEventListener('pointerup',cancel);
   this.surface.addEventListener('contextmenu',e=>{if(nodeChoices(e))e.preventDefault();});
   this.surface.addEventListener('click',event=>{cancel();if(suppressClick){suppressClick=false;if(performance.now()<suppressUntil)return;}const choices=nodeChoices(event);if(choices?.length)gesture(choices,true);});this.surface.addEventListener('keydown',event=>{if(!['Enter',' '].includes(event.key))return;const choices=choicesForNode(event.target.closest?.('.goal-bar-node'));if(choices?.length){event.preventDefault();gesture(choices,true);}});
   this.surface.append(this.track,this.fill,this.segment,this.ticks,this.outline,this.connectors,this.layer,this.leftCompression,this.rightCompression);row.append(this.surface);this.avatarOverlay=svgElement('svg',{class:'goal-bar-avatar-overlay','aria-hidden':'true'});this.surface.append(this.avatarOverlay);this.avatar=globalThis.WMOFGoalBarAvatar?.create(this.avatarOverlay,row);
   this.probe=barElement('goal-bar-text goal-bar-probe','span',{'aria-hidden':'true'});this.surface.append(this.probe);this.widthDigits=new Map();
   this.resize=new ResizeObserver(()=>this.schedule());this.resize.observe(this.surface);TimerSpaceLayout.attach(row.closest('.app'));
  }
  reduced(){return this.initial||matchMedia('(prefers-reduced-motion: reduce)').matches;}
  reset(){for(const animation of this.motion.values())animation.cancel();this.motion.clear();this.layer.replaceChildren();this.nodes.clear();this.units=[];this.previous.clear();this.initial=true;}
  update(state){this.avatar?.update(state,this.row.dataset.percentageDisplay==='bar');const key=state?.trip_start_component?.value??null;if(key!==this.key){this.reset();this.key=key;}this.state=state;this.schedule();}
  schedule(){if(this.frame)return;this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw();});}
  tween(element,key,from,to,{duration=360,force=false,frames}={}){
   if(!force&&Object.entries(to).every(([k,v])=>element.style[k]===v))return Promise.resolve();
   this.motion.get(key)?.cancel();for(const [k,v] of Object.entries(to))element.style[k]=v;
   if(this.reduced())return Promise.resolve();
   const animation=element.animate(frames||[from,to],{duration,easing:'ease-in-out'});this.motion.set(key,animation);
   return animation.finished.catch(()=>{}).then(()=>{if(this.motion.get(key)===animation)this.motion.delete(key);});
  }
  move(element,key,x,y,{bounds}={}){
   // CSS serializes translations at limited precision. Comparing its string to
   // an unrounded coordinate restarted the same tween on every resize/render.
   if(element.style.transform){const destination=new DOMMatrix(element.style.transform);if(Math.abs(destination.m41-x)<.01&&Math.abs(destination.m42-y)<.01)return Promise.resolve();}
   let from=getComputedStyle(element).transform;if(from==='none')from=`translate(${x}px, ${y}px)`;
   if(bounds){const matrix=new DOMMatrix(from);from=`translate(${Math.max(bounds[0],Math.min(bounds[1],matrix.m41))}px, ${y}px)`;}
   return this.tween(element,key,{transform:from},{transform:`translate(${x}px, ${y}px)`});
  }
  node(id){
   if(this.nodes.has(id))return this.nodes.get(id);
   const group=barElement('goal-bar-node','div',{'data-node-id':id}),markerGroup=barElement('goal-bar-marker-group'),stack=barElement('goal-bar-value-stack');
   const marker=barElement('goal-bar-marker'),glyph=barElement('goal-bar-text goal-bar-glyph','span'),glyph2=barElement('goal-bar-text goal-bar-glyph','span');
   const targetFrame=barElement('goal-bar-target-frame goal-bar-rect','div',{'aria-hidden':'true'}),infoHit=barElement('goal-bar-info-hit goal-bar-rect','div',{'aria-hidden':'true'});
   const time=barElement('goal-bar-text goal-bar-time','span'),percent=barElement('goal-bar-text goal-bar-percent','span'),title=barElement('goal-bar-accessible-title','span');
   const boundIndicator=barElement('goal-bounding-marker','span',{'aria-hidden':'true'});boundIndicator.style.opacity='0';markerGroup.append(marker,glyph,glyph2,boundIndicator);
   stack.append(infoHit,targetFrame,time,percent);group.append(markerGroup,stack,title);this.layer.append(group);
   const overridePin=barElement('goal-bar-override-pin','span',{'aria-hidden':'true'});overridePin.append(barElement('goal-bar-pin-icon','span'));markerGroup.append(overridePin);
   const parts={group,markerGroup,stack,overridePin,boundIndicator,marker,glyph,glyph2,targetFrame,infoHit,time,percent,title,fresh:true};this.nodes.set(id,parts);return parts;
  }
  makeUnits(data){
   const raw=(data.nodes||[]).map(n=>n.current&&n.unbounded?{...n,percent:Math.max(150,...(data.nodes||[]).filter(g=>!g.current&&Number.isFinite(g.percent)).map(g=>g.percent)),percentText:"\u2014"}:n).filter(n=>Number.isFinite(n.percent)&&(n.current||n.percent>0)),goals=raw.filter(n=>!n.current),available=goals.filter(n=>!n.failed),allFailed=data.active!==false&&!available.length;
   const visible=raw.filter(n=>n.current||!n.failed||n.id==='standard'||near(n.percent,100));
   const units=[],goalsToGroup=visible.filter(n=>!n.current&&n.id!=='standard');
   for(const goal of goalsToGroup){let unit=units.find(u=>near(u.percent,goal.percent));if(!unit){unit={...goal,members:[]};units.push(unit);}unit.members.push(goal.id);unit.failed=unit.failed&&goal.failed;}
   for(const unit of units){
    unit.members.sort((a,b)=>({trip:0,total:1}[a]??0)-({trip:0,total:1}[b]??0));
    const unchanged=unit.members.find(id=>near(this.previous.get(id)?.percent??NaN,unit.percent));
    const previousOwner=this.units.find(u=>near(u.percent,unit.percent)&&unit.members.includes(u.id));
    unit.id=previousOwner?.id||unchanged||unit.members[0];unit.merged=unit.members.length>1;
   }
   for(const node of visible.filter(n=>n.current||n.id==='standard'))units.push({...node,members:[node.id]});
   units.sort((a,b)=>a.percent-b.percent||Number(a.current)-Number(b.current)||(a.id==='standard'?-1:b.id==='standard'?1:0));
   return {raw,goals,available,allFailed,units};
  }
  currentPercentWidth(unit,parts){
   const style=getComputedStyle(parts.percent),fields=['fontFamily','fontSize','fontWeight','fontStyle','fontStretch','fontVariantNumeric','fontFeatureSettings','letterSpacing'],key=fields.map(name=>style[name]).join('|');
   for(const name of fields)this.probe.style[name]=style[name];
   let digit=this.widthDigits.get(key);
   if(digit===undefined){let widest=-1;for(const value of '0123456789'){this.probe.textContent=value;const width=barTextWidth(this.probe);if(width>widest){widest=width;digit=value;}}if(this.widthDigits.size>64)this.widthDigits.clear();this.widthDigits.set(key,digit);}
   const rounded=Number(Math.abs(unit.percent).toFixed(2)),digits=Math.max(1,String(Math.floor(rounded)).length);
   this.probe.textContent=digit.repeat(digits)+'.'+digit.repeat(2)+'%';
   parts.group.dataset.percentDigits=String(digits);
   const width=barTextWidth(this.probe);parts.group.dataset.reservedPercentWidth=String(width);return width;
  }
  draw(){
   if(this.row.dataset.percentageDisplay!=='bar')return;
   const data=this.state?.goal_bar||{},width=this.surface.getBoundingClientRect().width,height=this.surface.getBoundingClientRect().height;if(!(width>0&&height>0))return;
   this.avatarOverlay.setAttribute('viewBox',`0 0 ${width} ${height}`);
   const {raw,goals,available,allFailed,units}=this.makeUnits(data),active=data.active!==false,oldUnits=this.units;
   const avatarSpace=this.avatar?.topSpace(this.state)||0;const count=units.length||1,r=Math.max(9,Math.min(25,height*.11)),preferred=Math.max(9,Math.min(28,height*.17,(width-12)/(count*4.1+1),(height-2*(r+5)-avatarSpace-16)/(active?2.6:1.15)));
   const at100=units.find(u=>u.id!=='standard'&&!u.current&&near(u.percent,100)),standard=units.find(u=>u.id==='standard');
   const labelUnits=units.filter(u=>u.id==='standard'?!at100:(u.current||!u.failed||near(u.percent,100))),padding=6,gap=7;
   const target=(!active&&this.state?.goal_type==="auto"?null:available.find(n=>n.id===this.state?.effective_goal_type))||available.toSorted((a,b)=>b.percent-a.percent)[0];let labelTarget=units.find(u=>u.members.includes(target?.id));if(labelTarget===standard&&at100)labelTarget=at100;
   for(const unit of units){const p=this.node(unit.id);unit.detailed=labelUnits.includes(unit);
    const prior=oldUnits.find(u=>u.members.includes(unit.id));
    if(prior&&!unit.current&&!prior.merged&&!unit.merged&&!near(prior.percent,unit.percent)&&p.percent.textContent&&!this.reduced()){
     p.ghost?.remove();const ghost=p.ghost=barElement('goal-bar-value-ghost','div',{'aria-hidden':'true'});ghost.append(p.time.cloneNode(true),p.percent.cloneNode(true));p.stack.append(ghost);
     p.widthRatio=Math.max(...[...ghost.children].map(e=>barTextWidth(e)))/Math.max(1,parseFloat(getComputedStyle(p.time).fontSize));
     this.tween(ghost,unit.id+'-old-values',{opacity:'1'},{opacity:'0'},{force:true,duration:140}).then(()=>{if(p.ghost===ghost){ghost.remove();p.ghost=null;p.widthRatio=0;this.schedule();}});
     this.tween(p.time,unit.id+'-new-time',{opacity:'0'},{opacity:'1'},{force:true});this.tween(p.percent,unit.id+'-new-percent',{opacity:'0'},{opacity:'1'},{force:true});
    }
p.time.textContent=active&&unit.detailed&&unit.id!=='standard'?(unit.time||'—'):'';p.percent.textContent=unit.detailed?(unit.percentText??`${unit.current?Number(unit.percent.toFixed(2)):Math.ceil(unit.percent-1e-9)}%`):'';goalFont(p,preferred);}
   const measure=u=>{const p=this.node(u.id);return Math.max(barTextWidth(p.time),u.current&&!u.percentText?this.currentPercentWidth(u,p):barTextWidth(p.percent),(p.widthRatio||0)*parseFloat(getComputedStyle(p.time).fontSize));};
   const boxPadding=labelUnits.reduce((sum,u)=>sum+(u===labelTarget||!u.current&&near(u.percent,100)?10:0),0),total=labelUnits.reduce((n,u)=>n+measure(u),0),fontScale=Math.min(1,Math.max(1,width-padding*2-gap*Math.max(0,labelUnits.length-1)-boxPadding)/Math.max(1,total));
   let font=preferred*fontScale;for(const unit of labelUnits){const p=this.node(unit.id);goalFont(p,font);unit.half=measure(unit)/2+(unit===labelTarget||!unit.current&&near(unit.percent,100)?5:0);}
   // Only an active trip pins its label to Standard. Idle labels must inset
   // independently without moving the endpoint after its outer bounds are measured.
   const pin=active&&standard?(at100||standard):undefined,wide=units.some(u=>u.merged)?Math.sqrt(r*r-(r*.45)**2)+2+r+1:0;
   const margin=Math.max(30,(pin?.half||0)+padding+3,wide+(at100?.merged&&active?30:6));let left=margin,right=Math.max(left,width-margin);
   const low=!active||allFailed?0:Math.min(...available.map(n=>Math.min(150,n.percent))),high=!active?(data.scale_max||100):allFailed?100:Math.max(low,Math.min(150,raw.find(n=>n.current)?.percent??150),units.some(u=>!u.current&&u.failed&&near(u.percent,100))?100:0);
   // Equal counted-time distances are equal screen distances. Standard / ratio
   // is reciprocal in percent; the explicit zero-origin fallback stays finite.
   const fraction=value=>{const bounded=Math.min(high,Math.max(low,value));return high===low?1:active&&low>0?(1/low-1/bounded)/(1/low-1/high):(bounded-low)/Math.max(1e-9,high-low);};
   // Retain a compact lower-scale band so sub-target 5% ticks remain
   // visible even while Current is above Standard. Both bands use counted time.
   const showSubstandardTicks=this.state?.goal_bounding===false||(raw.find(node=>node.current)?.percent??Infinity)<100;
   const lowerBand=active&&showSubstandardTicks&&low>5&&!allFailed?Math.min(52,(right-left)*.2):0;
   const lowerFraction=value=>(1/5-1/Math.max(5,value))/(1/5-1/low);
   const position=value=>lowerBand&&value<low?left+lowerFraction(value)*lowerBand:left+lowerBand+fraction(value)*(right-left-lowerBand);
   for(let i=0;i<units.length;i++){
    const unit=units[i],previous=units[i-1];unit.radius=unit.id==='standard'?1:unit.current?4:unit.merged?Math.sqrt(r*r-(r*.45)**2)+2+r+1:r+1;
    unit.x=position(unit.percent);
    if(previous&&!(near(unit.percent,100)&&previous.id==='standard'))unit.x=Math.max(unit.x,previous.x+previous.radius+unit.radius);
   }
   // Resolve crowding from the right without dragging an unrelated left goal
   // back and forth as Current approaches the 100% marker.
   for(let i=units.length-1;i>=0;i--){const unit=units[i],next=units[i+1];unit.x=Math.min(unit.x,next?(unit.id==='standard'&&near(next.percent,100)?next.x:next.x-next.radius-unit.radius):right);}
   if(at100&&standard)standard.x=at100.x;
   // Labels stay within the actual track/marker extent, rather than using the
   // bar viewport as extra space. Preserve the centered 100% anchor by letting
   // the track include its stack, then center that complete extent once.
   if(pin&&standard)left=Math.min(left,standard.x-pin.half-.75);
   const visualLeft=Math.min(left,...units.map(u=>u.x-u.radius)),visualRight=Math.max(right,...units.map(u=>u.x+u.radius));
   const lc=Boolean(data.available&&active&&low>0&&!allFailed),rc=Boolean(data.available&&active&&goals.some(n=>n.failed));
   const firstNodeEdge=units.length?Math.min(left,...units.map(u=>u.x-u.radius)):left,lastNodeEdge=units.length?Math.max(right,...units.map(u=>u.x+u.radius)):right;
   const outerLeft=Math.min(visualLeft,lc?firstNodeEdge-25:visualLeft),outerRight=Math.max(visualRight,rc?lastNodeEdge+25:visualRight);
   const centerShift=width/2-(outerLeft+outerRight)/2;
   left+=centerShift;right+=centerShift;for(const unit of units)unit.x+=centerShift;
   // Boxes, including their border, may use space beneath a continuation
   // arrow when present; otherwise track/node endpoints remain the limit.
   const labelLeft=Math.max(padding,outerLeft+centerShift)+.75,labelRight=Math.min(width-padding,outerRight+centerShift)-.75;
   const labelNeed=labelUnits.reduce((sum,u)=>sum+u.half*2,0)+gap*Math.max(0,labelUnits.length-1);
   if(labelNeed>labelRight-labelLeft){font*=Math.max(.01,(labelRight-labelLeft-gap*Math.max(0,labelUnits.length-1)-boxPadding)/Math.max(1,labelNeed-gap*Math.max(0,labelUnits.length-1)-boxPadding));for(const unit of labelUnits){const p=this.node(unit.id);goalFont(p,font);unit.half=measure(unit)/2+(unit===labelTarget||!unit.current&&near(unit.percent,100)?5:0);}}
   // Keep the 100% stack centered on Standard and fit other stacks on its side.
   if(pin){
    const i=labelUnits.indexOf(pin),before=labelUnits.slice(0,i),after=labelUnits.slice(i+1);
    const leftNeed=before.reduce((n,u)=>n+u.half*2,0)+(pin.half||0)+gap*before.length,rightNeed=after.reduce((n,u)=>n+u.half*2,0)+(pin.half||0)+gap*after.length;
    // Keep the 100% label centered on Standard, but reserve readable room on
    // both sides. Approaching Current must not squeeze every font toward zero.
    pin.labelX=Math.max(labelLeft+leftNeed,Math.min(labelRight-rightNeed,pin.x));
    pin.x=pin.labelX;if(standard)standard.x=pin.x;
    let edge=pin.labelX-pin.half-gap;for(let j=before.length-1;j>=0;j--){const u=before[j];u.labelX=Math.min(u.x,edge-u.half);edge=u.labelX-u.half-gap;}
    let leftEdge=labelLeft;for(const u of before){u.labelX=Math.max(u.labelX,leftEdge+u.half);leftEdge=u.labelX+u.half+gap;}
    let edgeRight=pin.labelX+pin.half+gap;for(const u of after){u.labelX=Math.max(u.x,edgeRight+u.half);edgeRight=u.labelX+u.half+gap;}
    edge=labelRight;for(let j=after.length-1;j>=0;j--){const u=after[j];u.labelX=Math.min(u.labelX,edge-u.half);edge=u.labelX-u.half-gap;}
   }
   if(!pin&&labelUnits.length){
    let edge=labelLeft;for(const unit of labelUnits){unit.labelX=Math.max(unit.x,edge+unit.half);edge=unit.labelX+unit.half+gap;}
    edge=labelRight;for(let i=labelUnits.length-1;i>=0;i--){const unit=labelUnits[i];unit.labelX=Math.min(unit.labelX,edge-unit.half);edge=unit.labelX-unit.half-gap;}
   }
   for(const unit of units)unit.labelX??=unit.x;
   const halfLine=r+5,timeOffset=halfLine+7+font,percentOffset=active?timeOffset+font*1.25:halfLine+5+font*.8;
   const y=Math.max(halfLine+avatarSpace+2,height-percentOffset-font*.35-6),thickness=Math.max(14,r*1.3);
   this.row.style.setProperty('--goal-bar-sync-offset',(y-height+20)+'px');this.surface.dataset.barY=String(y);this.surface.dataset.markerRadius=String(r);this.surface.dataset.labelLeft=String(labelLeft);this.surface.dataset.labelRight=String(labelRight);this.surface.dataset.visibleTop=String(y-halfLine-avatarSpace-1);this.surface.dataset.visibleBottom=String(y+percentOffset+font*.35+4);
   this.surface.dataset.phase=data.all_failed||data.phase==='overtime'?'overtime':data.phase==='b-game'?'b-game':'trip';this.surface.dataset.down=String(Boolean(data.down));this.surface.dataset.allFailed=String(Boolean(allFailed));
   const current=units.find(u=>u.current),currentX=active?current?.x??left:right,targetUnit=units.find(u=>u.members.includes(target?.id)),targetX=targetUnit?.x??right;
   for(const element of [this.track,this.fill,this.segment,this.outline])barRect(element,{x:left,y:y-thickness/2,width:Math.max(0,right-left),height:thickness,radius:thickness/2});
   for(const [name,value] of Object.entries({top:y-thickness/2+1.5,right:width-right+1.5,bottom:height-y-thickness/2+1.5,left:left+1.5,radius:Math.max(0,thickness/2-1.5)}))this.ticks.style.setProperty('--tick-clip-'+name,value+'px');
   const tickLeft=units.find(u=>near(u.percent,low))?.x??left,tickRight=units.find(u=>near(u.percent,high))?.x??right;
   const tickMinimum=Math.max(showSubstandardTicks?0:100,lowerBand?5:Math.ceil(low/5)*5);
   const visibleTicks=new Set();if(active&&data.available)for(let percent=tickMinimum;percent<=Math.min(150,high)+1e-7;percent+=5){
    visibleTicks.add(percent);let tick=this.tickNodes.get(percent);if(!tick){tick=barElement('goal-bar-scale-tick','span',{'data-percent':percent});tick.style.opacity='0';this.tickNodes.set(percent,tick);this.ticks.append(tick);}
    tick.dataset.exiting='false';this.tween(tick,'scale-tick-opacity-'+percent,{opacity:tick.style.opacity||'0'},{opacity:'.6'},{duration:220});
    tick.style.setProperty('--goal-tick-height',thickness*.46+'px');this.move(tick,'scale-tick-'+percent,lowerBand&&percent<low?left+lowerFraction(percent)*(tickLeft-left):tickLeft+fraction(percent)*(tickRight-tickLeft),y);
   }
   for(const [percent,tick] of this.tickNodes)if(!visibleTicks.has(percent)&&tick.dataset.exiting!=='true'){
    tick.dataset.exiting='true';this.tween(tick,'scale-tick-opacity-'+percent,{opacity:getComputedStyle(tick).opacity},{opacity:'0'},{duration:180}).then(()=>{if(tick.dataset.exiting==='true'&&this.tickNodes.get(percent)===tick){tick.remove();this.tickNodes.delete(percent);this.motion.get('scale-tick-'+percent)?.cancel();this.motion.delete('scale-tick-'+percent);}});
   }
   barRect(this.fill,{x:allFailed?currentX:left,y:y-thickness/2,width:Math.max(0,allFailed?right-currentX:currentX-left),height:thickness,radius:thickness/2});
   barRect(this.segment,{x:targetX,y:y-thickness/2,width:Math.max(0,currentX-targetX),height:thickness,radius:thickness/2});
   this.connectors.replaceChildren();if((!active||allFailed)&&data.available){const zero=barElement('goal-bar-text goal-bar-zero','span');zero.style.left=left+'px';barTextY(zero,y+percentOffset);zero.textContent='0%';this.connectors.append(zero);}
   this.surface.dataset.compressedLeft=String(lc);this.surface.dataset.compressedRight=String(rc);
   const firstEdge=units.length?Math.min(left,...units.map(u=>u.x-u.radius)):left,lastEdge=units.length?Math.max(right,...units.map(u=>u.x+u.radius)):right;
   this.leftCompression.style.display=lc?'':'none';this.leftCompression.style.transform=`translate(${firstEdge-18.5}px, ${y}px)`;this.rightCompression.style.display=rc?'':'none';this.rightCompression.style.transform=`translate(${lastEdge+18}px, ${y}px)`;
   this.displaying=new Set(units.map(u=>u.id));
   for(const [id,parts] of this.nodes){
    if(this.displaying.has(id))continue;if(parts.exiting)continue;parts.exiting=true;parts.group.setAttribute('aria-hidden','true');parts.group.style.pointerEvents='none';
    const mergedInto=units.find(u=>u.members.includes(id)),old=oldUnits.find(u=>u.id===id);
    let finished;
    if(mergedInto){
     this.move(parts.markerGroup,id,mergedInto.x,y);this.move(parts.stack,id+'-values',mergedInto.labelX,y);
     this.tween(parts.stack,id+'-fade',{opacity:getComputedStyle(parts.stack).opacity},{opacity:'0'});
     finished=this.tween(parts.markerGroup,id+'-marker-fade',{opacity:getComputedStyle(parts.markerGroup).opacity},{opacity:'0'});
    }else{
     const final=`translate(${width-(old?.x||0)+40}px, 0px)`;const animation=parts.group.animate([{transform:'translate(0px,0px)',opacity:1},{transform:`translate(${width-(old?.x||0)+10}px,-${r*2}px)`,opacity:.5},{transform:final,opacity:0}],{duration:this.reduced()?0:360,easing:'ease-in-out'});finished=animation.finished.catch(()=>{});this.motion.set(id+'-exit',animation);
    }
    finished.then(()=>{if(!this.displaying.has(id)){parts.group.remove();if(this.nodes.get(id)===parts)this.nodes.delete(id);}});
   }
   for(const unit of units){
    const parts=this.node(unit.id),source=oldUnits.find(u=>u.members.includes(unit.id)),changed=source&&!near(source.percent,unit.percent),split=source?.merged&&!unit.merged;
    if(parts.exiting){for(const key of [unit.id+'-exit',unit.id+'-marker-fade',unit.id+'-fade'])this.motion.get(key)?.cancel();parts.exiting=false;parts.group.style.transform='';parts.group.style.opacity='1';}
    if(source&&(parts.fresh||source.id!==unit.id)){
     parts.markerGroup.style.transform=`translate(${source.x}px, ${y}px)`;parts.stack.style.transform=`translate(${source.labelX}px, ${y}px)`;
     if(source.merged&&changed){const c=Math.sqrt(r*r-(r*.45)**2)+2;parts.markerGroup.style.transform=`translate(${source.x+(source.members.indexOf(unit.id)===0?-c:c)}px, ${y}px)`;parts.markerGroup.style.opacity='0';}
    }
    parts.group.removeAttribute('aria-hidden');parts.group.style.pointerEvents='';parts.group.setAttribute('role',unit.current||unit.id==='standard'&&!unit.detailed?'img':'button');if(unit.current||unit.id==='standard'&&!unit.detailed)parts.group.removeAttribute('tabindex');else parts.group.setAttribute('tabindex','0');parts.group.dataset.members=unit.members.join(' ');parts.group.dataset.details=String(unit.detailed);parts.group.dataset.merged=String(Boolean(unit.merged));
    parts.group.classList.toggle('is-current',Boolean(unit.current));parts.group.classList.toggle('is-failed',Boolean(unit.failed));
    const members=unit.members.map(id=>raw.find(n=>n.id===id)).filter(Boolean),label=n=>n.id==='total'?(this.state.goal_bar_total_label||n.label):n.label;
    parts.title.textContent=[members.map(label).join(' + '),unit.time,(unit.percentText??`${unit.current?Number(unit.percent.toFixed(2)):Math.ceil(unit.percent-1e-9)}%`),unit.failed?'Missed':''].filter(Boolean).join(' · ');parts.group.setAttribute('aria-label',parts.title.textContent);
    const selected=this.state?.goal_type==='auto'?this.state.auto_goal_override:null;
    const pinned=selected==='standard'?!unit.current&&near(unit.percent,100)&&unit.detailed:unit.members.includes(selected);parts.overridePin.style.display=pinned?'':'none';parts.group.dataset.autoLocked=String(pinned);if(!unit.current&&(unit.id!=='standard'||unit.detailed)&&this.state?.goal_type==='auto')parts.group.setAttribute('aria-pressed',String(pinned));else parts.group.removeAttribute('aria-pressed');
    if(pinned){const index=unit.members.indexOf(selected),offset=unit.merged&&selected!=='standard'?(index===0?-r*.85:r*.85):0;parts.overridePin.style.transform=`translate(${offset-(unit.id==='standard'?r*.4:r*.7)}px,${-r*.75}px)`;}
    const raised=members.some(n=>n.bounding?.adjusted),lower=!raised&&unit.percent<100&&unit.members.includes(this.state.effective_goal_type),direction=raised?'raised':lower?'lower':'';
    parts.group.dataset.goalBounding=direction;const boundingX=r*.6+(unit.merged?Math.sqrt(r*r-(r*.45)**2)+2:0);
    const markerInfo=raised?'Raised to 100%':lower?'Below-floor target':'';
    if(markerInfo){parts.title.textContent+=' · '+markerInfo;parts.group.setAttribute('aria-label',parts.title.textContent);}
    this.tween(parts.boundIndicator,unit.id+'-bounding-opacity',{opacity:getComputedStyle(parts.boundIndicator).opacity},{opacity:direction?'1':'0'});
    this.tween(parts.boundIndicator,unit.id+'-bounding-direction',{transform:getComputedStyle(parts.boundIndicator).transform==='none'?'translate(0px, 0px)':getComputedStyle(parts.boundIndicator).transform},{transform:`translate(${boundingX}px, ${raised?-r*.6:r*.6}px) rotate(${raised?0:180}deg)`});

    parts.markerGroup.style.setProperty('--goal-marker-radius',r+'px');parts.markerGroup.style.setProperty('--goal-marker-half-line',halfLine+'px');
    if(unit.id==='standard'||unit.current){parts.glyph.textContent=parts.glyph2.textContent='';}
    else{
     const border=parseFloat(getComputedStyle(parts.marker).getPropertyValue('--goal-node-border-width'))||2;
     // Preserve the painted diameter of the former centered SVG stroke.
     const centerX=unit.merged?Math.sqrt(r*r-(r*.45)**2)+2:0,outer=r+border/2,halfWidth=outer+centerX;
     parts.marker.style.setProperty('--goal-marker-half-width',halfWidth+'px');parts.marker.style.setProperty('--goal-marker-outer-radius',outer+'px');
     parts.marker.style.setProperty('--goal-node-shape',goalClip(outer,unit.merged,centerX,halfWidth,outer,r*.45+border/2));
     parts.marker.style.setProperty('--goal-node-inner-shape',goalClip(Math.max(0,r-border/2),unit.merged,centerX,halfWidth,outer,Math.max(0,r*.45-border/2)));
     const center=Math.sqrt(r*r-(r*.45)**2)+2;
     parts.glyph.textContent=parts.glyph2.textContent='';delete parts.glyph.dataset.goalId;delete parts.glyph2.dataset.goalId;
     for(const [index,member] of members.entries()){
      const text=member.id==='trip'?parts.glyph:parts.glyph2;
      if(unit.merged&&!source?.merged){const prior=oldUnits.find(u=>u.members.includes(member.id));if(prior)text.style.transform=`translateX(${prior.x-unit.x}px)`;}
      else if(split&&!changed)text.style.transform=`translateX(${source.members.indexOf(unit.id)===0?-center:center}px)`;
      text.dataset.goalId=member.id;text.textContent=member.id==='trip'?'T':label(member)?.[0]||'G';barTextY(text,r*.4);
      this.tween(text,unit.id+'-glyph-'+member.id,{transform:getComputedStyle(text).transform==='none'?'translateX(0px)':getComputedStyle(text).transform},{transform:`translateX(${unit.merged?(index===0?-center:center):0}px)`});
     }

    }
    barTextY(parts.time,timeOffset);barTextY(parts.percent,percentOffset);
    parts.group.dataset.target=String(unit===labelTarget);parts.infoHit.style.display=unit.detailed?'':'none';if(unit.detailed){const percentBox=barTextBounds(parts.percent),timeBox=barTextBounds(parts.time),top=active&&parts.time.textContent?Math.min(timeBox.y,percentBox.y):percentBox.y,bottom=percentBox.y+percentBox.height,border=parseFloat(getComputedStyle(parts.infoHit).getPropertyValue('--goal-info-border-width'))||1.5,geometry={x:-(unit.half||0)-border/2,y:top-4-border/2,width:(unit.half||0)*2+border,height:bottom-top+8+border};for(const element of [parts.infoHit,parts.targetFrame])barRect(element,geometry);}this.tween(parts.targetFrame,unit.id+'-target-border',{opacity:parts.targetFrame.style.opacity||'0'},{opacity:unit===labelTarget||!unit.current&&near(unit.percent,100)&&unit.detailed?'1':'0'});
    const crossing=changed&&oldUnits.some(other=>other.detailed&&other.id!==source.id&&units.some(next=>next.id===other.id&&(source.labelX-other.labelX)*(unit.labelX-next.labelX)<0));
    if(crossing&&parts.ghost){this.layer.append(parts.ghost);parts.ghost.style.transform=`translate(${source.labelX}px, ${y}px)`;}
    if(split&&changed)parts.stack.style.opacity='0';
    if(unit.detailed&&!(split&&changed))parts.stack.style.opacity='1';
    this.move(parts.markerGroup,unit.id,unit.x,y);
    const bounds=[labelLeft+(unit.half||0),labelRight-(unit.half||0)];
    if(unit===at100&&standard){const line=this.node('standard');const matrix=getComputedStyle(line.markerGroup).transform;if(matrix!=='none'&&parts.fresh)parts.stack.style.transform=`translate(${new DOMMatrix(matrix).m41}px, ${y}px)`;}
    this.move(parts.stack,unit.id+'-values',unit.labelX,y,{bounds});
    this.tween(parts.stack,unit.id+'-fade',{opacity:getComputedStyle(parts.stack).opacity},{opacity:unit.detailed?'1':'0'},{force:split&&changed||crossing,frames:crossing?[{opacity:'0'},{opacity:'0',offset:.7},{opacity:unit.detailed?'1':'0'}]:undefined});this.tween(parts.markerGroup,unit.id+'-marker-fade',{opacity:getComputedStyle(parts.markerGroup).opacity},{opacity:'1'});
    if(active&&unit.detailed&&!near(unit.percent,100)){const connector=barElement('goal-bar-connector','div',{'data-node-id':unit.id}),dx=unit.labelX-unit.x,dy=timeOffset-font-halfLine;connector.style.left=unit.x+'px';connector.style.top=y+halfLine+'px';connector.style.width=Math.hypot(dx,dy)+'px';connector.style.transform=`rotate(${Math.atan2(dy,dx)}rad)`;this.connectors.append(connector);}
    parts.fresh=false;unit.radiusValue=r;
   }
   this.avatar?.place({left,right,x:currentX,y,halfLine,thickness,obstacles:units.filter(u=>u.id!=='standard'&&!u.current).map(u=>({x:u.x,width:u.radius*2,height:r+1}))});
   this.units=units.map(u=>({...u,members:[...u.members]}));this.previous=new Map(raw.map(n=>[n.id,{...n}]));this.initial=false;
   this.surface.setAttribute('aria-label','Goal bar · Edit goals · '+(data.time_mode||''));PercentSummaryLayout.instances.get(this.row)?.balance();
  }
 }
 function fitHeaders(root=document){
  const canvas=fitHeaders.canvas||=(document.createElement('canvas')),ctx=canvas.getContext('2d');
  const measure=(e,base)=>{const style=getComputedStyle(e);ctx.font=`${style.fontWeight} ${base}px ${style.fontFamily}`;return ctx.measureText(e.textContent).width;};
  const toggle=root.querySelector('#scopeToggle');if(toggle){toggle.style.fontSize='';const base=parseFloat(getComputedStyle(toggle).fontSize),width=Math.max(1,toggle.clientWidth-104);toggle.style.fontSize=Math.min(base,base*width/Math.max(1,measure(toggle,base)))+'px';}
  const labels=[...root.querySelectorAll('.trip-summary .summary-label')];let size=Infinity;
  for(const e of labels){e.style.fontSize='';const base=parseFloat(getComputedStyle(e).fontSize);size=Math.min(size,base,base*Math.max(1,e.parentElement.clientWidth-8)/Math.max(1,measure(e,base)));}
  if(Number.isFinite(size))for(const e of labels)e.style.fontSize=size+'px';
 }
 window.addEventListener('resize',()=>requestAnimationFrame(()=>fitHeaders()));
 const goalDetailObservers=new WeakMap();
 function fitGoalDetails(host){
  if(!host.isConnected)return;
  const style=getComputedStyle(host),available=host.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
  for(const line of host.querySelectorAll('.goal-details > div:not([hidden])')){
   line.style.fontSize='';const size=parseFloat(getComputedStyle(line).fontSize),range=document.createRange();range.selectNodeContents(line);
   const width=range.getBoundingClientRect().width;if(width>available&&available>0)line.style.fontSize=`${Math.floor(size*available/width*10)/10}px`;
  }
 }
 function displayApp(root){return root.matches?.('.app')?root:root.querySelector('.app')||root.querySelector('.percent-summary')?.closest('.app');}
 globalThis.WMOFTimerSummaryView={fitHeaders,goalOrder(state){return (state?.goal_bar?.nodes||[]).filter(n=>!n.current).toSorted((a,b)=>a.percent-b.percent||(a.id==='standard'?-1:b.id==='standard'?1:0)||(({trip:0,total:1}[a.id]??0)-({trip:0,total:1}[b.id]??0))).map(n=>n.id);},refreshLayout(root=document){const app=displayApp(root);TimerSpaceLayout.views.get(app)?.fit();const row=root.querySelector('.percent-summary');PercentSummaryLayout.instances.get(row)?.fit();GoalBar.instances.get(row)?.draw();},renderGoalDetails(host,details){
  if(!host)return;
  let box=host.querySelector(':scope > .goal-details');
  if(!box){box=document.createElement('div');box.className='goal-details';host.append(box);}
  box.hidden=!details;if(!details)return;
  const format=value=>Number.isFinite(value)?`${Math.ceil(value-1e-9)}%`:'---';
  const option=host.matches('.auto-goal-option'),pad=host.id==='numberPadContext';
  if(pad)for(const node of [...host.childNodes])if(node.nodeType===Node.TEXT_NODE)node.remove();
  const heading=option&&host.querySelector(':scope > span');if(heading)heading.hidden=true;
  box.replaceChildren(...[['actual','67ef1f5b-6dc4-49ad-a50e-f98a170a3e12',details.actual_percent],['inferred','f5fe1d41-f859-4869-ac1e-e361598373fc',details.inferred_percent]].map(([key,id,value])=>{const line=document.createElement('div');line.dataset.goalDetail=key;line.textContent=(option||pad)&&key==='actual'?WMOFLanguagePack.text('a63d5a6f-a680-487d-8fdd-6822b629d3eb',{scope:details.scope_label,value:format(value)}):WMOFLanguagePack.text(id,{value:format(value)});line.hidden=key==='inferred'&&(option||pad)&&(details.scope==='trip'||!details.trip_active);return line;}));
  const bounding=details?.bounding,raised=bounding?.adjusted===true,lower=bounding&&bounding.effectiveTripGoal<1;
  const inferred=box.querySelector('[data-goal-detail=inferred]'),actual=box.querySelector('[data-goal-detail=actual]');
  if(raised&&details.trip_active&&inferred)inferred.hidden=false;
  if(raised||lower){const indicator=document.createElement('span');indicator.className='goal-bounding-indicator';indicator.textContent=raised?' ▲':' ▼';indicator.setAttribute('role','img');indicator.setAttribute('aria-label',WMOFLanguagePack.text('4a5ce630-cda8-503b-a7f4-52dd93926d01'));if(lower)indicator.setAttribute('aria-label',WMOFLanguagePack.text('1852c87c-85c2-569e-a016-6f0dc9c96781'));(inferred&&!inferred.hidden?inferred:actual)?.append(indicator);}
  if(raised&&Number.isFinite(details.raw_inferred_percent)){const raw=document.createElement('small');raw.className='goal-bounding-raw';raw.textContent=WMOFLanguagePack.text('285022ea-8eb2-50c7-a87b-a1c9caf1489a',{value:format(details.raw_inferred_percent)});box.append(raw);}
  if(option||pad){if(!goalDetailObservers.has(host)){const observer=new ResizeObserver(()=>requestAnimationFrame(()=>fitGoalDetails(host)));observer.observe(host);goalDetailObservers.set(host,observer);}requestAnimationFrame(()=>fitGoalDetails(host));}
 },setMode(root,mode){
  const app=displayApp(root),row=root.querySelector('.percent-summary');if(!app||!row)return;
  const normalized=['bar','grid'].includes(mode)?mode:'classic';if(row.dataset.percentageDisplay!==normalized)GoalBar.instances.get(row)?.reset();
  app.dataset.percentageDisplay=normalized;row.dataset.percentageDisplay=normalized;const bar=GoalBar.instances.get(row);if(bar?.state)bar.avatar?.update(bar.state,normalized==='bar');
  row.classList.toggle('is-goal-bar',normalized==='bar');PercentSummaryLayout.instances.get(row)?.fit();
 },render(root,state){
  const row=root.querySelector('.percent-summary'),app=displayApp(root);
  if(app){const interval=state?.interval_state?.intervalType||state?.active_interval_type;app.dataset.timeReadoutPaused=String(state?.trip_active&&!state?.break_only&&['down','break','lunch','short-break'].includes(interval)&&state?.rendered_time_type!=='calculated_end_time');}
  if(state && Object.hasOwn(state,'effective_goal_type')){
   const sync=row?.querySelector('.goal-sync-button');
   if(sync)sync.hidden=(state.goal_type??state.effective_goal_type)!=='trip';
  }
  const syncButton=row?.querySelector('.goal-sync-button');
  if(syncButton){
   let badge=syncButton.querySelector(':scope > .sync-override-badge');
   if(!badge){badge=syncButton.ownerDocument.createElement('span');badge.className='sync-override-badge';badge.setAttribute('aria-hidden','true');syncButton.append(badge);}
   const usingOverride=state?.sync_override_in_use===true;
   badge.hidden=!usingOverride;
   syncButton.classList.toggle('sync-override-in-use',usingOverride);
  }
  if(row){
   const mode=displayApp(root)?.dataset.percentageDisplay||'classic';
   row.dataset.percentageDisplay=mode;row.classList.toggle('is-goal-bar',mode==='bar');
   if(mode==='bar')GoalBar.attach(row).update(state);else GoalBar.instances.get(row)?.update(state);
  }
  PercentSummaryLayout.attach(row);
  for(const [id,text] of [['standardTimeValue',state?.standard_time_component?.text],['renderedTimeValue',state?.time_component?.text],['currentPercentValue',state?.current_percent_component?.text],['goalPercentValue',state?.goal_component?.text]]){const e=root.querySelector('#'+id);if(e)e.textContent=text||'-';}
  const goalValue=root.querySelector('#goalPercentValue'),bounding=state?.goal_bounding_state;
  if(goalValue&&state?.goal_type!=='total'&&(bounding?.adjusted||bounding?.effectiveTripGoal<1)){const marker=goalValue.ownerDocument.createElement('span');marker.className='goal-bounding-indicator';marker.textContent=bounding.adjusted?' ▲':' ▼';marker.setAttribute('aria-hidden','true');goalValue.append(marker);}
  for(const [id,key] of [['standardTimeLabel','standard_time_header_text'],['renderedTimeLabel','time_header_text']]){const e=root.querySelector('#'+id);if(e&&state?.[key])e.textContent=state[key];}
 }};
})();
