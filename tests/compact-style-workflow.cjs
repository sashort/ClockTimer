const assert=require('node:assert/strict'),fs=require('node:fs');
const workflow=fs.readFileSync('.github/workflows/deploy-lightsail.yml','utf8');
const deploy=workflow.split('\n  deploy:\n')[1];
const expression=deploy.split('\n').find(s=>s.includes('if: ${{ always()')).trim().slice(8,-3)
 .replace(/needs\.([\w-]+)\.result/g,(_,key)=>'needs['+JSON.stringify(key)+'].result');
const evaluate=(message,states,ref='refs/heads/web-speech-experiment')=>{
 const names=['compact-style','mobile-keyboard','home-scope','speech-tests','settings-browser','break-session-backend','server-speech-tests','wav-library'];
 const needs=Object.fromEntries(names.map(n=>[n,{result:states[n]||'skipped'}]));
 return new Function('always','github','needs','contains','return '+expression)(()=>true,{ref,event:{head_commit:{message}}},needs,(a,b)=>a.includes(b));
};
const full=Object.fromEntries(['mobile-keyboard','speech-tests','settings-browser','break-session-backend','server-speech-tests','wav-library'].map(k=>[k,'success']));
assert(evaluate('ordinary release',full),'ordinary release still requires all original gates');
for(const key of Object.keys(full))assert(!evaluate('ordinary release',{...full,[key]:'failure'}),'full gate retained: '+key);
assert(evaluate('[home-only]',{'mobile-keyboard':'success','home-scope':'success'}),'home release unchanged');
assert(evaluate('[compact-style-only]',{'compact-style':'success'}),'focused style may deploy after focused checks');
assert(!evaluate('[compact-style-only]',{'compact-style':'failure'}));
assert(!evaluate('[compact-style-only]',full),'other checks cannot substitute for CSS scope validation');
assert(!evaluate('[compact-style-only]',{'compact-style':'success'},'refs/heads/codex/test'));
const focused=workflow.split('\n  compact-style:\n')[1].split('\n  home-scope:\n')[0];
assert(focused.includes('node scripts/check-compact-style-release.cjs'));
assert(focused.includes('node tests/next-goal-background-browser.cjs'));
assert(focused.includes('node tests/compact-header-browser.cjs'));
assert(deploy.includes('NEXT_GOAL_STYLE_BASE_URL: https://wmof.sashort-apps.com/'));
assert(deploy.includes('LIVE_BUILD_RECEIPT'));
console.log('PASS focused style release selection, full/home gates, scoped checks and live receipt');
