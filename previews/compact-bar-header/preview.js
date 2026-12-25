(function(){
'use strict';
var q=new URLSearchParams(location.search),selectedTheme=q.get('theme')||'default',sheet=q.get('sheet')||'all',scenarios=[],models=new Map(),editing=null;
var spark='<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5v9m0 20v9M7.5 14.5l7.8 4.5m17.4 10l7.8 4.5M7.5 33.5l7.8-4.5m17.4-10l7.8-4.5" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>';
var lockSvg='<svg viewBox="0 0 16 18" fill="none" aria-hidden="true"><path d="M4 7V5a4 4 0 0 1 8 0v2M2 7h12v9H2z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="8" cy="11" r="1" fill="currentColor"/></svg>';
var cloud='<svg class="cloud" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 18a4 4 0 0 1-.5-8 6.5 6.5 0 0 1 12-1 4.5 4.5 0 0 1 .5 9Z" stroke="currentColor" stroke-width="1.8"/><path d="m9 13 2 2 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
function add(id,title,note,group,data){scenarios.push(Object.assign({id:id,title:title,note:note,group:group,state:'running',mode:'trip',scope:'Day',view:'remaining',lock:'',comparison:'normal',bank:'banked',standard:30*60000},data||{}));}
add('idle-trip','No trip · Trip mode','One row: No Trip.',1,{state:'idle'});
add('idle-bank','No trip · Aggregate banked','The amount is absolute; the caption carries its meaning.',1,{state:'idle',mode:'aggregate'});
add('idle-over','No trip · Aggregate over standard','One row: Day Over By, with an absolute value.',1,{state:'idle',mode:'aggregate',bank:'over'});
add('idle-auto-trip','No trip · Auto locked to Trip','A Trip lock explicitly produces No Trip.',1,{state:'idle',mode:'auto',lock:'trip'});
add('idle-auto-unlocked','No trip · Auto without a lock','Uses the selected aggregate’s banked/over value.',1,{state:'idle',mode:'auto'});
add('idle-auto-standard','No trip · Auto locked to Standard','Uses aggregate over/under, per the no-trip Auto rule.',1,{state:'idle',mode:'auto',lock:'standard'});
add('idle-empty','No trip · Empty aggregate range','A dash is shown when no trips contribute.',1,{state:'idle',mode:'aggregate',bank:'empty'});
add('scheduled-trip','Scheduled · Trip mode','Scheduled for 14:30. The trip’s actual time is zero.',1,{state:'scheduled',view:'actual'});
add('scheduled-aggregate','Scheduled · Aggregate mode','The scheduled trip has zero actual; prior trips remain counted.',1,{state:'scheduled',mode:'aggregate',view:'actual'});
add('scheduled-auto','Scheduled · Auto mode','Zero trip actual; prior aggregate work remains included.',1,{state:'scheduled',mode:'auto',view:'actual'});
add('running-actual','Running · Actual Time','The right-hand Standard countdown stays Remaining.',1,{view:'actual'});
add('running-trip','Running · Trip Remaining','Primary time changes with the selected display setting.',1,{});
add('running-aggregate','Running · Aggregate End','The right value is the aggregate’s 100% standard balance.',1,{mode:'aggregate',view:'end'});
add('running-auto','Running · Auto Remaining','Trip and aggregate are ordered by remaining duration.',1,{mode:'auto'});
add('trip-break','Trip · Break','Two rows: normal trip readouts, then the break timer.',2,{state:'break'});
add('aggregate-lunch','Aggregate · Lunch','The aggregate stays on the first row.',2,{state:'lunch',mode:'aggregate'});
add('auto-short','Auto · Short Break','Three primary cells; one interval row underneath.',2,{state:'short',mode:'auto'});
add('trip-to','Trip · To Break','The full travel-buffer wings and one countdown.',2,{state:'to-break'});
add('auto-from','Auto · From Lunch','No additional time labels appear inside the wings.',2,{state:'from-lunch',mode:'auto'});
add('down-trip','Down Time · Trip mode','Pending Down included: the work countdown is held.',2,{state:'down-pending'});
add('down-aggregate','Down Time · Aggregate mode','Pending Down ignored: time counts toward work.',2,{state:'down-ignored',mode:'aggregate'});
add('down-auto','Down Time · Auto mode','The interval timer stays on the second row.',2,{state:'down-approved',mode:'auto'});
add('only-break','Break-only · Break','One row: the break countdown, without trip readouts.',2,{state:'only-break'});
add('only-to','Break-only · To Lunch','The one timer row includes both wings.',2,{state:'only-to-lunch'});
add('only-from','Break-only · From Short Break','Still one row, including the travel countdown.',2,{state:'only-from-short'});
add('only-overdue','Break-only · Overdue','Retained wings keep the reminder visible.',2,{state:'only-overdue'});
add('auto-actual','Auto · Actual Time','Ordered by Remaining, even when Actual values differ.',3,{mode:'auto',view:'actual'});
add('auto-end','Auto · End Time','Both goal readouts use the same End setting.',3,{mode:'auto',view:'end'});
add('auto-aggregate-sooner','Auto · Aggregate is sooner','The aggregate moves to the first primary position.',3,{mode:'auto',comparison:'aggregate-sooner'});
add('auto-lock-trip','Auto · Trip locked, aggregate sooner','The lock identifies Trip even when it is second.',3,{mode:'auto',comparison:'aggregate-sooner',lock:'trip'});
add('auto-lock-day','Auto · Aggregate locked, Trip sooner','Ordering and target selection stay independent.',3,{mode:'auto',lock:'aggregate'});
add('auto-lock-standard','Auto · Trip Standard locked','The fixed right-hand Standard countdown is marked.',3,{mode:'auto',lock:'standard'});
add('auto-tie','Auto · Equal goal times','Both goal names and their equal values remain visible.',3,{mode:'auto',comparison:'tie'});
add('auto-missing','Auto · Aggregate unavailable','The unavailable aggregate keeps its place as a dash.',3,{mode:'auto',comparison:'missing'});
add('auto-failed','Auto · Goals and standard exceeded','Signed Remaining values; End falls back to wall time.',3,{mode:'auto',comparison:'failed',view:'end'});
var stateNames=[['idle','No trip'],['scheduled','Scheduled, not started'],['running','Running trip'],['break','Break during trip'],['lunch','Lunch during trip'],['short','Short Break during trip'],['to-break','To Break'],['from-break','From Break'],['to-lunch','To Lunch'],['from-lunch','From Lunch'],['to-short','To Short Break'],['from-short','From Short Break'],['down-pending','Down · Pending included'],['down-ignored','Down · Pending ignored'],['down-approved','Down · Approved'],['down-unapproved','Down · Unapproved'],['picker','Break picker · countdown preview'],['only-break','Break-only · Break'],['only-lunch','Break-only · Lunch'],['only-short','Break-only · Short Break'],['only-to-break','Break-only · To Break'],['only-to-lunch','Break-only · To Lunch'],['only-from-break','Break-only · From Break'],['only-from-short','Break-only · From Short Break'],['only-to-short','Break-only · To Short Break'],['only-overdue','Break-only · Overdue']];
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function duration(ms){if(!Number.isFinite(ms))return '—';var negative=ms<0,n=Math.floor(Math.abs(ms)/1000),h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=String(n%60).padStart(2,'0');return(negative?'−':'')+(h?h+':'+String(m).padStart(2,'0'):String(m))+':'+s;}
function clock(ms){var n=Math.floor(ms/1000),h=Math.floor(n/3600)%24,m=Math.floor(n%3600/60),s=n%60;return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');}
function interval(model){var state=model.state,only=state.indexOf('only-')===0,kind=state.indexOf('lunch')>=0?'Lunch':state.indexOf('short')>=0?'Short Break':'Break',travel=state.indexOf('to-')>=0?'to':state.indexOf('from-')>=0?'from':state==='picker'?'to':'',down=state.indexOf('down-')===0;
 if(state==='only-overdue')return{label:'Break',clock:'−0:25',wing:true,progress:0,only:true,pause:0};
 if(down)return{label:'Down Time',clock:'7:12',wing:false,only:false,down:true,pause:0};
 if(only||['break','lunch','short','to-break','from-break','to-lunch','from-lunch','to-short','from-short','picker'].indexOf(state)>=0)return{label:(travel==='to'?'To ':travel==='from'?'From ':'')+kind,clock:travel?'1:42':kind==='Lunch'?'19:42':kind==='Short Break'?'3:24':'7:24',wing:!!travel,progress:.68,only:only,pause:travel?102000:kind==='Lunch'?1182000:kind==='Short Break'?204000:444000};
 return null;
}
function stats(model){var scheduled=model.state==='scheduled',productive=scheduled?0:22*60000,priorActual=model.comparison==='aggregate-sooner'?100*60000:90*60000,tstd=model.standard,astd=120*60000+tstd;
 if(model.state==='down-ignored'||model.state==='down-unapproved')productive+=432000;
 var trip={id:'trip',name:'Trip',actual:productive,remaining:tstd/1.1-productive,standard:tstd-productive};
 var aggregate={id:'aggregate',name:model.scope,actual:priorActual+productive,remaining:astd/1.2-priorActual-productive,standard:astd-priorActual-productive};
 if(model.comparison==='tie')aggregate.remaining=trip.remaining;
 if(model.comparison==='missing')aggregate.remaining=NaN;
 if(model.comparison==='failed'){trip.actual=30*60000+5000;aggregate.actual=150*60000+5000;trip.remaining=tstd/1.1-trip.actual;aggregate.remaining=astd/1.2-aggregate.actual;trip.standard=tstd-trip.actual;aggregate.standard=astd-aggregate.actual;}
 return{trip:trip,aggregate:aggregate,scheduled:scheduled};
}
function value(goal,model,intervalData){if(!Number.isFinite(goal.remaining))return '—';if(model.view==='actual')return duration(goal.actual);if(model.view==='end'){var now=14*3600000,origin=model.state==='scheduled'?now+30*60000:now,remaining=goal.remaining;if(goal.standard<=0&&remaining<=0)return clock(now);return clock(origin+remaining+((intervalData&&!intervalData.down)?intervalData.pause:0));}return duration(goal.remaining);}
function timerHtml(data,id){var svg='';if(data.wing){var path='M126 2H234Q240 2 240 8V18H352Q358 18 358 24V42Q358 48 352 48H240V58Q240 64 234 64H126Q120 64 120 58V48H8Q2 48 2 42V24Q2 18 8 18H120V8Q120 2 126 2Z',clip='wing-'+id,p=data.progress;svg='<svg class="timer-svg" viewBox="0 0 360 66" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="'+clip+'"><path d="'+path+'"/></clipPath></defs><g clip-path="url(#'+clip+')"><path d="'+path+'" fill="var(--timer-fill)"/><path d="M2 19H120V48H2ZM240 19H358V48H240Z" fill="var(--wing-track)"/><path d="M2 19H'+(2+118*p)+'V48H2ZM'+(358-118*p)+' 19H358V48H'+(358-118*p)+'Z" fill="var(--wing)"/></g><path d="'+path+'" fill="none" stroke="var(--timer-border)" stroke-width="2.2"/></svg>';}
 return '<div class="timer '+(data.wing?'winged':'plain')+(data.down?' down':'')+'">'+svg+'<span class="timer-label">'+esc(data.label)+'</span><strong>'+data.clock+'</strong></div>';
}
function cell(goal,model,intData,target,standard){var isLocked=model.mode==='auto'&&model.lock===(standard?'standard':goal.id),metric=standard?'Remaining':model.view==='actual'?'Actual Time':model.view==='end'?'End':'Remaining',label=standard?'Standard':goal.name,display=standard?duration(goal.standard):value(goal,model,intData);
 return '<button type="button" class="time-cell '+(target?'is-target ':'')+(standard?'standard-cell':'primary-cell')+'" data-action="'+(standard?'standard':'view')+'" data-model="'+model.id+'" aria-label="'+esc(standard?'Edit trip standard duration':label+' '+metric+'. Change time display')+'"><span class="cell-label">'+(isLocked?'<span class="tiny-lock">'+lockSvg+'</span>':target?'<i class="target-dot"></i>':'')+esc(label)+'</span><span class="metric">'+metric+'</span><strong class="value">'+display+'</strong></button>';
}
function phone(model){var data=stats(model),intData=interval(model),only=!!(intData&&intData.only),scope=model.mode==='trip'?'Trip':model.mode==='auto'?'Auto':model.scope,header='<div class="app-header"><div class="spark">'+spark+'</div><div class="scope-control">'+(model.mode==='auto'&&model.lock?'<span class="header-lock">'+lockSvg+'</span>':'')+esc(scope)+cloud+'</div></div>',body='',rows=1;
 if(only)body='<div class="primary-row"><div class="interval-row">'+timerHtml(intData,model.id)+'</div></div>';
 else if(model.state==='idle'){
  if(model.mode==='trip'||model.mode==='auto'&&model.lock==='trip')body='<div class="idle-message">No Trip</div>';
  else{var bank=model.bank==='empty'?'—':model.bank==='over'?'12:00':'30:00',label=model.bank==='over'?model.scope+' Over By':'Banked '+model.scope;body='<div class="idle-bank"><span class="bank-label">'+esc(label)+'</span><strong>'+bank+'</strong></div>';}
 }else{
  var cells=[],standard=data.trip;if(model.mode==='trip')cells.push(cell(data.trip,model,intData,false,false));
  else if(model.mode==='aggregate'){standard=data.aggregate;cells.push(cell(data.aggregate,model,intData,false,false));}
  else{var goals=[data.trip,data.aggregate].sort(function(a,b){return (Number.isFinite(a.remaining)?a.remaining:Infinity)-(Number.isFinite(b.remaining)?b.remaining:Infinity);});goals.forEach(function(goal){var target=model.lock?model.lock===goal.id:Number.isFinite(goal.remaining)&&goal.remaining===Math.min(data.trip.remaining,Number.isFinite(data.aggregate.remaining)?data.aggregate.remaining:Infinity);cells.push(cell(goal,model,intData,target,false));});}
  cells.push(cell(standard,model,intData,model.mode==='auto'&&model.lock==='standard',true));
  body='<div class="primary-row" style="--columns:'+cells.length+'">'+cells.join('')+'</div>';
  if(intData){rows=2;body+='<div class="interval-row">'+timerHtml(intData,model.id)+'</div>';}
 }
 return{html:'<div class="phone '+(only?'break-only':'')+'" data-theme="'+selectedTheme+'" data-lock="'+esc(model.lock)+'" data-row-count="'+rows+'">'+header+body+'</div>',rows:rows};
}
function card(model){var rendered=phone(model);return '<article class="case" data-id="'+model.id+'" data-group="'+model.group+'"><h2>'+esc(model.title)+'</h2><p class="case-note">'+esc(model.note)+'</p>'+rendered.html+'<p class="card-meta"><span>'+(model.state==='idle'?'Banked/Over or No Trip':model.view==='actual'?'Actual Time selected':model.view==='end'?'End Time selected':'Remaining selected')+'</span><strong class="rows-badge">'+rendered.rows+' '+(rendered.rows===1?'row':'rows')+'</strong></p></article>';}
function fit(root){(root||document).querySelectorAll('.primary-row').forEach(function(row){var cells=Array.from(row.querySelectorAll('.time-cell')),size=27;cells.forEach(function(c){var v=c.querySelector('.value');if(!v)return;v.style.fontSize='27px';var w=v.getBoundingClientRect().width,available=c.clientWidth-10;if(w>available&&available>0)size=Math.min(size,27*available/w);});row.style.setProperty('--value-size',Math.floor(size*10)/10+'px');cells.forEach(function(c){var v=c.querySelector('.value');if(v)v.style.fontSize='';});});}
function renderGallery(){var gallery=document.getElementById('gallery');gallery.innerHTML=scenarios.filter(function(m){return sheet==='all'||String(m.group)===sheet;}).map(card).join('');requestAnimationFrame(function(){fit(gallery);document.body.dataset.ready='true';});}
function readExplorer(){var current=models.get('explorer'),m={id:'explorer',title:'Interactive example',note:'',group:0,standard:current?current.standard:30*60000};['state','mode','scope','view','lock','comparison','bank'].forEach(function(k){m[k]=document.getElementById(k).value;});return m;}
function renderExplorer(){var m=readExplorer();models.set('explorer',m);var host=document.getElementById('live-preview');host.style.setProperty('--demo-width',document.getElementById('width').value+'px');var p=phone(m);host.innerHTML=p.html+'<p class="explorer-caption">'+p.rows+' '+(p.rows===1?'row':'rows')+' · '+document.getElementById('width').value+' px</p>';requestAnimationFrame(function(){fit(host);});}
function refreshModel(m){if(m.id==='explorer'){document.getElementById('view').value=m.view;renderExplorer();}else{var el=document.querySelector('.case[data-id="'+m.id+'"]');if(el){el.outerHTML=card(m);requestAnimationFrame(function(){fit(document);});}}}
function openStandard(m){editing=m;var n=Math.round(m.standard/1000);document.getElementById('standard-input').value=Math.floor(n/60)+':'+String(n%60).padStart(2,'0');document.getElementById('standard-error').textContent='';document.getElementById('standard-editor').showModal();document.getElementById('standard-input').select();}
scenarios.forEach(function(m){models.set(m.id,m);});
document.getElementById('state').innerHTML=stateNames.map(function(s){return '<option value="'+s[0]+'">'+s[1]+'</option>';}).join('');document.getElementById('state').value='running';document.getElementById('mode').value='auto';
document.getElementById('theme').value=selectedTheme;document.body.dataset.theme=selectedTheme;
document.getElementById('theme').addEventListener('change',function(){selectedTheme=this.value;document.body.dataset.theme=selectedTheme;renderGallery();renderExplorer();});
['state','mode','scope','view','lock','comparison','bank','width'].forEach(function(k){document.getElementById(k).addEventListener('change',renderExplorer);});
document.querySelectorAll('[data-sheet]').forEach(function(button){button.addEventListener('click',function(){sheet=this.dataset.sheet;document.querySelectorAll('[data-sheet]').forEach(function(b){b.classList.toggle('active',b.dataset.sheet===sheet);});renderGallery();});});
document.addEventListener('click',function(event){var button=event.target.closest('[data-action]');if(!button)return;var m=models.get(button.dataset.model);if(!m)return;if(button.dataset.action==='standard'){openStandard(m);return;}var views=['actual','remaining','end'];m.view=views[(views.indexOf(m.view)+1)%views.length];refreshModel(m);});
document.getElementById('apply-standard').addEventListener('click',function(event){event.preventDefault();var text=document.getElementById('standard-input').value.trim(),match=text.match(/^(\d{1,3})(?::([0-5]\d))?$/);if(!match||Number(match[1])*60+Number(match[2]||0)<=0){document.getElementById('standard-error').textContent='Enter a duration such as 30:00.';return;}if(editing){editing.standard=(Number(match[1])*60+Number(match[2]||0))*1000;refreshModel(editing);}document.getElementById('standard-editor').close();editing=null;});
document.getElementById('standard-editor').addEventListener('close',function(){editing=null;});
if(q.get('render')==='1'){document.body.classList.add('render');document.querySelector('.page-head').dataset.subtitle=(selectedTheme==='default'?'Default':selectedTheme==='christmas'?'Christmas':'Halloween')+' · '+(sheet==='1'?'Idle / Scheduled / Running':sheet==='2'?'Breaks / Down / Break-only':'Auto variations');document.querySelector('.intro').textContent='Compact bar · Upper section only · One or two readout rows';}
document.body.dataset.sheet=sheet;renderGallery();renderExplorer();setTimeout(function(){document.body.dataset.previewHeight=String(Math.ceil(document.querySelector('main').getBoundingClientRect().height));},500);window.addEventListener('resize',function(){fit(document);});window.compactHeaderPreview={scenarios:scenarios,models:models,renderGallery:renderGallery,renderExplorer:renderExplorer};
})();