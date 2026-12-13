import fs from 'node:fs';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {installAsyncStorage} from './async-storage-fixture.mjs';

const window=new Window({url:'https://clock.example/',settings:{disableJavaScriptEvaluation:true}});
const storage=installAsyncStorage(window);
const css=window.CSS;css.registerProperty=()=>{};Object.defineProperty(window,'CSS',{value:css});
Object.defineProperty(window,'AbortController',{value:globalThis.AbortController});
Object.defineProperty(window,'AbortSignal',{value:globalThis.AbortSignal});
window.Element.prototype.animate=()=>({finished:Promise.resolve(),cancel(){},finish(){},play(){},pause(){},effect:{getComputedTiming(){return {progress:1}}}});
window.__testTime=Date.parse('2026-09-18T12:00:00Z');
window.eval(`const RealDate=Date;window.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[window.__testTime]));}static now(){return window.__testTime;}};`);
let offline=false, userId=2, nextTripId=100, interruptStop=false;
const trips=new Map(), events=new Map(), tokens=new Map(), requests=[];
window.fetch=async(url,options={})=>{
    if(offline)throw new TypeError('Offline');
    const path=new URL(url,'https://clock.example/').pathname;
    const body=options.body?JSON.parse(options.body):{};
    requests.push({path,options,body});
    let data={};
    if(path.endsWith('/command-check/'))data={accepted:true};
    else if(path.endsWith('/users/'))data={csrfToken:'a'.repeat(64),user:{id:userId,username:'test'},tripStorageVersion:2};
    else if(path.endsWith('/trips/')&&options.method==='POST'){
        const id=tokens.get(body.clientToken)||nextTripId++;
        tokens.set(body.clientToken,id);
        if(!trips.has(id))trips.set(id,{...body,id,userId});
        data={tripId:id};
    }else if(path.endsWith('/trips/')&&options.method==='PATCH'){
        if(body.action==='stop'&&interruptStop){interruptStop=false;throw new TypeError('Lost stop response');}
        Object.assign(trips.get(body.tripId),body);
        data={tripId:body.tripId};
    }else if(path.endsWith('/trip-events/')&&options.method==='POST'){
        if(!events.has(body.clientToken))events.set(body.clientToken,{...body,id:events.size+1});
        data={eventId:events.get(body.clientToken).id};
    }else if(path.endsWith('/trip-editor/')&&options.method==='POST'){
        assert.equal(body.operation,'delete-trip');trips.delete(body.tripId);data={tripId:body.tripId,deleted:true};
    }else if(path.endsWith('/trip-editor/')){
        data={tripId:Number(new URL(url,'https://clock.example/').searchParams.get('tripId')),revision:'test-revision'};
    }else if(path.endsWith('/trips/'))data={trips:[...trips.values()]};
    return {ok:true,status:200,json:async()=>data,text:async()=>JSON.stringify(data),clone(){return this;}};
};
for(const name of ['TemporalFormat','TripAggregates','RingContainer','TimeRangeModel', 'TimeRangeElement','ClockTimer'])window.eval(fs.readFileSync(new URL('../'+name+'.js',import.meta.url),'utf8'));
const storageKey='test.completedTrips';
function clock(){const c=window.document.createElement('clock-timer');c.setAttribute('offline-trip-storage-key',storageKey);window.document.body.append(c);return c;}
let c=clock();await c.connect('test','test');
async function complete(standard,minutes){
    const prepared=await c.prepareTrip();
    await c.start({standardTimeMilliseconds:standard});
    window.__testTime+=minutes*60000;
    await c.stop();
    const result=await c.resetCompletedTrip();
    assert.equal(result.synced,false);
    assert.equal(c.status,'ready');
    assert.equal(c.currentTripId,undefined);
}
offline=true;
await complete(1200000,8);
await complete(1800000,12);
let queue=await storage.getItem(storageKey);
assert.equal(queue.length,2);
assert.equal(c.hasPendingTripChanges,true,'durably buffered trips still need background upload');
assert.equal(c.hasTemporaryTripChanges,false,'a durable queue does not need the keep-page-open warning');
assert.equal(c.getLocalTripLog().length,2);
const localTotals=c.calculateOfflineTripTotals(c.getLocalTripLog(),'2026-09-18T00:00:00Z','2026-09-19T00:00:00Z');
assert.equal(localTotals.standardTimeMilliseconds,3000000);
assert.equal(localTotals.actualTimeMilliseconds,1200000);
assert.equal(localTotals.tripCount,2);
assert.notEqual(queue[0].payload.clientToken,queue[1].payload.clientToken);
assert.deepEqual(queue.map(t=>t.events.map(e=>e.event)),[['trip.started','trip.stopped'],['trip.started','trip.stopped']]);
console.log('PASS two trips complete offline, clear independently, and buffer separate identities and events');

