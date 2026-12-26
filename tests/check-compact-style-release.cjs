const assert=require('node:assert/strict'),{check}=require('../scripts/check-compact-style-release.cjs');
check(['CompactHeader.css']);
check(['CompactHeader.css','tests/next-goal-background-browser.cjs','.github/workflows/deploy-lightsail.yml']);
for(const file of ['app.js','ClockTimer.js','CompactHeader.js','api/trips/index.php','api/audio/christmas.json','styles/default/app.css','tests/order-filler-master-fixture.cjs']){
 assert.throws(()=>check(['CompactHeader.css',file]),/unrelated/);
}
assert.throws(()=>check(['tests/next-goal-background-browser.cjs']),/must change/);
console.log('PASS focused style guard accepts header CSS and rejects model, API, audio, shared CSS and fixture changes');
