import fs from 'node:fs';import assert from 'node:assert/strict';import vm from 'node:vm';
import {englishLanguage} from './announcement-language-fixture.mjs';
const language=await englishLanguage(),app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
let enabled=true;
const context=vm.createContext({announcementText:language.text,consumeAnnouncementAction:()=>({perform:enabled}),formatGoalFailureDuration:String});
vm.runInContext(app.slice(app.indexOf('    function tripTimingSpeech('),app.indexOf('    function formatSpokenPercent('))+'\nglobalThis.timing=tripTimingSpeech;',context);
for(const [kind,label] of [['break','Break'],['short','Short break']]) {
 assert.deepEqual(Array.from(context.timing({breakType:kind,breakOnly:false,timeDifferenceMilliseconds:0},'trip-resumed-automatically')),[label+' ended. Trip automatically resumed.','']);
 assert.deepEqual(Array.from(context.timing({breakType:kind,breakOnly:true,timeDifferenceMilliseconds:0},'trip-resumed-automatically')),[label+' ended.','']);
}
enabled=false;assert.deepEqual(Array.from(context.timing({breakType:'break',timeDifferenceMilliseconds:0},'trip-resumed-automatically')),['','']);
console.log('PASS exact automatic-resume wording, selected break type, standalone wording and Summary master gating');
