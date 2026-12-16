(() => {
    'use strict';
    const text = (id, values) => globalThis.WMOFLanguagePack.text(id, values);
    const ids = {
        grid:'e6200001-0000-4000-8000-000000000001',
        goal:'e6200001-0000-4000-8000-000000000002',
        actual:'e6200001-0000-4000-8000-000000000003',
        target:'e6200001-0000-4000-8000-000000000004',
        remaining:'e6200001-0000-4000-8000-000000000005',
        standard:'e6200001-0000-4000-8000-000000000006',
        trip:'e6200001-0000-4000-8000-000000000007',
        sync:'e6200001-0000-4000-8000-000000000008',
        aggregate:'e6200001-0000-4000-8000-000000000009',
        edit:'e6200001-0000-4000-8000-00000000000a',
        standardEdit:'e6200001-0000-4000-8000-00000000000b',
        elapsed:'e6200001-0000-4000-8000-00000000000c',
        end:'e6200001-0000-4000-8000-00000000000d',
        banked:'e6200001-0000-4000-8000-00000000000e',
        over:'e6200001-0000-4000-8000-00000000000f'
    };
    const setText = (element, value) => { if(element.textContent !== value) element.textContent = value; };
    const percent = value => Number.isFinite(value) ? Math.ceil(value-1e-9)+'%' : '—';
    function duration(milliseconds) {
        if(!Number.isFinite(milliseconds)) return '—';
        const seconds=Math.floor(Math.abs(milliseconds)/1000), hours=Math.floor(seconds/3600);
        const value=(hours?hours+':':'')+String(Math.floor(seconds/60)%60).padStart(hours?2:1,'0')+':'+String(seconds%60).padStart(2,'0');
        return milliseconds<0?'−'+value:value;
    }
    class GoalGrid {
        constructor(app, options) {
            this.options=options;this.rows=new Map();this.animations=new Map();
            this.element=document.createElement('section');this.element.id='goalGrid';this.element.className='goal-grid';this.element.hidden=true;
            this.element.setAttribute('aria-label',text(ids.grid));
            this.element.innerHTML='<div class="goal-grid-group goal-grid-heading"><div class="goal-grid-columns" role="row"><span data-column="goal"></span><span data-column="actual"></span><span aria-hidden="true"></span><span class="goal-grid-target-heading"><span data-column="target"></span></span><span aria-hidden="true"></span><span data-column="remaining"></span></div><div class="goal-grid-header-row"></div></div><div class="goal-grid-group goal-grid-negative"><div class="goal-grid-enclosure" aria-hidden="true"></div></div><div class="goal-grid-divider" aria-hidden="true"></div><div class="goal-grid-group goal-grid-nonnegative"><div class="goal-grid-enclosure" aria-hidden="true"></div></div>';
            for(const name of ['goal','actual','target','remaining'])setText(this.element.querySelector('[data-column="'+name+'"]'),text(ids[name]));
            const heading=this.element.querySelector('[data-column="remaining"]');
            this.timeHeading=document.createElement('button');this.timeHeading.type='button';this.timeHeading.className='goal-grid-time-heading';
            heading.replaceChildren(this.timeHeading);this.timeHeading.addEventListener('click',()=>options.toggleTime());
            this.header=this.element.querySelector('.goal-grid-header-row');
            this.standardClip=document.createElement('div');this.standardClip.className='goal-grid-standard-clip';this.header.append(this.standardClip);
            this.negative=this.element.querySelector('.goal-grid-negative');this.nonnegative=this.element.querySelector('.goal-grid-nonnegative');this.divider=this.element.querySelector('.goal-grid-divider');
            this.sync=document.createElement('button');this.sync.type='button';this.sync.className='goal-grid-sync';this.sync.innerHTML='<span class="sync-goals-menu-icon goal-grid-sync-icon" aria-hidden="true"></span>';this.syncIcon=this.sync.firstElementChild;this.sync.setAttribute('aria-label',text(ids.sync));this.sync.addEventListener('click',()=>options.sync());
            for(const id of ['standard','trip','total'])this.createRow(id);
            app.querySelector('.clock-region').before(this.element);
        }
        createRow(id) {
            const row=document.createElement('div');row.className='goal-grid-row goal-grid-columns';row.dataset.goal=id;row.setAttribute('role','group');
            const label=document.createElement('span');label.className='goal-grid-label';
            if(id!=='total')label.textContent=text(ids[id]);
            const actual=document.createElement('span');actual.className='goal-grid-actual';
            const slash=document.createElement('span');slash.className='goal-grid-slash';slash.textContent='/';slash.setAttribute('aria-hidden','true');
            const target=document.createElement('button');target.type='button';target.className='goal-grid-target';target.setAttribute('aria-label',text(ids.edit,{goal:id==='total'?text(ids.aggregate):text(ids.trip)}));target.addEventListener('click',()=>this.options.edit(id));
            const remaining=document.createElement(id==='trip'?'button':'output');remaining.className='goal-grid-remaining';
            if(id==='trip'){remaining.type='button';remaining.disabled=true;remaining.setAttribute('aria-label',text(ids.trip)+' '+text(ids.end));remaining.addEventListener('click',()=>this.options.editEndTime?.());}
            row.append(label,actual,slash,target,remaining);
            if(id==='trip') target.after(this.sync);
            if(id==='standard') {
                actual.remove();slash.remove();target.className='goal-grid-standard-value';target.setAttribute('aria-label',text(ids.standardEdit));
            }
            this.rows.set(id,{row,label,actual,slash,target,remaining});
            (id==='standard'?this.standardClip:this.nonnegative).append(row);
        }
        render(snapshot, {aggregate,scopes,selected,sync,auto}={}) {
            const active=!this.element.hidden;
            this.element.dataset.tripActive=String(Boolean(snapshot.active));
            this.standardClip.inert=!snapshot.active;
            this.standardClip.setAttribute('aria-hidden',String(!snapshot.active));
            const before=new Map([...this.rows.values()].map(({row})=>[row,row.getBoundingClientRect()]));
            const regions=[this.negative,this.nonnegative,this.divider];const previous=new Map(regions.map(e=>[e,e.getBoundingClientRect()]));
            const total=this.rows.get('total');
            setText(total.label,scopes.find(scope=>scope.id===aggregate)?.label || text(ids.aggregate));
            setText(this.timeHeading,text(ids[snapshot.mode==='elapsed'?'elapsed':snapshot.mode==='calculated-end'?'end':'remaining']));
            this.sync.disabled=auto;this.sync.setAttribute('aria-pressed',String(sync));this.sync.dataset.sync=String(sync);
            for(const value of snapshot.rows) {
                const view=this.rows.get(value.id);if(!view)continue;
                view.row.dataset.selected=String(value.id===selected);view.row.dataset.locked=String(snapshot.locked&&value.id===selected);
                view.row.dataset.negative=String(Number.isFinite(value.remaining)&&value.remaining<0);
                setText(view.target,value.id==='standard'?duration(value.standard):percent(value.goal));
                setText(view.actual,percent(value.actual));
                setText(view.remaining,value.bank?duration(Math.abs(value.remaining)):value.display??duration(value.remaining));
                view.remaining.dataset.caption=value.bank?text(ids[value.remaining<0?'over':'banked']):'';
                if(value.id==='trip')view.remaining.disabled=!(snapshot.active&&snapshot.mode==='calculated-end'&&Number.isFinite(value.remaining));
                view.target.disabled=value.id==='standard'&&snapshot.breakOnly;
                view.target.dataset.bounded=String(Boolean(value.bounded));
                view.target.title=value.bounded?text(ids.edit,{goal:value.label})+' · '+percent(value.rawTarget)+' → '+percent(value.effectiveTarget):'';
            }
            const sorted=snapshot.rows.filter(row=>row.id!=='standard').sort((a,b)=>(Number.isFinite(a.remaining)?a.remaining:Infinity)-(Number.isFinite(b.remaining)?b.remaining:Infinity)||a.id.localeCompare(b.id));
            const order=sorted.map(value=>value.id+':'+(value.remaining<0?'negative':'nonnegative')).join('|');
            const initialized=this.order!==undefined,changed=this.order!==order;this.order=order;
            if(changed)for(const group of [this.negative,this.nonnegative]) {
                const children=sorted.filter(value=>(value.remaining<0?this.negative:this.nonnegative)===group).map(value=>this.rows.get(value.id).row);
                for(const row of children)group.append(row);
                group.dataset.empty=String(children.length===0);
            }
            this.divider.hidden=this.negative.dataset.empty==='true'||this.nonnegative.dataset.empty==='true';
            if(changed&&initialized&&active&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
                for(const {row} of this.rows.values()) {
                    const old=before.get(row),next=row.getBoundingClientRect();
                    if(old.height&&next.height&&Math.abs(old.top-next.top)>.5)this.animate(row,[{transform:'translateY('+(old.top-next.top)+'px)'},{transform:'translateY(0)'}]);
                }
                for(const region of regions){
                    const old=previous.get(region),next=region.getBoundingClientRect();
                    if(!next.height){
                        if(old.height){
                            const bounds=this.element.getBoundingClientRect(),ghost=document.createElement('div');
                            ghost.className=(region===this.divider?'goal-grid-divider':'goal-grid-enclosure')+' goal-grid-departure';
                            Object.assign(ghost.style,{position:'absolute',left:(old.left-bounds.left)+'px',top:(old.top-bounds.top)+'px',width:old.width+'px',height:old.height+'px'});
                            this.element.append(ghost);this.animate(ghost,[{opacity:1,transform:'scaleY(1)'},{opacity:0,transform:'scaleY(.05)'}]);
                            this.animations.get(ghost).finished.catch(()=>{}).finally(()=>ghost.remove());
                        }
                        continue;
                    }
                    const shell=region.querySelector('.goal-grid-enclosure')||region;
                    this.animate(shell,[{transform:'translateY('+(old.height?old.top-next.top:0)+'px) scaleY('+(old.height?old.height/next.height:.05)+')',opacity:old.height?1:0},{transform:'translateY(0) scaleY(1)',opacity:1}]);
                }
            }
        }
        animate(element, frames) {
            this.animations.get(element)?.cancel();
            const animation=element.animate(frames,{duration:320,easing:'cubic-bezier(.2,.7,.2,1)'});this.animations.set(element,animation);
            animation.finished.catch(()=>{}).finally(()=>{if(this.animations.get(element)===animation)this.animations.delete(element);});
        }
    }
    globalThis.WMOFGoalGrid={GoalGrid,ids,duration};
})();
