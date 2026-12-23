const {execFileSync}=require('node:child_process');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const pages=new Set(['order-filler.html','drop-in.html','settings.html','graphical-settings.html']);
const direct=new Set(['HomeKeyboard.js','HomeKeyboard.css','index.html','main.css','main.js',
 'templates/pages/index/body.html','templates/pages/index/head.html','templates/pages/index/scripts.html',
 'docs/mobile-keyboard.md','tests/home-keyboard.mjs','tests/home-keyboard-browser.cjs',
 'scripts/check-home-release.cjs','.github/workflows/mobile-keyboard.yml',
 '.github/workflows/deploy-lightsail.yml','.github/workflows/order-filler-master-tests.yml',
 '.github/workflows/order-filler-value-tests.yml']);
function check(path,before,after){
 if(direct.has(path))return;
 if(pages.has(path)){
  const strip=value=>{const matches=value.match(/<script type="application\/json" id="language-pack">[\s\S]*?<\/script>/g)||[];if(matches.length!==1)throw Error('Missing language pack '+path);return value.replace(matches[0],'');};
  if(strip(before)!==strip(after))throw Error('Home release changes another page layout: '+path);
  return;
 }
 if(path==='lang/en-US/ui-text.json'||path==='lang/en-US/associations.json'){
  const a=JSON.parse(before),b=JSON.parse(after),key=path.endsWith('ui-text.json')?'texts':'elements';
  for(const name of Object.keys(a))if(name!==key&&!same(a[name],b[name]))throw Error('Home release changes shared language configuration');
  for(const [id,value]of Object.entries(a[key]))if(!same(value,b[key][id]))throw Error('Home release changes existing language entry '+id);
  for(const id of Object.keys(b[key]))if(!a[key][id]&&!id.startsWith('f1200001-'))throw Error('Unexpected new language entry '+id);
  return;
 }
 throw Error('Not an isolated home release: '+path);
}
module.exports={check};
if(require.main===module)(async()=>{
 const response=await fetch('https://wmof.sashort-apps.com/build-version.json?scope='+Date.now(),{headers:{'Cache-Control':'no-cache'}});
 if(!response.ok)throw Error('Cannot determine deployed baseline');
 const build=await response.json();if(!/^[a-f0-9]{40}$/.test(build.commit))throw Error('Invalid deployed commit');
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
 git('cat-file','-e',build.commit+'^{commit}');
 const paths=git('diff','--name-only',build.commit,'HEAD').trim().split('\n').filter(Boolean);
 if(!paths.length)throw Error('No release changes');
 for(const path of paths){
  let before='';try{before=git('show',build.commit+':'+path);}catch(error){if(!direct.has(path))throw error;}
  check(path,before,git('show','HEAD:'+path));
 }
 console.log('PASS isolated home release against '+build.version+': '+paths.length+' files; existing timer/audio/server source unchanged');
})().catch(error=>{console.error(error);process.exitCode=1;});
