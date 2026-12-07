import fs from 'node:fs';import assert from 'node:assert/strict';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const christmas=read('api/audio/christmas.json'),events=read('api/audio/themes/christmas/events.json'),windows=read('api/audio/themes/christmas/windows.json'),profile=read('api/audio/themes/christmas/profiles/authored.json');
for(const [id,event]of Object.entries(events.events)){if(event.sound!=null){assert(christmas.songs[event.sound]||profile.sounds[event.sound],id+' lacks a Christmas mapping');}for(const key of Object.values(event.speech||{}))assert.match(key,/^announcements\./);}
for(const suffix of ['early','late'])assert.deepEqual(christmas.songs['trip-started-'+suffix],christmas.songs['trip-started']);
for(const suffix of ['early','automatically'])assert.deepEqual(christmas.songs['trip-resumed-'+suffix],christmas.songs['trip-resumed-after-break']);
const end=christmas.songs['trip-ended'].events.filter(e=>e.instrument==='christmas-tubular');assert.deepEqual(end.map(e=>e.tone),['C4','B3','A3','G3','F3']);assert.equal(end.at(-1).offset,'4');
const resume=christmas.songs['trip-resumed-automatically'].events;assert.equal(resume.filter(e=>e.instrument!=='christmas-real-sleigh').length,3);
const down=christmas.songs['trip-resumed-from-down'].events;assert.equal(down.filter(e=>e.instrument!=='christmas-real-sleigh').length,2);
const keypad=windows.windows.numberpad.controls.press;assert.equal(keypad.layers.length,2);assert.equal(keypad.rows.length,4);assert(keypad.layers.some(l=>l.kind==='percussive'));assert.equal(christmas.instruments[keypad.instrument].displayName,'Cinematic Pulse Bass');
for(const inst of Object.values(christmas.instruments))for(const s of inst.samples||[])assert(fs.existsSync(s.url),'missing '+s.url);
assert.equal(windows.windows.numberpad.opening.finishOnClose,true);assert.equal(christmas.songs['trip-ended'].seasonalSpeechStartBeat,4);
console.log('PASS approved Christmas notes, exact jingle ending, resume variants, semantic mappings, sampled sleigh bells, dynamic keypad and speech handoffs');
