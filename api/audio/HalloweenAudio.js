(() => {
    'use strict';
    const revision=globalThis.document?.currentScript?.src?.match(/[?&]build=([^&#]+)/)?.[1];
    const versioned=url=>url+(revision?'?build='+revision:'');
    let lastState,generation=0;const configurations=new Map(),decoded=new WeakMap();
    const states=new WeakMap(),sequenceSessions=new WeakMap(),live=new Set(),sequenceOwners=new Set();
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
        ]).then(([theme,library])=>({theme:selected,controls:theme.windows.numberpad.controls,touchtones:theme.windows.numberpad.controls.press,instruments:library.instruments})).catch(error=>{configurations.delete(selected);throw error;}));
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
            for(const part of [mix.sequence,mix.sequence?.tripEnding])for(const chord of part?.events||[])for(const note of chord)for(const layer of part.layers||mix.sequence.layers||[])urls.add(layerVoice(d,layer,note,0,0).sample.url);
            await Promise.all([...urls].map(url=>sampleBuffer(context,url)));
        }
        return d;
    }
    function state(context){if(!states.has(context))states.set(context,{context,index:0,active:new Set(),releasedAt:-Infinity});return states.get(context);}
    function resetSequence(){if(lastState){lastState.index=0;lastState.releasedAt=-Infinity;}}
    function stopSequence(session){
        if(!session)return;session.closed=true;
        clearTimeout(sequenceSessions.get(session)?.finishTimer);
        for(const entry of sequenceSessions.get(session)?.voices||[])if(!(session.finishing&&entry.finalSequenceNote))entry.releaseAudioNodes?.('pad-closed');
        sequenceOwners.delete(session);
    }
    // Tap intervals correspond to the score's unequal beat spacing, rather
    // than one quarter note per key. Use all pairwise slopes to reduce jitter.
    function tapTempo(taps,beats){
        if(taps.length<3)return;
        const slopes=[];
        for(let i=0;i<taps.length;i++)for(let j=i+1;j<taps.length;j++)slopes.push((taps[j]-taps[i])/(beats[j]-beats[i]));
        slopes.sort((a,b)=>a-b);const seconds=slopes[Math.floor(slopes.length/2)];
        if(!Number.isFinite(seconds)||seconds<=0)return;
        const offsets=taps.map((t,i)=>t-seconds*beats[i]).sort((a,b)=>a-b),origin=offsets[Math.floor(offsets.length/2)];
        const error=Math.max(...taps.map((t,i)=>Math.abs(t-origin-seconds*beats[i])));
        if(taps.length<5&&(seconds<.25||seconds>1.5||error>Math.max(.035,seconds*.1)))return;
        return Math.max(.25,Math.min(1.5,seconds));
    }
    function cancelPending(all=false){resetSequence();if(all){generation++;for(const session of [...sequenceOwners])stopSequence(session);for(const voice of [...live])voice.stop();}}
    globalThis.addEventListener?.('wmof-seasonal-theme-change',event=>{cancelPending(true);globalThis.WMOFAudio?.stopSeasonalSongs?.();if(event.detail.active)void globalThis.WMOFAudio?.unlock?.();});
    async function touchtones(context,destination,frequencies,volume,entry,{source,keypadSession,control,playback}={}){
        const pressedAt=context.currentTime;
        const owner=generation,d=await data();if(owner!==generation||d.theme!==currentTheme())return;
        if(keypadSession?.closed)return;
        const controlSound=d.controls?.[control];
        if(controlSound?.kind==='silent'&&(!controlSound.sources||controlSound.sources.includes(source))&&!controlSound.exceptSources?.includes(source))return;
        const s=state(context),mix={...d.touchtones,releaseSeconds:d.instruments[d.touchtones.instrument].envelope.release};
        let sequence=mix.sequence&&!mix.sequence.excludedSources?.includes(source)?mix.sequence:null;
        if(sequence?.tripEnding&&keypadSession?.autoConfirm){
            const ending=sequence.tripEnding;
            const durations=sequence.beats.map((b,i)=>(sequence.beats[i+1]??sequence.endBeat)-b).concat(ending.beats.map((b,i)=>(ending.beats[i+1]??ending.endBeat)-b));
            sequence={...sequence,events:[...sequence.events,...ending.events],eventLayers:[...sequence.events.map(()=>sequence.layers),...ending.events.map(()=>ending.layers||sequence.layers)],beats:[...sequence.beats,...ending.beats],durations,endBeat:ending.endBeat};
        }
        if(sequence&&control&&!sequence.controls.includes(control))return;
        const row=[697,770,852,941].indexOf(frequencies[0]),column=[1209,1336,1477].indexOf(frequencies[1]);
        if(row<0||column<0)throw Error('Unknown keypad position');
        let notes=[mix.rows[row][column]],definitions=mix.layers||[];
        if(sequence){
            let cursor=s;
            if(keypadSession&&typeof keypadSession==='object'){
                if(!sequenceSessions.has(keypadSession))sequenceSessions.set(keypadSession,{index:0,taps:[],voices:new Set()});
                cursor=sequenceSessions.get(keypadSession);
            }
            if(!playback&&keypadSession?.autoplay&&sequence.beats){
                sequenceOwners.add(keypadSession);
                if(cursor.playing||cursor.index>=sequence.events.length)return;
                cursor.taps.push(pressedAt);
                const seconds=tapTempo(cursor.taps,sequence.beats);
                if(seconds){
                    cursor.playing=true;keypadSession.bpm=60/seconds;
                    const anchorIndex=cursor.index,anchor=pressedAt;
                    // Schedule on the audio clock, not JavaScript interval
                    // timers. Later typing cannot double or restart the notes.
                    void prepare(context).then(async()=>{
                        if(owner!==generation||keypadSession.closed)return;
                        const shift=Math.max(0,context.currentTime-anchor-.02);
                        for(let i=anchorIndex+1;i<sequence.events.length;i++){
                            const autoEntry={nodes:new Set()};cursor.voices.add(autoEntry);
                            await touchtones(context,destination,frequencies,volume,autoEntry,{source,keypadSession,control,
                                playback:{index:i,at:anchor+shift+(sequence.beats[i]-sequence.beats[anchorIndex])*seconds,
                                    duration:Math.max(.06,(sequence.durations?.[i]??((sequence.beats[i+1]??sequence.endBeat)-sequence.beats[i]))*seconds*.85)}});
                        }
                    }).catch(error=>{stopSequence(keypadSession);console.error('Keypad melody failed:',error);});
                }
            }
            const eventIndex=playback?playback.index:cursor.index++%sequence.events.length;
            notes=sequence.events[eventIndex];
            definitions=(sequence.eventLayers?.[eventIndex]||sequence.layers).flatMap(layer=>layer.kind==='pitched'?notes.map(note=>({...layer,note,volume:layer.volume/Math.sqrt(notes.length)})):[layer]);
        }
        // Reserve the event before sample decoding, including a quick released
        // press. A slow decode must never reorder the melody or start late audio.
        if(entry.released)return;
        const note=notes[0];
        const layers=await Promise.all(definitions.map(async layer=>{const voice=layerVoice(d,layer,note,row,column);return {...voice,buffer:await sampleBuffer(context,voice.sample.url)};}));
        if(entry.released||keypadSession?.closed||owner!==generation||d.theme!==currentTheme())return;
        lastState=s;s.active.add(entry);
        const at=Math.max(context.currentTime,playback?.at??0),pulse=d.instruments[mix.instrument],output=context.createGain();entry.seasonalNote=note;entry.seasonalNotes=[...notes];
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
        let released=false,cleanupTimer;
        const forget=()=>{s.active.delete(entry);live.delete(voice);sequenceSessions.get(keypadSession)?.voices.delete(entry);};
        const cleanup=()=>{for(const n of entry.nodes){try{n.disconnect();}catch{}}entry.nodes.clear();forget();};
        const voice={stop(){entry.releaseAudioNodes('canceled');}};live.add(voice);
        entry.releaseAudioNodes=()=>{
            if(released)return;released=true;clearTimeout(cleanupTimer);const end=context.currentTime+mix.releaseSeconds;
            if(output.gain.cancelAndHoldAtTime)output.gain.cancelAndHoldAtTime(context.currentTime);else{const held=output.gain.value;output.gain.cancelScheduledValues(context.currentTime);output.gain.setValueAtTime(held,context.currentTime);}
            output.gain.linearRampToValueAtTime(0,end);const nodes=[...entry.nodes];for(const n of nodes){try{n.stop?.(end);}catch{}}
            cleanupTimer=setTimeout(cleanup,Math.ceil(mix.releaseSeconds*1000)+8);
            s.releasedAt=context.currentTime;forget();
        };
        if(playback){
            if(playback.index===sequence.events.length-1 && keypadSession?.onFinalNote){
                entry.finalSequenceNote=true;
                const cursor=sequenceSessions.get(keypadSession);
                const finish=()=>{
                    if(keypadSession.closed||owner!==generation||cursor.finalNotified)return;
                    const remaining=(at-context.currentTime)*1000;
                    if(remaining>4){cursor.finishTimer=setTimeout(finish,remaining);return;}
                    cursor.finalNotified=true;keypadSession.onFinalNote();
                };
                cursor.finishTimer=setTimeout(finish,Math.max(0,at-context.currentTime)*1000);
            }
            const releaseAt=at+playback.duration,end=releaseAt+mix.releaseSeconds;
            output.gain.setValueAtTime(Math.max(0,Math.min(1,volume))*(mix.gain??1),releaseAt);
            output.gain.linearRampToValueAtTime(0,end);
            for(const n of entry.nodes){try{n.stop?.(end);}catch{}}
            cleanupTimer=setTimeout(cleanup,Math.max(0,end-context.currentTime)*1000+8);
        }
    }
    globalThis.WMOFHalloweenAudio=Object.freeze({isActive,prepare,touchtones,resetSequence,stopSequence,cancelPending,frequency});
})();
