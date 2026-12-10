import { expect, test } from '@playwright/test';
import { KEY, TRIO, seedGame, goToChart } from './helpers';
import type { Page } from '@playwright/test';
async function storm(p:Page, master=false) {
 await seedGame(p,[{...TRIO[0]!,destiny:9,skills:{Piety:master?'master':'talent'},conditions:{determined:true,respected:true}},...TRIO.slice(1)]);
 await goToChart(p,4); await p.getByTestId('gem-4').click(); await p.getByTestId('face-6').click();
}
test('reload and inspect player DOM through a fixed encounter', async({page:p})=>{
 await seedGame(p,[{...TRIO[0]!,destiny:9},...TRIO.slice(1)]);
 const click=(id:string)=>p.getByTestId(id).click();
 for(const [action,marker,hidden] of [['begin-encounter','tab-chart',true],['tab-chart','chart-pad',true]] as const){
  await click(action); await expect(p.getByTestId(marker)).toBeVisible(); if(action==='begin-encounter') await p.reload();
  if(hidden) expect(await p.locator('main').innerHTML()).not.toMatch(/\b(703|2171|701|2174|2183|713|2189|699)\b/);
 }
 await p.getByTestId('chart-pad').getByRole('button',{name:'4',exact:true}).click();
 for(const [action,marker,hidden] of [['chart-pad-go','gem-4',true],['gem-4','face-6',true],['face-6','subject',true],['reaction-Pray','destiny-plus',false],['destiny-plus','result-paragraph',false]] as const){
  await click(action); await p.reload(); await expect(p.getByTestId(marker)).toBeVisible();
  if(hidden) expect(await p.locator('main').innerHTML()).not.toMatch(/\b(703|2171|701|2174|2183|713|2189|699)\b/);
 }
 await expect(p.getByTestId('result-paragraph')).toHaveText('704');
});
test('history keeps base and award private until requested',async({page:p})=>{
 await storm(p); for(const id of ['reaction-Pray','destiny-plus','finish-encounter','open-history'])await p.getByTestId(id).click();
 expect(await p.getByTestId('history-list').innerText()).not.toMatch(/\b(703|704)\b/);
});
test('Reader can reload after marking a single Master paragraph',async({page:p})=>{
 await storm(p,true);for(const id of ['reaction-Pray','i-am-reader','mark-703','reader-done'])await p.getByTestId(id).click();
 await p.reload(); expect(await p.getByTestId('hand-back').count()).toBe(1);
});
test('city award survives reload without another die',async({page:p})=>{
 await seedGame(p,TRIO); await p.getByTestId('play-city').click(); await p.getByTestId('city-Bantus').click(); await p.getByTestId('face-2').click();
 const result=await p.getByTestId('city-result').innerText(); await p.reload(); expect(await p.getByTestId('city-result').allInnerTexts()).toEqual([result]);
});
test('changing an award clears its follow-up chain',async({page:p})=>{
 await storm(p);for(const id of ['reaction-Pray','destiny-plus','add-followup'])await p.getByTestId(id).click();
 for(const d of '1234')await p.getByTestId('follow-pad').getByRole('button',{name:d,exact:true}).click();
 for(const id of ['follow-pad-go','determined','reaction-Wait','destiny-minus','finish-encounter'])await p.getByTestId(id).click();
 const follows=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)!).events.at(-1).record.followUps,KEY); expect(follows).toEqual([]);
});
test('Respected and Determined together retire the reroll input',async({page:p})=>{
 await storm(p); for(const id of ['reaction-Pray','destiny-minus','respected','destiny-plus'])await p.getByTestId(id).click();
 expect(await p.getByTestId('destiny-plus').count()).toBe(0);
});
test('shared-chart noun survives rolling and still restricts Court',async({page:p})=>{
 await seedGame(p,TRIO);await goToChart(p,85);await p.getByRole('button',{name:'Prince',exact:true}).count();
 await p.getByRole('button',{name:'Prophet',exact:true}).click();await p.getByTestId('gem-0').click();await p.getByTestId('face-1').click();
 expect(await p.getByTestId('subject').innerText()).toContain('Prophet');await expect(p.getByTestId('reaction-Court')).toBeDisabled();
});
test('victory is unavailable to a Sex-Changed traveller',async({page:p})=>{
 await seedGame(p,[{...TRIO[0]!,conditions:{sexChanged:true}},...TRIO.slice(1)]);
 expect(await p.getByTestId('declare-victory').isEnabled()).toBe(false);
});
test('finished games cannot play another city card',async({page:p})=>{
 await seedGame(p,TRIO);await p.evaluate(k=>{const s=JSON.parse(localStorage.getItem(k)!);for(const [i,[type,playerId]] of [['victoryDeclared','p1'],['turnEnded','p1'],['turnEnded','p2'],['turnEnded','p3']].entries())s.events.push({type,playerId,id:'v'+i,at:i});localStorage.setItem(k,JSON.stringify(s));},KEY);
 await p.reload();await expect(p.getByTestId('end-turn')).toBeDisabled();expect(await p.getByTestId('play-city').isEnabled()).toBe(false);
});
test('Matrix Reference masks paragraph values in the DOM until requested',async({page:p})=>{
 await seedGame(p,TRIO);await p.getByTestId('open-reference').click();await p.getByTestId('ref-matrices').click();
 const table=p.locator('.matrix-table');expect(await table.innerHTML()).not.toMatch(/\b2237\b/);await p.getByTestId('show-numbers').click();expect(await table.innerText()).toMatch(/\b2237\b/);
});
test('keyboard focus stays in a confirmation dialog',async({page:p})=>{
 await seedGame(p,TRIO);await p.getByTestId('skip-turn').click();const dialog=p.getByRole('dialog');await dialog.getByRole('button').last().focus();
 await p.keyboard.press('Tab');expect(await dialog.evaluate(d=>d.contains(document.activeElement))).toBe(true);
});
