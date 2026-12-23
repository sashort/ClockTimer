(() => {
    'use strict';
    const TEXT = {"keyboard":"f1200001-0000-4000-8000-000000000001","instrument":"f1200001-0000-4000-8000-000000000002","octaves":"f1200001-0000-4000-8000-000000000003","octave":"f1200001-0000-4000-8000-000000000004","help":"f1200001-0000-4000-8000-000000000005","loading":"f1200001-0000-4000-8000-000000000006","retry":"f1200001-0000-4000-8000-000000000007","loadError":"f1200001-0000-4000-8000-000000000008","playError":"f1200001-0000-4000-8000-000000000009","octaveDown":"f1200001-0000-4000-8000-000000000010","octaveUp":"f1200001-0000-4000-8000-000000000011","fullscreen":"f1200001-0000-4000-8000-000000000012","exitFullscreen":"f1200001-0000-4000-8000-000000000013","fullscreenError":"f1200001-0000-4000-8000-000000000014","close":"f1200001-0000-4000-8000-000000000015","held":"f1200001-0000-4000-8000-000000000016","unsupported":"f1200001-0000-4000-8000-000000000017"};
    const NOTES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    const noteName = midi => NOTES[midi % 12] + (Math.floor(midi / 12) - 1);

    // Each contact owns a voice. Releasing one contact never releases a chord.
    class KeyboardVoices {
        constructor(play, changed = () => {}, failed = () => {}) {
            this.play = play; this.changed = changed; this.failed = failed;
            this.contacts = new Map();
        }
        press(owner, midi, instrument) {
            this.release(owner);
            const voice = {midi, instrument, controller:new AbortController(), released:false};
            this.contacts.set(owner, voice); this.changed();
            try {
                Promise.resolve(this.play(midi, instrument, {signal:voice.controller.signal})).then(handle => {
                    if (voice.released || this.contacts.get(owner) !== voice) {handle?.stop?.(); return;}
                    if (!handle) {this.release(owner); return;}
                    voice.handle = handle;
                    handle.finished?.then?.(() => {
                        if (this.contacts.get(owner) === voice) this.release(owner);
                    }, () => {if(this.contacts.get(owner) === voice)this.release(owner);});
                }, error => {
                    if (!voice.released) {this.release(owner); this.failed(error);}
                });
            } catch (error) {this.release(owner); this.failed(error);}
        }
        release(owner) {
            const voice = this.contacts.get(owner);
            if (!voice) return;
            this.contacts.delete(owner); voice.released = true;
            voice.controller.abort(); voice.handle?.stop?.(); this.changed();
        }
        stopAll() {for (const owner of [...this.contacts.keys()]) this.release(owner);}
        notes() {return [...new Set([...this.contacts.values()].map(v => v.midi))].sort((a,b) => a-b);}
    }

    class KeyboardAudio {
        constructor(engine, catalog, instruments) {
            this.engine = engine; this.catalog = catalog;
            this.instruments = new Set(Object.keys(instruments).filter(id => catalog.instruments?.[id]));
        }
        play(midi, instrument, {signal} = {}) {
            if (!Number.isInteger(midi) || midi < 0 || midi > 127 || !this.instruments.has(instrument))
                throw new RangeError('Invalid keyboard note or instrument');
            const name = 'home-keyboard:' + instrument + ':' + midi;
            // Reuse the existing instrument renderer, samples and polyphony.
            // The long gate ends on release/cancel, not on a repeated note loop.
            this.catalog.songs[name] ||= {bpm:120,instrument,events:[{offset:'0',tone:noteName(midi),length:'4096'}]};
            return this.engine.startSong(name, {
                volume:.18,toneVolume:1,toneVelocity:1,loop:false,
                useSelectedInstrument:false,includeSpeech:false,signal
            });
        }
    }
    const api = globalThis.WMOFHomeKeyboard = {KeyboardVoices, KeyboardAudio, noteName, textIds:TEXT};
    if (typeof document === 'undefined') return;
    const launcher = document.getElementById('homeKeyboardButton');
    if (!launcher) return;
    const revision = new URL(document.currentScript.src, document.baseURI).searchParams.get('build');
    const asset = path => path + (revision ? '?build=' + encodeURIComponent(revision) : '');
    const text = (key, values) => globalThis.WMOFLanguagePack.text(TEXT[key], values);
    let engineLoading, loading, ready = false, ownsFullscreen = false, dialog, board, select, status, held, retry, octaveValue;
    let fullscreenButton, up, down, adapter, instrument = 'cinematic-pulse-bass', octave = 3;
    const contacts = new Map();
    const voices = new KeyboardVoices((...args) => adapter.play(...args), paint, () => {
        status.textContent = text('playError'); retry.hidden = false;
    });
    api.voices = voices;
    const readPreference = () => {try{return JSON.parse(localStorage.getItem('wmof.home.keyboard') || 'null');}catch{return null;}};
    const savePreference = () => {try{localStorage.setItem('wmof.home.keyboard',JSON.stringify({instrument,octave}));}catch{/* Playing never depends on browser storage. */}};
    const loadEngine = () => {
        if (globalThis.WMOFAudio) return Promise.resolve(globalThis.WMOFAudio);
        if (!engineLoading) engineLoading = new Promise((resolve,reject) => {
            const script = document.createElement('script'); script.src = asset('api/audio/AudioEngine.js');
            script.onload = () => globalThis.WMOFAudio ? resolve(globalThis.WMOFAudio) : reject(new Error('Audio engine unavailable'));
            script.onerror = () => {script.remove();reject(new Error('Audio engine unavailable'));};
            document.head.append(script);
        }).catch(error => {engineLoading = null; throw error;});
        return engineLoading;
    };
    const stop = () => {
        for (const id of contacts.keys()) {try{board?.releasePointerCapture(id);}catch{}}
        contacts.clear(); voices.stopAll();
    };
    function paint() {
        if (!board) return;
        const notes = voices.notes(), active = new Set(notes);
        for (const key of board.querySelectorAll('[data-midi]')) {
            const pressed = active.has(Number(key.dataset.midi));
            key.classList.toggle('is-pressed',pressed); key.setAttribute('aria-pressed',String(pressed));
        }
        held.textContent = notes.map(noteName).join(' · ') || '—';
    }
    function rows() {
        stop(); board.replaceChildren();
        for (const current of [octave+1,octave]) {
            const row = document.createElement('section'); row.className = 'home-keyboard-row';
            row.dataset.octave = String(current); row.setAttribute('aria-label',text('octave') + ' ' + current);
            const label = document.createElement('div'); label.className = 'home-keyboard-row-label';
            const caption = document.createElement('span'); caption.textContent = text('octave');
            const value = document.createElement('strong'); value.textContent = String(current);
            label.append(caption,value);
            const keys = document.createElement('div'); keys.className = 'home-keyboard-keys';
            const key = (semitone,black,boundary) => {
                const button = document.createElement('button'); button.type = 'button';
                button.className = 'home-keyboard-key ' + (black?'is-black':'is-white');
                button.dataset.midi = String((current+1)*12+semitone);
                const name = noteName(Number(button.dataset.midi));
                button.setAttribute('aria-label',name);button.setAttribute('aria-pressed','false');
                const caption = document.createElement('span');caption.textContent = name;button.append(caption);
                if (black) button.style.setProperty('--boundary',String(boundary));
                return button;
            };
            for (const note of [0,2,4,5,7,9,11,12]) keys.append(key(note,false));
            for (const [note,boundary] of [[1,1],[3,2],[6,4],[8,5],[10,6]]) keys.append(key(note,true,boundary));
            row.append(label,keys); board.append(row);
        }
        octaveValue.textContent = octave + '–' + (octave+1);
        down.disabled = !ready || octave===0; up.disabled = !ready || octave===6; paint();
    }
    const keyAt = event => {
        const key = document.elementFromPoint(event.clientX,event.clientY)?.closest?.('[data-midi]');
        return key && board.contains(key) ? key : null;
    };
    function move(event) {
        if (!contacts.has(event.pointerId)) return;
        event.preventDefault();
        const key = keyAt(event), midi = key ? Number(key.dataset.midi) : null;
        if (contacts.get(event.pointerId) === midi) return;
        contacts.set(event.pointerId,midi);voices.release(event.pointerId);
        if (midi !== null) voices.press(event.pointerId,midi,instrument);
    }
    function release(event) {
        if (!contacts.has(event.pointerId)) return;
        contacts.delete(event.pointerId);voices.release(event.pointerId);
        try{board.releasePointerCapture(event.pointerId);}catch{}
    }
    function create() {
        dialog = document.createElement('dialog');dialog.id = 'homeKeyboardDialog';dialog.className = 'home-keyboard';
        dialog.setAttribute('aria-labelledby','homeKeyboardTitle');
        dialog.innerHTML = '<header class="home-keyboard-toolbar">' +
            '<h2 id="homeKeyboardTitle"><svg class="home-keyboard-spark" viewBox="0 0 32 32" aria-hidden="true"></svg><span>WMOF</span><span class="home-keyboard-sr" data-text="keyboard"></span></h2>' +
            '<label class="home-keyboard-instrument"><span data-text="instrument"></span><select id="homeKeyboardInstrument" disabled></select></label>' +
            '<div class="home-keyboard-octaves"><span data-text="octaves"></span><div><button id="homeKeyboardDown" type="button">−</button><output id="homeKeyboardOctaves"></output><button id="homeKeyboardUp" type="button">+</button></div></div>' +
            '<div class="home-keyboard-actions"><button id="homeKeyboardFullscreen" type="button" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/></svg></button><button id="homeKeyboardClose" type="button">×</button></div></header>' +
            '<div class="home-keyboard-status"><span id="homeKeyboardStatus" role="status"></span><button id="homeKeyboardRetry" type="button" hidden data-text="retry"></button><output id="homeKeyboardHeld"></output></div><div id="homeKeyboardBoard" class="home-keyboard-board"></div>';
        for (const element of dialog.querySelectorAll('[data-text]')) element.textContent = text(element.dataset.text);
        const spark = dialog.querySelector('.home-keyboard-spark');
        for (const rotation of [0,60,120,180,240,300]) {
            const ray = document.createElementNS('http://www.w3.org/2000/svg','rect');
            for (const [name,value] of Object.entries({x:14,y:1,width:4,height:9,rx:2,transform:'rotate('+rotation+' 16 16)'})) ray.setAttribute(name,String(value));
            spark.append(ray);
        }
        board = dialog.querySelector('#homeKeyboardBoard');select = dialog.querySelector('#homeKeyboardInstrument');
        status = dialog.querySelector('#homeKeyboardStatus');held = dialog.querySelector('#homeKeyboardHeld');
        held.setAttribute('aria-label',text('held'));select.setAttribute('aria-label',text('instrument'));
        retry = dialog.querySelector('#homeKeyboardRetry');octaveValue = dialog.querySelector('#homeKeyboardOctaves');
        down = dialog.querySelector('#homeKeyboardDown');up = dialog.querySelector('#homeKeyboardUp');
        down.setAttribute('aria-label',text('octaveDown'));up.setAttribute('aria-label',text('octaveUp'));
        const shift = amount => {if (!ready) return;octave = Math.max(0,Math.min(6,octave+amount));rows();savePreference();};
        down.addEventListener('click',()=>shift(-1));up.addEventListener('click',()=>shift(1));
        select.addEventListener('change',()=>{stop();instrument = select.value;status.textContent = text('help');retry.hidden = true;savePreference();});
        retry.addEventListener('click',()=>{ready = false;stop();void initialize();});
        fullscreenButton = dialog.querySelector('#homeKeyboardFullscreen');
        fullscreenButton.setAttribute('aria-label',text('fullscreen'));
        fullscreenButton.addEventListener('click',async()=>{
            stop();
            try {if (document.fullscreenElement) await document.exitFullscreen();else {await document.documentElement.requestFullscreen({navigationUI:'hide'});ownsFullscreen = true;}}
            catch {status.textContent = text('fullscreenError');}
        });
        document.addEventListener('fullscreenchange',()=>{
            stop();const active = Boolean(document.fullscreenElement);if(!active)ownsFullscreen = false;
            fullscreenButton.setAttribute('aria-pressed',String(active));
            fullscreenButton.setAttribute('aria-label',text(active?'exitFullscreen':'fullscreen'));
        });
        dialog.querySelector('#homeKeyboardClose').setAttribute('aria-label',text('close'));
        dialog.querySelector('#homeKeyboardClose').addEventListener('click',close);
        dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
        dialog.addEventListener('close',stop);
        board.addEventListener('contextmenu',event=>event.preventDefault());
        board.addEventListener('pointerdown',event=>{
            if (!ready || event.button!==0) return;
            const key = event.target.closest('[data-midi]');if (!key || !board.contains(key)) return;
            event.preventDefault();board.setPointerCapture(event.pointerId);
            const midi = Number(key.dataset.midi);contacts.set(event.pointerId,midi);voices.press(event.pointerId,midi,instrument);
        });
        board.addEventListener('pointermove',move);board.addEventListener('pointerup',release);
        board.addEventListener('pointercancel',release);board.addEventListener('lostpointercapture',release);
        board.addEventListener('keydown',event=>{
            const key = event.target.closest('[data-midi]');
            if (!ready || !key || ![' ','Enter'].includes(event.key)) return;
            event.preventDefault();if (!event.repeat) voices.press('keyboard',Number(key.dataset.midi),instrument);
        });
        board.addEventListener('keyup',event=>{if([' ','Enter'].includes(event.key)){event.preventDefault();voices.release('keyboard');}});
        board.addEventListener('focusout',()=>voices.release('keyboard'));
        document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
        window.addEventListener('blur',stop);window.addEventListener('pagehide',stop);
        window.addEventListener('orientationchange',stop);
        document.body.append(dialog);
    }
    async function initialize() {
        if (loading) return loading;
        status.textContent = text('loading');retry.hidden = true;select.disabled = true;
        up.disabled = down.disabled = true;
        loading = (async()=>{
            if (!globalThis.AudioContext && !globalThis.webkitAudioContext) throw new Error('Web Audio unavailable');
            const [engine,response] = await Promise.all([loadEngine(),fetch(asset('api/audio/instruments/catalog.json'))]);
            if (!response.ok) throw new Error('Instrument catalog unavailable');
            const choices = (await response.json()).instruments, catalog = await engine.prepare();
            adapter = new KeyboardAudio(engine,catalog,choices || {});
            const available = Object.entries(choices || {}).filter(([id])=>adapter.instruments.has(id));
            if (!available.length) throw new Error('No instruments available');
            const saved = readPreference();
            if (Number.isInteger(saved?.octave) && saved.octave>=0 && saved.octave<=6) octave = saved.octave;
            if (adapter.instruments.has(saved?.instrument)) instrument = saved.instrument;
            if (!adapter.instruments.has(instrument)) instrument = available[0][0];
            select.replaceChildren(...available.map(([id,definition])=>{
                const option = document.createElement('option');option.value = id;option.textContent = definition.displayName || id;return option;
            }));
            select.value = instrument;select.disabled = false;ready = true;
            rows();status.textContent = text('help');return true;
        })().catch(error=>{
            ready = false;status.textContent = text('loadError');retry.hidden = false;
            console.warn('Keyboard unavailable:',error);return false;
        }).finally(()=>{loading = null;});
        return loading;
    }
    function open() {
        if (!dialog) create();
        if (!dialog.open) dialog.showModal();
        if (!ready) void initialize();
    }
    function close() {
        stop();
        if (ownsFullscreen && document.fullscreenElement) void document.exitFullscreen().catch(()=>{});
        ownsFullscreen = false;
        dialog.close();
    }
    api.open = open;api.close = close;
    launcher.addEventListener('click',open);
})();