const editable=c.getLocalTripLog()[0];
const editorState=await c.tripEditorRequest(editable.id);
await c.tripEditorRequest(editable.id,{operation:'settings',revision:editorState.revision,
    settings:{...editorState.settings,standardTimeMilliseconds:1500000,nonProduction:true}});
await c.tripEditorRequest(editable.id,{operation:'entries',revision:editorState.revision,changes:[
    {operation:'add-entry',entry:{start:'2026-09-18T12:02:00.000Z',end:'2026-09-18T12:03:00.000Z',type:'break',length:60000}}
]});
const edited=c.getLocalTripLog().find(t=>String(t.id)===String(editable.id));
assert.equal(edited.standardTimeMilliseconds,1500000);
assert.equal(edited.nonProduction,true);
assert(edited.events.some(event=>event.event==='interval.started'));
assert.equal((await storage.getItem(storageKey))[0].payload.standardTimeMilliseconds,1500000);
console.log('PASS buffered trips retain settings and entry edits while offline');
await c.tripEditorRequest(editable.id,{operation:'editor',changes:[{operation:'add-entry',entry:{start:'2026-09-18T12:04:00.000Z',end:'2026-09-18T12:05:00.000Z',type:'down',approvalState:'approved',approvedTime:90000}}]});
const bufferedDown=(await c.tripEditorRequest(editable.id)).events.find(e=>e.event==='interval.started'&&e.value.type==='down');
const toggleDownEntry={eventId:bufferedDown.id,intervalKey:bufferedDown.value.intervalKey,start:'2026-09-18T12:04:00.000Z',end:'2026-09-18T12:05:00.000Z',type:'down',approvalState:'pending',approvedTime:null,retainedApprovedTime:90000};
await c.tripEditorRequest(editable.id,{operation:'editor',changes:[{operation:'entry',entry:toggleDownEntry}]});
const retainedDown=(await c.tripEditorRequest(editable.id)).events.find(e=>e.event==='interval.started'&&e.value.type==='down');
assert.equal(retainedDown.value.retainedApprovedTime,90000);assert.equal(retainedDown.value.approvedTime,null);assert.equal(retainedDown.value.approvalState,'pending');
const storedDown=(await storage.getItem(storageKey))[0].events.find(e=>e.event==='interval.started'&&e.value.type==='down');assert.equal(storedDown.value.retainedApprovedTime,90000,'hidden approval survives durable offline queue');
await c.tripEditorRequest(editable.id,{operation:'editor',changes:[{operation:'entry',entry:{...toggleDownEntry,approvalState:'approved',approvedTime:90000}}]});
assert.equal((await c.tripEditorRequest(editable.id)).events.find(e=>e.event==='interval.started'&&e.value.type==='down').value.approvedTime,90000);
await c.tripEditorRequest(editable.id,{operation:'editor',changes:[{operation:'delete-entry',entry:{eventId:retainedDown.id,intervalKey:retainedDown.value.intervalKey}}]});
console.log('PASS buffered Down toggle retains hidden approval through persistence and restores it independently of Pending');
const offlineBefore=JSON.stringify(await storage.getItem(storageKey)),batchSettings=(await c.tripEditorRequest(editable.id)).settings;
const batch={operation:'editor',settings:{...batchSettings,standardTimeMilliseconds:1800000},changes:[]};
const preview=await c.tripEditorRequest(editable.id,{...batch,operation:'editor-preview'});
assert.equal(preview.trip.standardTimeMilliseconds,1800000);assert.equal(JSON.stringify(await storage.getItem(storageKey)),offlineBefore,'preview never writes buffered storage');
assert.equal(c.getLocalTripLog().find(t=>String(t.id)===String(editable.id)).standardTimeMilliseconds,1500000,'preview does not alter live buffered rows');
await c.tripEditorRequest(editable.id,batch);assert.equal(c.getLocalTripLog().find(t=>String(t.id)===String(editable.id)).standardTimeMilliseconds,1800000);
const validOffline=JSON.stringify(await storage.getItem(storageKey));
await assert.rejects(()=>c.tripEditorRequest(editable.id,{...batch,changes:[{operation:'add-entry',entry:{type:'down',start:'2026-09-18T12:02:10Z',end:'2026-09-18T12:02:20Z'}}]}),/overlap/);
assert.equal(JSON.stringify(await storage.getItem(storageKey)),validOffline,'rejected batch leaves stored queue unchanged');
console.log('PASS atomic offline editor Save, read-only preview and invalid-batch rollback');

