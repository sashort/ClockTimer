/* Compact Bar is a view of ClockTimer's existing goal snapshots. */
(() => {
    'use strict';
    const views = new WeakMap();
    const ids = {
        standard:'e6200001-0000-4000-8000-000000000006',
        trip:'e6200001-0000-4000-8000-000000000007',
        remaining:'e6200001-0000-4000-8000-000000000005',
        elapsed:'e6200001-0000-4000-8000-00000000000c',
        end:'e6200001-0000-4000-8000-00000000000d',
        edit:'e6200001-0000-4000-8000-00000000000b',
        noTrip:'f1300001-0000-4000-8000-000000000001',
        down:'ba94b593-7fb0-4360-8150-891bd4e56e6f'
    };
    const text=(id,values)=>globalThis.WMOFLanguagePack.text(id,values);
    const put=(element,value)=>{value=String(value??'');if(element.textContent!==value)element.textContent=value;};
    const duration=value=>globalThis.WMOFGoalGrid.duration(value);
    const lockSvg='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>';
    function cell(view,standard=false) {
        const button=document.createElement('button');
        button.type='button';button.className='compact-top-cell';button.dataset.standard=String(standard);
        button.innerHTML='<span class="compact-top-name"><span class="compact-top-lock" hidden>'+lockSvg+'</span><span class="compact-top-label"></span></span><span class="compact-top-metric"></span><output class="compact-top-value"></output>';
        const result={button,label:button.querySelector('.compact-top-label'),metric:button.querySelector('.compact-top-metric'),value:button.querySelector('output'),lock:button.querySelector('.compact-top-lock')};
        if(standard)button.addEventListener('click',()=>globalThis.WMOFActions.openGoalEditor({scope:'standard'}));
        else {
            // Preserve the existing pointer/long-press End Time action.
            for(const type of ['pointerdown','pointerup','pointercancel','pointerleave'])button.addEventListener(type,event=>{
                if(event.button!==0&&type!=='pointercancel'&&type!=='pointerleave')return;
                if(type==='pointerdown'||type==='pointerup')event.preventDefault();
                document.getElementById('toggleRenderedTimeButton').dispatchEvent(new PointerEvent(type,{pointerId:event.pointerId,pointerType:event.pointerType,button:event.button,buttons:event.buttons,isPrimary:event.isPrimary,bubbles:false,cancelable:true}));
            });
            button.addEventListener('contextmenu',event=>event.preventDefault());
            button.addEventListener('click',event=>{if(event.detail===0)globalThis.WMOFActions.toggleRenderedTime();});
        }
        view.readouts.append(button);return result;
    }
    function init(app) {
        const root=document.createElement('section');root.className='compact-top-header';root.hidden=true;
        const readouts=document.createElement('div');readouts.className='compact-top-readouts';
        const idle=document.createElement('div');idle.className='compact-top-idle';
        idle.innerHTML='<span class="compact-top-idle-percent"></span><span class="compact-top-idle-time"></span>';
        const interval=document.createElement('div');interval.className='compact-top-interval';
        const backdrop=document.createElementNS('http://www.w3.org/2000/svg','svg');
        backdrop.classList.add('compact-top-backdrop');backdrop.setAttribute('aria-hidden','true');backdrop.setAttribute('focusable','false');
        const backdropPath=document.createElementNS('http://www.w3.org/2000/svg','path');backdrop.append(backdropPath);
        root.append(backdrop,readouts,idle,interval);app.querySelector('.trip-summary').append(root);
        const view={app,root,readouts,idle,interval,backdrop,backdropPath,borrowed:new Map(),frame:0,fitFrame:0,backdropFrame:0};
        view.cells=[cell(view),cell(view)];view.standard=cell(view,true);
        view.cells[0].button.dataset.goal='trip';view.cells[1].button.dataset.goal='total';view.standard.button.style.order='2';view.motion=new Map();
        for(const [index,cell] of [...view.cells,view.standard].entries()){cell.value.id='compactHeaderTime'+index;cell.button.setAttribute('aria-describedby',cell.value.id);}
        const endLock=document.createElement('button');endLock.className='compact-top-deadline';endLock.type='button';endLock.hidden=true;endLock.innerHTML=lockSvg;
        endLock.addEventListener('click',()=>document.getElementById('endTimeGoalLock').click());root.append(endLock);view.endLock=endLock;
        const schedule=()=>{if(!view.frame)view.frame=requestAnimationFrame(()=>{view.frame=0;update(view);});};
        view.schedule=schedule;
        view.modeObserver=new MutationObserver(schedule);view.modeObserver.observe(app,{attributes:true,attributeFilter:['data-action-display','data-percentage-display','data-break-picker-preview']});
        view.resize=new ResizeObserver(()=>fit(view));view.resize.observe(readouts);view.resize.observe(root);
        const original=document.getElementById('endTimeGoalLock');
        if(original){view.lockObserver=new MutationObserver(schedule);view.lockObserver.observe(original,{attributes:true,attributeFilter:['hidden','aria-label','aria-pressed']});}
        views.set(app,view);return view;
    }
    function borrow(view,node) {
        if(!node)return;
        if(!view.borrowed.has(node)){const anchor=document.createComment('Compact Bar timer home');node.before(anchor);view.borrowed.set(node,anchor);}
        if(node.parentElement!==view.interval)view.interval.append(node);
    }
    function restore(view) {
        for(const [node,anchor] of view.borrowed){if(anchor.isConnected)anchor.replaceWith(node);}
        view.borrowed.clear();view.root.hidden=true;
        delete view.app.dataset.compactHeader;delete view.app.dataset.compactHeaderRows;
    }
    function writeCell(cell,{id,label,metric,value,locked,selected,disabled=false}) {
        cell.button.hidden=false;cell.button.disabled=disabled;cell.button.dataset.goal=id;
        cell.button.dataset.locked=String(Boolean(locked));cell.button.dataset.selected=String(Boolean(selected));
        cell.lock.hidden=!locked;put(cell.label,label);put(cell.metric,metric);put(cell.value,value);
        const caption=[label,metric].join(' ');if(cell.button.getAttribute('aria-label')!==caption)cell.button.setAttribute('aria-label',caption);
    }
    function roundedBackdrop(points,radius=8) {
        const near=(point,other)=>{
            const length=Math.hypot(other[0]-point[0],other[1]-point[1]),fraction=length?Math.min(radius/length,.5):0;
            return [point[0]+(other[0]-point[0])*fraction,point[1]+(other[1]-point[1])*fraction];
        };
        const corners=points.map((point,index)=>({point,from:near(point,points[(index+points.length-1)%points.length]),to:near(point,points[(index+1)%points.length])}));
        return 'M '+corners[0].from.join(' ')+' '+corners.map(c=>'L '+c.from.join(' ')+' Q '+c.point.join(' ')+' '+c.to.join(' ')).join(' ')+' Z';
    }
    function fitBackdrop(view) {
        if(view.backdropFrame||view.root.hidden)return;
        const draw=timestamp=>{
            view.backdropFrame=0;if(view.root.hidden||view.app.dataset.compactHeader!=='true')return;
            const box=view.root.getBoundingClientRect(),width=box.width,height=box.height;
            if(!(width>0&&height>0))return;
            const shaped=view.app.dataset.compactHeaderRows==='2'&&!view.readouts.hidden;
            const spacing=parseFloat(getComputedStyle(view.root).paddingLeft)||8;
            const timer=[...view.interval.children].find(node=>!node.hidden);
            const labels=timer?[...timer.querySelectorAll(':scope > .break-action-label,:scope > span:not(.break-buffer-side),:scope > output')].filter(node=>node.getBoundingClientRect().width):[];
            const labelWidth=Math.max(0,...labels.map(node=>node.getBoundingClientRect().width));
            const frame=timer?.querySelector(':scope > .timer-attention-frame');
            const panelWidth=Number(frame?.dataset.panelWidth)||labelWidth+18;
            const stemWidth=Math.min(width-4*spacing,Math.max(112,panelWidth+2*spacing));
            const shoulder=shaped?Math.min(height,view.readouts.getBoundingClientRect().bottom-box.top+spacing):height;
            const target=[shaped?(width-stemWidth)/2:0,shaped?(width+stemWidth)/2:width,shoulder];
            const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
            if(!view.backdropShape||reduced)view.backdropShape=target;
            const elapsed=Math.max(1,Math.min(50,timestamp-(view.backdropAt??timestamp-16))),blend=1-Math.exp(-elapsed/65);
            view.backdropAt=timestamp;
            view.backdropShape=view.backdropShape.map((value,index)=>Math.abs(value-target[index])<.15?target[index]:value+(target[index]-value)*blend);
            const [rawLeft,rawRight,rawTop]=view.backdropShape,left=Math.max(0,Math.min(width/2,rawLeft)),right=Math.min(width,Math.max(width/2,rawRight)),top=Math.min(height,Math.max(0,rawTop));
            const points=[[0,0],[width,0],[width,top],[right,top],[right,height],[left,height],[left,top],[0,top]];
            const path=roundedBackdrop(points);
            view.backdrop.setAttribute('viewBox','0 0 '+width+' '+height);
            if(view.backdropPath.getAttribute('d')!==path)view.backdropPath.setAttribute('d',path);
            view.backdrop.dataset.shape=shaped?'t':'rectangle';
            view.backdrop.dataset.stemLeft=String(left);view.backdrop.dataset.stemRight=String(right);view.backdrop.dataset.shoulder=String(top);
            if(view.backdropShape.some((value,index)=>Math.abs(value-target[index])>.15))view.backdropFrame=requestAnimationFrame(draw);
        };
        view.backdropFrame=requestAnimationFrame(draw);
    }
    function refreshBackground(host) {
        const app=host?.closest?.('.app'),view=app&&views.get(app);
        if(view&&view.interval.contains(host))fitBackdrop(view);
    }
    function fit(view) {
        if(view.root.hidden||view.fitFrame)return;
        view.fitFrame=requestAnimationFrame(()=>{
            view.fitFrame=0;
            const buttons=[...view.readouts.children].filter(e=>!e.hidden),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
            for(const [selector,property,maximum,minimum] of [['.compact-top-value','--compact-top-value-size',28,14],['.compact-top-name','--compact-top-label-size',12,9]]){
                let size=maximum;
                for(const button of buttons){
                    const element=button.querySelector(selector),style=getComputedStyle(element);
                    ctx.font=style.fontWeight+' '+maximum+'px '+style.fontFamily;
                    const width=ctx.measureText(element.textContent).width+(selector==='.compact-top-name'&&!button.querySelector('.compact-top-lock').hidden?15:0);
                    size=Math.min(size,maximum*Math.max(1,button.clientWidth-12)/Math.max(1,width));
                    if(selector==='.compact-top-value'){
                        const buttonStyle=getComputedStyle(button);
                        const fixed=button.querySelector('.compact-top-name').getBoundingClientRect().height+button.querySelector('.compact-top-metric').getBoundingClientRect().height+
                            (parseFloat(buttonStyle.paddingTop)||0)+(parseFloat(buttonStyle.paddingBottom)||0)+2*(parseFloat(buttonStyle.rowGap)||0);
                        size=Math.min(size,Math.max(1,button.clientHeight-fixed)/1.05);
                    }
                }
                const value=Math.max(minimum,size)+'px';if(view.readouts.style.getPropertyValue(property)!==value)view.readouts.style.setProperty(property,value);
            }
            if(!view.idle.hidden&&view.idle.dataset.empty!=='true'){
                const style=getComputedStyle(view.idle),maximum=21;ctx.font=style.fontWeight+' '+maximum+'px '+style.fontFamily;
                const width=[...view.idle.children].reduce((sum,node)=>sum+ctx.measureText(node.textContent).width,0);
                view.idle.style.fontSize=Math.max(12,Math.min(maximum,maximum*Math.max(1,view.idle.clientWidth-38)/Math.max(1,width)))+'px';
            }
            const original=document.getElementById('endTimeGoalLock'),cloud=document.getElementById('scopeConnectionButton');
            if(original){
                view.endLock.hidden=original.hidden;view.root.dataset.deadline=String(!original.hidden);
                for(const name of ['aria-label','aria-pressed']){const value=original.getAttribute(name);if(value!==null)view.endLock.setAttribute(name,value);}
                const root=view.root.getBoundingClientRect(),box=cloud?.getBoundingClientRect();
                let center=root.right-16;
                if(box?.width)center=box.left+box.width/2;
                else if(cloud){
                    const parent=cloud.parentElement.getBoundingClientRect(),style=getComputedStyle(cloud);
                    if(parent.width)center=parent.right-(parseFloat(style.right)||0)-(parseFloat(style.width)||40)/2;
                }
                view.endLock.style.left=(Math.max(root.left+9,Math.min(root.right-9,center))-root.left)+'px';
            }
            fitBackdrop(view);
        });
    }
    function update(view) {
        const {app,state,options}=view,clock=app.querySelector('clock-timer');
        if(!clock||app.dataset.actionDisplay!=='compact'||app.dataset.percentageDisplay!=='bar'||document.body.classList.contains('settings-page')){restore(view);return;}
        const now=new Date(state?.clock?.timestamp||Date.now()),snapshot=clock.getGoalGridSnapshot(now),summary=clock.getSummarySnapshot(now);
        view.root.dataset.renderedAt=String(now.getTime());
        const ui=state.clock||clock.getUIState(now),controls=state.controls||{};
        const active=Boolean(ui.trip_active&&!ui.break_only),auto=ui.goal_type==='auto',aggregate=ui.goal_type==='total';
        const override=ui.auto_goal_override;
        const mode=snapshot.mode,metric=text(ids[mode==='elapsed'?'elapsed':mode==='calculated-end'?'end':'remaining']);
        const rows=new Map(snapshot.rows.map(row=>[row.id,row]));
        const totalLabel=options.totalLabel||text('e6200001-0000-4000-8000-000000000009');
        const structure=[active,ui.break_only,auto,aggregate,Boolean(controls.downVisiblePanel||controls.breakLabel),app.hasAttribute('data-break-picker-preview')].join('|');
        const before=view.structure;view.structure=structure;
        const previousOrder=view.order;
        const previous=new Map([...view.cells,view.standard].map(cell=>[cell.button,cell.button.getBoundingClientRect()]));
        const priorVisible=!view.readouts.hidden;
        app.dataset.compactHeader='true';view.root.hidden=false;
        const preview=app.querySelector('.pending-break-main-preview');
        const previewActive=Boolean(app.hasAttribute('data-break-picker-preview')&&preview&&!preview.hidden);
        const intervalActive=Boolean(controls.downVisiblePanel||controls.breakLabel);
        const timer=options.timer;
        borrow(view,timer);if(previewActive)borrow(view,preview);
        view.interval.hidden=!(intervalActive||previewActive);
        if(timer)timer.hidden=previewActive||!intervalActive;
        if(intervalActive&&!previewActive&&timer){
            delete timer.dataset.breakOverGoal;timer.querySelector('.break-over-duration')?.remove();
            for(const label of timer.querySelectorAll(':scope > span:not(.break-buffer-side),:scope > output'))label.style.removeProperty('font-size');
            const down=controls.downVisiblePanel,interval=ui.interval_state;
            const milliseconds=down?interval?.elapsedMilliseconds:interval?.countdownMilliseconds??interval?.remainingMilliseconds;
            const existing=down?document.getElementById('downElapsedValue').textContent:controls.breakClock;
            const value=Number.isFinite(milliseconds)&&milliseconds<0?duration(milliseconds):existing||duration(milliseconds);
            timer.dataset.kind=down?'down':String(state.tripStatus||'break').replaceAll('_','-');
            globalThis.WMOFCompactActions.renderCountdown(timer,{label:down?text(ids.down):globalThis.WMOFCompactActions.intervalCaption(state),clock:value,buffer:down?null:globalThis.WMOFCompactActions.visibleBuffer(state),kind:timer.dataset.kind});
        }
        const timerOnly=Boolean(ui.break_only||(!active&&previewActive));
        view.readouts.hidden=!active||timerOnly;view.idle.hidden=active||timerOnly;
        const rowCount=active&&(intervalActive||previewActive)?2:1;
        const changed=app.dataset.compactHeaderRows!==String(rowCount)||before!==structure;
        app.dataset.compactHeaderRows=String(rowCount);view.root.dataset.timerOnly=String(timerOnly);
        if(!active&&!timerOnly){
            if(!aggregate&&!auto){put(view.idle.firstElementChild,text(ids.noTrip));put(view.idle.lastElementChild,'');view.idle.dataset.empty='true';}
            else {
                const balance=summary.total?.remainingTimeMilliseconds;
                const contributes=summary.total?.available&&summary.total.hasContributingTrips!==false&&Number.isFinite(balance);
                view.idle.dataset.empty='false';
                const actual=rows.get('total')?.actual;
                put(view.idle.firstElementChild,totalLabel+' · '+(contributes&&Number.isFinite(actual)?actual.toFixed(2)+'%':'—'));
                put(view.idle.lastElementChild,text(balance<0?'d7400001-0000-4000-8000-000000000013':'d7400001-0000-4000-8000-000000000012',{goal:''}).trim()+' '+(contributes?duration(Math.abs(balance)):'—'));
            }
        }
        if(active&&!timerOnly){
            const selected=auto?(override||ui.effective_goal_type):aggregate?'total':'trip';
            const order=auto?['trip','total'].sort((a,b)=>(Number.isFinite(rows.get(a)?.remaining)?rows.get(a).remaining:Infinity)-(Number.isFinite(rows.get(b)?.remaining)?rows.get(b).remaining:Infinity)):[aggregate?'total':'trip'];
            view.order=order.join('|');
            for(let i=0;i<view.cells.length;i++){
                const cell=view.cells[i],id=i===0?'trip':'total';if(!order.includes(id)){cell.button.hidden=true;continue;}
                cell.button.style.order=String(order.indexOf(id));cell.button.dataset.first=String(order.indexOf(id)===0);
                const row=rows.get(id),available=id!=='total'||summary.total?.hasContributingTrips!==false;
                const scheduled=id==='trip'&&new Date(ui.trip_start_component?.value).getTime()>now.getTime();
                const value=!available?'—':mode==='elapsed'&&scheduled?duration(0):row?.display??duration(row?.remaining);
                writeCell(cell,{id,label:id==='trip'?text(ids.trip):totalLabel,metric,value,locked:auto&&override===id,selected:selected===id});
            }
            const standard=aggregate?-summary.total?.netTimeMilliseconds:rows.get('standard')?.remaining;
            writeCell(view.standard,{id:'standard',label:text(ids.standard),metric:text(ids.remaining),value:duration(standard),locked:auto&&override==='standard',selected:selected==='standard'});
            view.standard.button.title=text(ids.edit);
            view.readouts.dataset.auto=String(auto);
        }
        // Standard represents aggregate 100% in Aggregate mode, and Trip 100% otherwise.
        // Choose among the visible readouts, retaining the Auto lock's identity.
        const balances=new Map([...rows].map(([id,row])=>[id,row.remaining]));
        if(aggregate)balances.set('standard',-summary.total?.netTimeMilliseconds);
        const candidates=[...view.cells,view.standard].filter(cell=>!cell.button.hidden&&
            (!auto||!override||cell.button.dataset.goal===override))
            .map(cell=>balances.get(cell.button.dataset.goal)).filter(value=>Number.isFinite(value)&&value>=0);
        const next=Math.min(...candidates);
        for(const cell of [...view.cells,view.standard]){
            const id=cell.button.dataset.goal,value=balances.get(id);
            cell.button.dataset.next=String(active&&!cell.button.hidden&&Number.isFinite(value)&&value>=0&&
                (!auto||!override||id===override)&&Math.abs(value-next)<1);
        }
        if(before!==structure||previousOrder!==view.order)animateReadouts(view,previous,priorVisible);
        fit(view);
        if(changed){
            globalThis.WMOFTimerSummaryView?.refreshLayout(document);
            requestAnimationFrame(()=>{if(timer&&!timer.hidden)globalThis.WMOFCompactActions.refreshLayout(timer);if(previewActive)globalThis.WMOFCompactActions.refreshLayout(preview);});
        }
    }
    function animateReadouts(view,previous,priorVisible) {
        if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
        for(const {button} of [...view.cells,view.standard]){
            const old=previous.get(button),next=button.getBoundingClientRect();
            if(view.readouts.hidden||button.hidden)continue;
            let frames;
            if(!priorVisible||!old.width)frames=[{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'translateY(0)'}];
            else if(Math.abs(old.left-next.left)>.5)frames=[{transform:'translateX('+(old.left-next.left)+'px)'},{transform:'translateX(0)'}];
            if(!frames)continue;
            view.motion.get(button)?.cancel();
            const motion=button.animate(frames,{duration:280,easing:'cubic-bezier(.2,.7,.2,1)'});
            view.motion.set(button,motion);motion.finished.catch(()=>{}).finally(()=>{if(view.motion.get(button)===motion)view.motion.delete(button);});
        }
    }
    function render(app,state,options={}) {
        let view=views.get(app);
        if(document.body.classList.contains('settings-page'))return;
        view ||= init(app);view.state=state;view.options=options;view.schedule();
    }
    globalThis.WMOFCompactHeader=Object.freeze({render,refreshBackground});
})();
