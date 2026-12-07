(() => {
 'use strict';const entries=new WeakMap(),ns='http://www.w3.org/2000/svg';let serial=0;
 const make=(tag,attrs={})=>{const e=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))e.setAttribute(k,v);return e;};
 function remove(pose){const e=entries.get(pose);if(!e)return;e.head.setAttribute('r',e.radius);for(const item of e.legs){if(item.marker===null)item.path.removeAttribute('marker-end');else item.path.setAttribute('marker-end',item.marker);}e.face.remove();e.coat.remove();e.defs.remove();entries.delete(pose);pose.closest('.goal-bar-avatar')?.classList.remove('is-santa');}
 function update(pose){const e=entries.get(pose);if(!e)return;e.face.setAttribute('transform',`translate(${Number(e.head.getAttribute('cx')||0)} ${Number(e.head.getAttribute('cy')||0)})`);
  const coords=e.spine?.getAttribute('d')?.match(/[-+]?\d*\.\d+|[-+]?\d+/g)?.map(Number);if(coords?.length>=4){const a={x:coords[0],y:coords[1]},b={x:coords[2],y:coords[3]},top=a.y<b.y?a:b,bottom=a.y<b.y?b:a,length=Math.hypot(bottom.x-top.x,bottom.y-top.y);e.coat.setAttribute('transform',`translate(${top.x} ${top.y}) rotate(${Math.atan2(bottom.y-top.y,bottom.x-top.x)*180/Math.PI-90}) scale(1 ${length/13})`);}
 }
 function decorate(pose){if(globalThis.WMOFSeasonalTheme?.theme!=='christmas'){remove(pose);return;}const old=entries.get(pose);if(old&&!pose.contains(old.head))remove(pose);if(entries.has(pose)){update(pose);return;}const head=pose.querySelector('circle');if(!head)return;pose.closest('.goal-bar-avatar')?.classList.add('is-santa');
  const face=make('g',{class:'christmas-santa','aria-hidden':'true',stroke:'none'});face.innerHTML='<circle r="3.5" fill="#efc6ac"/><path d="M-4 0Q-4 7 1 7Q5 4 4 0Q0 3-4 0" fill="#fff6e7"/><circle cx="1" r="1.3" fill="#efb49f"/><path d="M-4-2Q-4-11 5-9L8-5L3-6L4-2Z" fill="#c14d5b"/><path d="M-4-2H4" stroke="#fff6e7" stroke-width="2.4" stroke-linecap="round"/><circle cx="8" cy="-5" r="1.8" fill="#fff6e7"/>';
  const coat=make('g',{class:'christmas-santa','aria-hidden':'true',stroke:'none'});coat.innerHTML='<path d="M-3.5 0Q-6 6-5 13H5Q6 6 3.5 0Z" fill="#bc4756"/><path d="M0 0V13M-5 12H5" stroke="#fff4df" stroke-width="1.7"/><path d="M-5 9H5" stroke="#202c26" stroke-width="2.5"/><rect x="-1.6" y="7.5" width="3.2" height="3" rx=".5" fill="#e8c773"/>';
  const spine=pose.querySelector('.rig-spine,.run-cycle>path:not([class]),.moon-body>path:not([class])')||[...pose.children].find(e=>e.localName==='path');
  const id='christmas-boot-'+(++serial),defs=make('defs');defs.innerHTML=`<marker id="${id}" viewBox="-3 -2 6 4" markerWidth="5" markerHeight="3.5" refX="0" refY="0" orient="auto" markerUnits="userSpaceOnUse"><path d="M-2-1H2V1H-2Z" fill="#342d28" stroke="none"/></marker>`;
  const legs=[...pose.querySelectorAll('.run-leg,.moon-leg,.rig-leg-0,.rig-leg-1')].map(path=>({path,marker:path.getAttribute('marker-end')}));for(const leg of legs)leg.path.setAttribute('marker-end',`url(#${id})`);
  const radius=head.getAttribute('r');head.setAttribute('r','0');head.parentElement.append(face);(spine?.parentElement||head.parentElement).append(coat);pose.prepend(defs);entries.set(pose,{head,radius,face,coat,spine,legs,defs});update(pose);
 }
 globalThis.WMOFChristmasAvatar=Object.freeze({decorate,update,remove});
})();
