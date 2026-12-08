(() => {
    'use strict';
    const revision=globalThis.document?.currentScript?.src?.match(/[?&]build=([^&#]+)/)?.[1];
    const versioned=url=>url+(revision?'?build='+revision:'');
    let lastState,generation=0;const configurations=new Map(),decoded=new WeakMap();
    const states=new WeakMap(),sequenceSessions=new WeakMap(),live=new Set();
    const frequency=note=>{const m=/^([A-G])([#b]?)(-?\d+)$/.exec(note);if(!m)throw Error('Invalid seasonal note');return 440*2**(((Number(m[3])+1)*12+{C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0)-69)/12);};
    function isActive(date=new Date()){
        if(globalThis.WMOFSeasonalTheme)return globalThis.WMOFSeasonalTheme.active;
        return new URLSearchParams(globalThis.location?.search||'').get('halloweenPreview')==='1'||date.getMonth()===9&&date.getDate()===31;
    }
    const currentTheme=()=>globalThis.WMOFSeasonalTheme?.theme || (isActive()?'halloween':'default');
    function data(){
        const selected=currentTheme();
        if(!configurations.has(selected))configurations.set(selected,Promise.all([
            fetch(versioned('api/audio/themes/'+selected+'/windows.json')).then(r=>{if(!r.ok)throw Error('Theme interactions unavailable');return r.json();}),
            fetch(versioned('api/audio/instruments/library.json')).then(r=>{if(!r.ok)throw Error('Instrument library unavailable');return r.json();})
        ]).then(([theme,library])=>({theme:selected,touchtones:theme.windows.numberpad.controls.press,instruments:library.instruments})).catch(error=>{configurations.delete(selected);throw error;}));
        return configurations.get(selected);
    }
    function sampleBuffer(context,url){
        if(!decoded.has(context))decoded.set(context,new Map());const cache=decoded.get(context);
        if(!cache.has(url))cache.set(url,fetch(versioned(url)).then(r=>{if(!r.ok)throw Error('Keypad sample unavailable');return r.arrayBuffer();}).then(bytes=>context.decodeAudioData(bytes)).catch(error=>{cache.delete(url);throw error;}));
        return cache.get(url);
    }
    function layerVoice(d,layer,note,row,column){
        const definition=d.instruments[layer.instrument];let pitch=layer.note||note;
        if(layer.kind==='pitched'&&layer.octaveRows)pitch=pitch.replace(/-?\d+$/,String(layer.octaveRows[row]));
        const hz=frequency(pitch),samples=definition.samples||[];
        const sample=layer.kind==='percussive'?samples[(row*3+column)%samples.length]:[...samples].sort((a,b)=>Math.abs(Math.log2(hz/a.rootFrequency))-Math.abs(Math.log2(hz/b.rootFrequency)))[0];
        return {layer,definition,hz,sample};
    }
    async function prepare(context){
        const d=await data();
        if(context){
            const urls=new Set(),mix=d.touchtones;
            for(const [row,notes] of mix.rows.entries())for(const [column,note]of notes.entries())for(const layer of mix.layers||[])urls.add(layerVoice(d,layer,note,row,column).sample.url);
            for(const chord of mix.sequence?.events||[])for(const note of chord)for(const layer of mix.sequence.layers||[])urls.add(layerVoice(d,layer,note,0,0).sample.url);
            await Promise.all([...urls].map(url=>sampleBuffer(context,url)));
        }
        return d;
    }
    function state(context){if(!states.has(context))states.set(context,{context,index:0,active:new Set(),releasedAt:-Infinity});return states.get(context);}
    function resetSequence(){if(lastState){lastState.index=0;lastState.releasedAt=-Infinity;}}
    function cancelPending(all=false){resetSequence();if(all){generation++;for(const voice of [...live])voice.stop();}}
    globalThis.addEventListener?.('wmof-seasonal-theme-change',event=>{cancelPending(true);globalThis.WMOFAudio?.stopSeasonalSongs?.();if(event.detail.active)void globalThis.WMOFAudio?.unlock?.();});
    async function touchtones(context,destination,frequencies,volume,entry,{source,keypadSession,control}={}){
        const owner=generation,d=await data();if(owner!==generation||d.theme!==currentTheme())return;
        const s=state(context),mix={...d.touchtones,releaseSeconds:d.instruments[d.touchtones.instrument].envelope.release};
        const sequence=mix.sequence&&!mix.sequence.excludedSources?.includes(source)?mix.sequence:null;
        if(sequence&&control&&!sequence.controls.includes(control))return;
        const row=[697,770,852,941].indexOf(frequencies[0]),column=[1209,1336,1477].indexOf(frequencies[1]);
        if(row<0||column<0)throw Error('Unknown keypad position');
        let notes=[mix.rows[row][column]],definitions=mix.layers||[];
        if(sequence){
            let cursor=s;
            if(keypadSession&&typeof keypadSession==='object'){
                if(!sequenceSessions.has(keypadSession))sequenceSessions.set(keypadSession,{index:0});
                cursor=sequenceSessions.get(keypadSession);
            }
            notes=sequence.events[cursor.index++%sequence.events.length];
            definitions=sequence.layers.flatMap(layer=>layer.kind==='pitched'?notes.map(note=>({...layer,note,volume:layer.volume/Math.sqrt(notes.length)})):[layer]);
        }
        // Reserve the event before sample decoding, including a quick released
        // press. A slow decode must never reorder the melody or start late audio.
        if(entry.released)return;
        const note=notes[0];
        const layers=await Promise.all(definitions.map(async layer=>{const voice=layerVoice(d,layer,note,row,column);return {...voice,buffer:await sampleBuffer(context,voice.sample.url)};}));
        if(entry.released||owner!==generation||d.theme!==currentTheme())return;
        lastState=s;s.active.add(entry);
        const at=context.currentTime,pulse=d.instruments[mix.instrument],output=context.createGain();entry.seasonalNote=note;entry.seasonalNotes=[...notes];
        output.gain.setValueAtTime(0,at);output.gain.linearRampToValueAtTime(Math.max(0,Math.min(1,volume))*(mix.gain??1),at+mix.attackSeconds);output.connect(destination);entry.nodes.add(output);
        if(pulse.partials?.length&&mix.pulseGain>0){
        const filter=context.createBiquadFilter();filter.type=pulse.filter.type;filter.frequency.setValueAtTime(pulse.filter.frequency+pulse.filter.envelopeAmount,at);filter.frequency.exponentialRampToValueAtTime(pulse.filter.frequency,at+pulse.envelope.attack+pulse.envelope.decay);filter.Q.value=pulse.filter.Q;filter.connect(output);entry.nodes.add(filter);
        for(const partial of pulse.partials){
            const oscillator=context.createOscillator(),gain=context.createGain(),peak=partial.gain*mix.pulseGain;
            oscillator.type=partial.waveform||pulse.waveform;oscillator.frequency.value=frequency(note)*partial.ratio;
            oscillator.detune.setValueAtTime((partial.detune||0)+pulse.pitchEnvelope.amount,at);oscillator.detune.linearRampToValueAtTime(partial.detune||0,at+pulse.pitchEnvelope.decay);
            gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(peak,at+pulse.envelope.attack);gain.gain.exponentialRampToValueAtTime(Math.max(.000001,peak*pulse.envelope.sustain),at+pulse.envelope.attack+pulse.envelope.decay);
            oscillator.connect(gain);gain.connect(filter);oscillator.start(at);entry.nodes.add(oscillator);entry.nodes.add(gain);
        }
        }
        for(const {layer,definition,hz,sample,buffer} of layers){
            const source=context.createBufferSource(),gain=context.createGain();source.buffer=buffer;
            source.playbackRate.setValueAtTime(hz/sample.rootFrequency,at);
            const peak=(layer.volume??1)*(sample.gain??1)*.8;
            gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(peak,at+.002);
            if(layer.kind==='percussive')gain.gain.setTargetAtTime(0,at+.025,.15);
            else gain.gain.setTargetAtTime(peak*(definition.envelope?.sustain??.12),at+.02,.16);
            source.connect(gain);gain.connect(output);source.start(at);
            source.addEventListener('ended',()=>{source.disconnect();gain.disconnect();entry.nodes.delete(source);entry.nodes.delete(gain);},{once:true});
            entry.nodes.add(source);entry.nodes.add(gain);
        }
        let released=false;
        const voice={stop(){entry.releaseAudioNodes('canceled');}};live.add(voice);
        entry.releaseAudioNodes=()=>{
            if(released)return;released=true;const end=context.currentTime+mix.releaseSeconds;
            if(output.gain.cancelAndHoldAtTime)output.gain.cancelAndHoldAtTime(context.currentTime);else{const held=output.gain.value;output.gain.cancelScheduledValues(context.currentTime);output.gain.setValueAtTime(held,context.currentTime);}
            output.gain.linearRampToValueAtTime(0,end);const nodes=[...entry.nodes];for(const n of nodes){try{n.stop?.(end);}catch{}}
            setTimeout(()=>{for(const n of nodes){try{n.disconnect();}catch{}}},Math.ceil(mix.releaseSeconds*1000)+8);
            s.active.delete(entry);s.releasedAt=context.currentTime;live.delete(voice);
        };
    }
    globalThis.WMOFHalloweenAudio=Object.freeze({isActive,prepare,touchtones,resetSequence,cancelPending,frequency});
})();