const beforeRebase=(await storage.getItem(storageKey))[0],startedBefore=beforeRebase.events.find(e=>e.event==='trip.started'),stoppedBefore=beforeRebase.events.find(e=>e.event==='trip.stopped');
const originalSchedule=beforeRebase.payload.scheduledStartTime,creationInstant=new Date(Date.parse(startedBefore.scheduledStartTime||originalSchedule)+startedBefore.value.creationOffsetMilliseconds).toISOString();
const adjustedSchedule=new Date(Date.parse(originalSchedule)+3600000).toISOString();
const shiftSettings=(await c.tripEditorRequest(editable.id)).settings;
await c.tripEditorRequest(editable.id,{operation:'settings',settings:{...shiftSettings,instants:{creationTime:creationInstant,startTime:startedBefore.timestamp,scheduledStart:adjustedSchedule}}});
const rebased=(await storage.getItem(storageKey))[0];assert.equal(rebased.payload.scheduledStartTime,adjustedSchedule);assert.equal(rebased.payload.startTime,startedBefore.timestamp);assert.equal(rebased.events.find(e=>e.event==='trip.stopped').timestamp,stoppedBefore.timestamp);assert.equal(rebased.events.find(e=>e.event==='trip.started').value.startOffsetMilliseconds,Date.parse(startedBefore.timestamp)-Date.parse(adjustedSchedule));
await c.tripEditorRequest(editable.id,{operation:'settings',settings:{...shiftSettings,instants:{creationTime:creationInstant,startTime:startedBefore.timestamp,scheduledStart:originalSchedule}}});
console.log('PASS offline scheduled-start rebase preserves actual event instants and exact canonical offsets');

const removed=c.getLocalTripLog()[1];
await c.tripEditorRequest(removed.id,{operation:'delete-trip',revision:'offline'});
assert.equal(c.getLocalTripLog().length,1);
assert.equal((await storage.getItem(storageKey)).length,2);
assert.equal((await storage.getItem(storageKey))[1].deleted,true);
console.log('PASS deleting an offline trip keeps a hidden tombstone transaction');

// Simulate the pre-offset local queue before reconnecting to the new API.
const legacyQueue=await storage.getItem(storageKey);
for(const trip of legacyQueue){delete trip.payload.scheduledStartTime;for(const event of trip.events){delete event.scheduledStartTime;if(event.event==='trip.started'){delete event.value.timelineVersion;for(const key of Object.keys(event.value))if(key.endsWith('OffsetMilliseconds'))delete event.value[key];}}}
await storage.setItem(storageKey,legacyQueue);
c.remove();c=clock();
assert.equal(c.status,'ready');
await storage.flush();
assert.equal(c.getLocalTripLog().length,1);
offline=false;userId=3;await c.connect('other','test');
assert.equal(trips.size,0);
assert.equal((await storage.getItem(storageKey)).length,2);
console.log('PASS refreshed clock restores the queue and never uploads it to a different account');

