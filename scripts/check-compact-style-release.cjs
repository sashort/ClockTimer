const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),fs=require('node:fs');
const allowed=new Set(['CompactHeader.css','tests/next-goal-background-browser.cjs','tests/check-compact-style-release.cjs','scripts/check-compact-style-release.cjs','.github/workflows/next-goal-background.yml','.github/workflows/deploy-lightsail.yml','.github/workflows/order-filler-master-tests.yml','tests/compact-style-workflow.cjs']);
function check(paths){
 assert(paths.includes('CompactHeader.css'),'A focused style release must change CompactHeader.css');
 assert(paths.every(p=>allowed.has(p)),'Focused style release contains unrelated files: '+paths.filter(p=>!allowed.has(p)).join(', '));
}
module.exports={check};
if(require.main===module)(async()=>{
 const response=await fetch('https://wmof.sashort-apps.com/build-version.json?style-scope='+Date.now(),{cache:'no-store'});
 if(!response.ok)throw Error('Cannot verify the live baseline');
 const live=await response.json();assert.match(live.commit,/^[a-f0-9]{40}$/);
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
 git('merge-base','--is-ancestor',live.commit,'HEAD');
 const paths=git('diff','--name-only',live.commit,'HEAD').split('\n').filter(Boolean);check(paths);
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'baseline='+live.commit+'\n');
 console.log('PASS focused Compact Header CSS scope against '+live.version+': '+paths.join(', '));
})().catch(e=>{console.error(e);process.exit(1);});
