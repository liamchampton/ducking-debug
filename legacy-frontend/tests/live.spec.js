import {test,expect} from '@playwright/test';
import fs from 'node:fs';
import {presets} from '../presets.js';
const enabled=process.env.LIVE_TEST==='1';
test.describe('live n8n from Chromium localhost origin',()=>{
 test.skip(!enabled,'Explicit opt-in: sends public test inputs to live AI backend.');
 test.describe.configure({mode:'serial'});
 for(const [name,payload,status] of [
 ['clean',{content:presets[0].content},'Passed'],
 ['warning',{content:presets[1].content},'Warning'],
 ['broken',{content:presets[3].content},'Blocked'],
 ['bloated',{content:presets[2].content},'Passed'],
 ['github-folder',{githubUrl:'https://github.com/anthropics/skills/tree/main/skills/pdf'},null],
 ['github-404',{githubUrl:'https://github.com/anthropics/skills/blob/main/does-not-exist-for-linter-test/SKILL.md'},'Blocked']
 ]) test(name,async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 const pending=page.waitForResponse(r=>r.url().includes('/webhook/lint-skill')&&r.request().method()==='POST');
 if(payload.githubUrl){await page.locator('#github').fill(payload.githubUrl);await page.locator('#load').click();}
 else{await page.locator('#editor').fill(payload.content);await page.locator('#lint').click();}
 const response=await pending;const data=await response.json();
 fs.mkdirSync('test-results/live',{recursive:true});fs.writeFileSync('test-results/live/'+name+'.json',JSON.stringify(data,null,2));
 expect(response.status()).toBe(200);expect(response.headers()['access-control-allow-origin']).toBe('*');
 await expect(page.locator('#remote')).toBeVisible({timeout:10000});
 await expect(page.locator('#remote-status')).toHaveText(data.preflightStatus);
 if(status)expect(data.preflightStatus).toBe(status);
 await expect(page.locator('#ai-state')).toContainText(data.aiStatus);
 if(payload.githubUrl)await expect(page.locator('#editor')).toHaveValue(data.content);
 if(data.scores)await expect(page.locator('.score')).toHaveCount(4);
 if(data.fixedSkillMd)await expect(page.locator('#fixed')).toHaveText(data.fixedSkillMd);
 await expect(page.locator('#spinner')).toBeHidden();
 if(name==='clean')await page.screenshot({path:'test-results/live-clean.png',fullPage:true});
 });
});