userId=2;interruptStop=true;
await assert.rejects(()=>c.connect('test','test'));
assert.equal(events.size,2);
assert.equal((await storage.getItem(storageKey)).length,2);
// Refresh again after the stop event was accepted but the timing PATCH failed.
c.remove();c=clock();await c.connect('test','test');
assert.equal(trips.size,1);
assert.equal(events.size,6);
assert.equal((await storage.getItem(storageKey)).length,0);
assert.deepEqual([...trips.values()].map(t=>[t.standardTimeMilliseconds,t.countedTimeMilliseconds]),[[1800000,420000]]);
for(const trip of trips.values()){
    const tripEvents=[...events.values()].filter(e=>e.tripId===trip.id);
    assert.equal(tripEvents.filter(e=>e.event==='trip.started').length,1);
    assert.equal(tripEvents.filter(e=>e.event==='trip.stopped').length,1);
}
await c.connect('test','test');
assert.equal(events.size,6);
assert.equal(trips.size,1);
assert.equal(requests.filter(r=>r.options.method==='DELETE').length,0);
assert(requests.filter(r=>r.path.endsWith('/trip-events/')&&r.options.method==='POST').every(r=>Number.isSafeInteger(r.body.offsetMilliseconds)&&!('timestamp' in r.body)),'legacy queues upgrade to exact canonical transport');
console.log('PASS reconnect after interrupted completion uploads both trips once with original timing and no DELETE');

