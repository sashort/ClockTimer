(() => {
    'use strict';
    const owners=new WeakMap(),transitions=new WeakMap();
    const geometry=/^(?:width|height|minWidth|maxWidth|minHeight|maxHeight|inlineSize|blockSize|gridTemplateRows|gridTemplateColumns|flexBasis|padding.*|margin.*|gap)$/;
    function acquire(element){
        let state=owners.get(element);
        if(!state){state={count:0,previous:element.getAttribute('data-resizing')};owners.set(element,state);element.setAttribute('data-resizing','true');}
        state.count++;
        return()=>{if(--state.count)return;owners.delete(element);if(state.previous===null)element.removeAttribute('data-resizing');else element.setAttribute('data-resizing',state.previous);};
    }
    function begin(element){
        if(!element?.ownerDocument)return()=>{};
        const root=element.ownerDocument.documentElement,release=acquire(element),releaseRoot=element===root?()=>{}:acquire(root);let done=false;
        return()=>{if(done)return;done=true;release();releaseRoot();if(!root.hasAttribute('data-resizing'))root.dispatchEvent(new CustomEvent('wmof-resize-settled',{bubbles:true}));};
    }
    function track(animation){
        const effect=animation?.effect;
        if(effect?.target&&effect.getKeyframes?.().some(frame=>Object.keys(frame).some(key=>geometry.test(key)))){
            const release=begin(effect.target);animation.finished.then(release,release);
        }
        return animation;
    }
    document.addEventListener('transitionrun',event=>{
        if(!geometry.test(event.propertyName.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase()))||event.pseudoElement)return;
        let properties=transitions.get(event.target);if(!properties)transitions.set(event.target,properties=new Map());
        if(!properties.has(event.propertyName)){
            const release=begin(event.target),finish=()=>{release();if(properties.get(event.propertyName)===finish)properties.delete(event.propertyName);};
            properties.set(event.propertyName,finish);
            // Promise settlement also covers an element removed before its
            // transitioncancel event can bubble back to the document.
            const animation=event.target.getAnimations?.().find(animation=>animation.transitionProperty===event.propertyName);
            animation?.finished.then(finish,finish);
        }
    },true);
    const end=event=>{if(event.pseudoElement)return;const properties=transitions.get(event.target);properties?.get(event.propertyName)?.();properties?.delete(event.propertyName);};
    document.addEventListener('transitionend',end,true);document.addEventListener('transitioncancel',end,true);
    globalThis.WMOFResizeState=Object.freeze({begin,track});
})();
