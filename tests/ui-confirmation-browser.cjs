const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
(async()=>{const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
try{for(const hosted of [false,true])for(const theme of ['default','halloween','christmas']){
 const p=await browser.newPage({viewport:{width:320,height:640}}),errors=[],native=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>{native.push(d.type());void d.dismiss();});
 await p.setContent(`<html data-seasonal-theme="${theme}"><style>${hosted?read('styles/default/app.css'):''}
${read('ConfirmationDialog.css')}
${read('styles/'+(theme==='default'?'halloween':theme)+'/index.css')}</style><body><button id="opener">Delete</button><dialog id="editor" class="app-dialog"><button id="edit">Edit</button></dialog></body></html>`);
 if(hosted){await p.addScriptTag({content:read('SharedModal.js')});await p.evaluate(()=>{document.body.append(document.createElement('shared-modal-host'));document.querySelector('#editor').showModal();});}
 await p.addScriptTag({content:read('UiDialogs.js')});
 const open=()=>p.evaluate(()=>{document.querySelector('#opener').focus();window.answer='waiting';window.confirmation=WMOFDialogs.confirm('Delete this trip? <b>literal</b>',{title:'Delete Trip',confirmText:'Delete',danger:true}).then(value=>{answer=value;});});
 await open();assert.equal(await p.locator('.ui-confirmation-dialog b').count(),0,'message is text, never HTML');
 assert.equal(await p.locator('.ui-confirmation-dialog button').first().evaluate(e=>document.activeElement===e),true,'Cancel gets initial focus');
 assert.equal(await p.evaluate(()=>WMOFDialogs.confirm('Another action?')),false,'parallel requests never reuse the current answer');
 await p.keyboard.press('Escape');await p.waitForFunction(()=>answer===false);assert.equal(await p.locator('.ui-confirmation-dialog').count(),0);
 await open();await p.locator('.ui-confirmation-dialog button').first().click();await p.waitForFunction(()=>answer===false);
 await open();const box=await p.locator('.ui-confirmation-dialog').boundingBox();assert(box.x>=0&&box.y>=0&&box.x+box.width<=320&&box.y+box.height<=640,JSON.stringify({theme,hosted,box}));
 await p.locator('.ui-confirmation-dialog .danger').click();await p.waitForFunction(()=>answer===true);
 await open();await p.keyboard.press('Enter');await p.waitForFunction(()=>answer===false,'Enter on initial focus cancels');
 assert.equal(await p.locator('.ui-confirmation-dialog').count(),0);if(hosted)assert.equal(await p.evaluate(()=>document.querySelector('#editor').open),true,'cancel/accept retains the underlying editor');
 assert.deepEqual(errors,[]);assert.deepEqual(native,[]);await p.close();
}console.log('PASS themed mobile confirmations: hosted/standalone, explicit accept, Cancel/Escape/Enter, no native dialog, literal text and duplicate-action protection');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
