import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {createServer} from './server.mjs';
const server=createServer();await new Promise(r=>server.listen(18081,'127.0.0.1',r));
let browser;try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const page=await browser.newPage();const errors=[],external=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith('http://127.0.0.1:18081/'))external.push(r.url());});
 await page.goto('http://127.0.0.1:18081/');await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Local-only'));
 assert.equal(await page.locator('#lint').isDisabled(),true);assert.equal(await page.locator('#load').isDisabled(),true);assert.equal(await page.locator('#webhook').count(),0);
 assert.equal(await page.locator('#presets button').count(),4);
 await page.locator('#editor').fill('missing frontmatter');await page.waitForFunction(()=>document.querySelector('#status').textContent==='Blocked');
 await page.locator('#presets button').first().click();assert.equal(await page.locator('#status').textContent(),'Passed');
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.screenshot({path:'local-preview.png',fullPage:true});assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('Browser PASS: local mode, buttons disabled, settings removed, four presets, editing, mobile layout, no external requests or JS errors.');
}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