// A new active trip must not acquire any events from the completed queue.
offline=true;await complete(2400000,16);
const prepared=await c.prepareTrip();
await c.start({standardTimeMilliseconds:3000000});
assert.notEqual(c.status,'ready');
offline=false;await c.connect('test','test');
assert.equal(trips.size,3);
assert.equal(events.size,9);
const activeId=c.currentTripId;
assert.equal([...events.values()].filter(e=>e.tripId===activeId).length,1);
assert.equal([...events.values()].filter(e=>e.tripId===activeId)[0].event,'trip.started');
assert.equal((await storage.getItem(storageKey)).length,0);
console.log('PASS reconnect drains completed trips while preserving a separate running trip');
// A full disk cannot strand a completed trip or block uploads after reconnect.
offline=true;storage.fail=true;window.__testTime+=120000;
await c.stop();await c.resetCompletedTrip();
assert.equal(c.status,'ready');assert.equal(c.hasTemporaryTripChanges,true);
await c.prepareTrip();await c.start({standardTimeMilliseconds:1800000});
assert.equal(c.temporaryTripAction.previousTripUnsaved,true);
const countsBeforeRecovery={trips:trips.size,events:events.size};
storage.fail=false;assert.equal(await c.resumeConnection(),false);
assert.equal((await storage.getItem(storageKey)).length,1,'free disk space checkpoints completed work even while the network stays offline');
storage.fail=true;
offline=false;await c.connect('test','test');
assert.equal(c.hasTemporaryTripChanges,false,'server acknowledgements remove the warning even while the disk remains full');
assert.equal(trips.size,countsBeforeRecovery.trips+1,'the next trip gets a separate server identity');
assert.equal(events.size,countsBeforeRecovery.events+2,'old stop and new start upload exactly once');
await c.retryTemporaryTripChanges();assert.equal(events.size,countsBeforeRecovery.events+2);
storage.fail=false;
console.log('PASS memory-only completion, immediate next trip, upload despite full disk, distinct identities and idempotent retry');
offline=true;window.__testTime+=60000;await c.stop();await c.resetCompletedTrip();
const unreadQueue=await storage.getItem(storageKey);assert.equal(unreadQueue.length,1);
c.remove();let readBlocked=true;const readStorage=storage.getItem.bind(storage);
storage.getItem=async key=>{if(readBlocked)throw Object.assign(new Error('Full disk opening database'),{name:'QuotaExceededError'});return readStorage(key);};
storage.fail=true;offline=false;c=clock();await c.connect('test','test');
assert.equal(c.networkStatus,'online');assert.equal(c.hasUnreadTripRecovery,true);
await c.start({standardTimeMilliseconds:1200000});window.__testTime+=60000;await c.stop();await c.resetCompletedTrip();
assert.deepEqual(storage.peek(storageKey),unreadQueue,'online actions never overwrite an unreadable pre-existing recovery queue');
const beforeUnreadRecovery=trips.size;readBlocked=false;storage.fail=false;
await c.retryTemporaryTripChanges();assert.equal(c.hasUnreadTripRecovery,false);
assert.equal(trips.size,beforeUnreadRecovery,'the saved trip keeps its original server identity');
assert.equal((await readStorage(storageKey)).length,0,'recovered queue is uploaded and removed once');
console.log('PASS unreadable recovery queue cannot prevent online login/start/end or be overwritten, and recovers without reload');
offline=true;try{await c.calculateTripTotals('2026-09-18T00:00:00Z','2026-09-19T00:00:00Z');}catch{}
offline=false;let releaseSession,sessionCalls=0;const originalFetch=window.fetch;
window.fetch=async(url,options={})=>{
 if(new URL(url,'https://clock.example').pathname.endsWith('/users/')&&(!options.method||options.method==='GET')){sessionCalls++;await new Promise(resolve=>releaseSession=resolve);}
 return originalFetch(url,options);
};
const pendingResume=c.resumeConnection({sync:false}),sameResume=c.resumeConnection({sync:false});
await new Promise(setImmediate);assert.equal(sessionCalls,1,'concurrent reconnects share one session probe');
await c.disconnect();releaseSession();assert.deepEqual(await Promise.all([pendingResume,sameResume]),[false,false]);
assert.equal(c.connected,false,'a late session response cannot undo explicit logout');
window.fetch=originalFetch;await c.connect('test','test');assert.equal(c.networkStatus,'online');
console.log('PASS overlapping reconnects coalesce and stale session replies cannot relogin after logout');
offline=true;try{await c.calculateTripTotals('2026-09-18T00:00:00Z','2026-09-19T00:00:00Z');}catch{}
offline=false;const normalTimeout=window.setTimeout;
window.setTimeout=(fn,ms,...args)=>normalTimeout.call(window,fn,ms===15000?20:ms,...args);
window.fetch=(url,options={})=>new URL(url,'https://clock.example').pathname.endsWith('/users/')
 ? new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}))
 : originalFetch(url,options);
assert.equal(await c.resumeConnection(),false,'unresponsive session probe has a deadline');
assert.equal(c.networkStatus,'offline');assert.equal(c.authenticationRequired,false,'timeout is not evidence of expired credentials');
window.fetch=originalFetch;window.setTimeout=normalTimeout;
assert.equal(await c.resumeConnection(),true,'a timed-out attempt does not poison the next retry');
console.log('PASS bounded session probes time out without asking for login and can retry successfully');
offline=true;try{await c.calculateTripTotals('2026-09-18T00:00:00Z','2026-09-19T00:00:00Z');}catch{}
offline=false;userId=999;assert.equal(await c.resumeConnection(),false,'a different cookie identity cannot silently take over the old account');
assert.equal(c.networkStatus,'online');assert.equal(c.authenticationRequired,true);
userId=2;await c.connect('test','test');assert.equal(c.authenticationRequired,false);
console.log('PASS automatic session recovery rejects an account identity change while retaining connectivity');
window.fetch=async()=>{throw Object.assign(new Error('Local storage quota exceeded'),{name:'QuotaExceededError'});};
await assert.rejects(c.calculateTripTotals('2026-09-18T00:00:00Z','2026-09-19T00:00:00Z'),{name:'QuotaExceededError'});
assert.equal(c.networkStatus,'online','a local resource exception cannot become a transport outage');window.fetch=originalFetch;
window.happyDOM.abort();
