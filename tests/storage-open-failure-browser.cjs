const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./order-filler-master-fixture.cjs');
(async()=>{
 const f=await fixture({input:'transcript'});
 try{
  const p=f.page,operation=require('./retained-page-operation.cjs')(p);
  await p.context().route('**/PersistenceWorker.js*',route=>route.fulfill({contentType:'text/javascript',body:
   fs.readFileSync(path.resolve('PersistenceWorker.js'),'utf8').replace('const request = indexedDB.open("clocktimer-persistence", 2);',
    `const request = (()=>{throw Object.assign(new Error('Encountered full disk while opening backing store for indexedDB.open.'),{name:'QuotaExceededError'});})();`)}));
  await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.clocktimerAppReady==='true');
  const result=await operation(async()=>{
   try{return {result:await WMOFActions.connectUser('test','test'),network:clockTimer.networkStatus};}
   catch(error){return {error:error.message,network:clockTimer.networkStatus};}
  });
  assert.equal(result.result?.connected,true,'a full local database must not reject an online login: '+JSON.stringify(result));
  assert.equal(result.network,'online');
  await operation(()=>WMOFCoordinator.run('online-start-full-disk',()=>clockTimer.start({standardTime:'1:00:00'})));
  await p.clock.runFor(1000);
  assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online');
  assert.equal(await p.evaluate(()=>clockTimer.hasPendingTripChanges),false,'server acknowledgements do not depend on a local database');
  await operation(()=>WMOFCoordinator.run('online-end-full-disk',async()=>{await clockTimer.stop();return clockTimer.resetCompletedTrip();}));
  assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online');
  assert.equal(await p.evaluate(()=>clockTimer.hasPendingTripChanges),false);
  await operation(()=>WMOFVoiceEntry.open({mode:'duration',source:'storage-test',title:'Storage Test',initialValue:60000,confirmUnchanged:true,confirmTarget:'none',cancelTarget:'none',onConfirm:()=>{throw new DOMException('Disk full','QuotaExceededError');}}));
  if(await p.locator('#voicePadRecognitionDialog[open]').count())await p.locator('#voicePadRecognitionOk').click();
  await p.waitForSelector('#voiceEntrySurface[open]');await operation(()=>WMOFVoiceEntry.switchToTouch());await p.waitForSelector('#numberPadDialog[open]');
  assert.equal(await operation(()=>WMOFActions.confirmNumberPad()),false);
  assert.equal(await p.evaluate(()=>clockTimer.networkStatus),'online');
  assert.equal(await p.locator('#numberPadDialog [data-persistence]').getAttribute('data-persistence'),'online','a storage exception cannot paint the numberpad as offline');
  await operation(()=>WMOFActions.cancelNumberPadEdit());
  console.log('PASS IndexedDB open quota failure cannot reject online login/start/end or report network offline');
 }finally{await f.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
