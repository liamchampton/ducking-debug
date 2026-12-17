import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/');await page.locator('summary').first().click();await page.locator('#webhook').fill('https://mock.example/webhook');});
test('90 second timeout and spinner; no retry',async({page})=>{
 await page.clock.install();let count=0;
 await page.route('https://mock.example/webhook',()=>{count++;});
 await page.locator('#lint').click();await expect(page.locator('#spinner')).toBeVisible();
 await page.clock.fastForward(90001);
 await expect(page.locator('#notice')).toContainText('Request timed out');
 await expect(page.locator('#spinner')).toBeHidden();expect(count).toBe(1);
});
test('network failure and invalid JSON',async({page})=>{
 await page.route('https://mock.example/webhook',r=>r.abort('failed'));
 await page.locator('#lint').click();await expect(page.locator('#notice')).toContainText('Could not reach n8n');
 await page.unroute('https://mock.example/webhook');
 await page.route('https://mock.example/webhook',r=>r.fulfill({contentType:'application/json',body:'not json'}));
 await page.locator('#lint').click();await expect(page.locator('#remote')).toBeHidden();await expect(page.locator('#notice')).not.toContainText('Sending');
});
test('AI error, blocked fix and unsafe strings rendered as text',async({page})=>{
 await page.route('https://mock.example/webhook',r=>r.fulfill({json:{preflightStatus:'Blocked',checks:[],aiStatus:'error',aiError:'Model unavailable',scores:null,overallGrade:null,summary:null,findings:[],workflowCandidates:[],changes:['<img src=x onerror=alert(1)>'],fixedSkillMd:'draft',fixedPreflight:{preflightStatus:'Blocked',checks:[{severity:'blocked',message:'Missing YAML'}]}}}));
 await page.locator('#lint').click();await expect(page.locator('#ai-state')).toContainText('Model unavailable');await expect(page.locator('#fixed-status')).toContainText('Blocked');await expect(page.locator('#changes img')).toHaveCount(0);await expect(page.locator('.score')).toHaveCount(0);
});
