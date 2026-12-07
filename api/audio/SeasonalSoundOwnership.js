(() => {
 'use strict';
 // Runtime WAV ownership is separate from the offline synthesis engine. A theme
 // change releases only recorded cues, leaving the language/speech queue alone.
 const audio=globalThis.WMOFAudio;if(!audio)return;
 const original=audio.playSound.bind(audio),handles=new Set();let generation=0;
 audio.playSound=async(...args)=>{
  const owner=generation,handle=await original(...args);if(!handle)return handle;
  if(owner!==generation){handle.stop?.();return null;}
  handles.add(handle);Promise.resolve(handle.finished).finally(()=>handles.delete(handle));return handle;
 };
 const clear=()=>{generation++;for(const handle of handles)handle.stop?.();handles.clear();};
 globalThis.addEventListener('wmof-seasonal-theme-change',clear);
 globalThis.addEventListener('pagehide',clear);
})();
