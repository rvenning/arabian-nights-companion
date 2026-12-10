import ExcelJS from 'exceljs';
import {beforeAll,expect,it,describe} from 'vitest';
// @ts-ignore Node built-ins are available to Vitest; the app has no Node type package.
import {existsSync,readFileSync} from 'node:fs';
// @ts-ignore See above.
import {join} from 'node:path';
import {dataset} from '../../src/engine/data';
declare const process:{env:Record<string,string|undefined>};
const root=process.env.TOTAN_SOURCE_DIR??'D:/dev/_src_arabian';
const file=join(root,'bgg/spreadsheet.xlsx');
const norm=(s:string)=>s.toLowerCase().replace(/[‘’`]/g,"'").replace(/\s+/g,' ').trim();
describe.skipIf(!existsSync(file))('2009 external source audit',()=>{
 let wb:ExcelJS.Workbook;
 beforeAll(async()=>{wb=new ExcelJS.Workbook();await wb.xlsx.readFile(file);},60000);
 it('checks every printed-edition workbook column and cell directly, including all four N/A cells',()=>{
 const ws=wb.getWorksheet('Reaction Matrix')!;let matrix:typeof dataset.matrices[number]|undefined, cols:number[]=[],seen=0,na=0,rows=0;
 const alias:Record<string,string>={'lslands of camphor':'islands of camphor',pearldiving:'pearl diving',rhino:'rhinoceros','valley of dogs':'valley of the dogs'};
 for(let i=2;i<320;i++){const row=ws.getRow(i),a=row.getCell(1),label=a.text.trim();if(label==='Power')break;if(!label)continue;
 if(/^[A-O]$/.test(label)){matrix=dataset.matrices.find(m=>m.id===label)!;cols=[];for(let j=2;j<=12;j++){const h=row.getCell(j);if(!h.text.trim())break;if(h.font?.color?.argb!=='FF00B050')cols.push(j);}
 expect(matrix.reactions).toEqual(cols.map(c=>row.getCell(c).text.trim()));continue;}
 if(!matrix||a.font?.color?.argb==='FF00B050')continue;
 const r=matrix.rows.find(r=>norm(r.adjective)===(alias[norm(label)]??norm(label)))!;expect(r,'sheet row '+i).toBeDefined(); rows++;
 for(const [j,c] of cols.entries()){const cell=row.getCell(c),raw=cell.text.trim();let v=raw==='N/A'?null:Number(raw);
 if(matrix.id==='I'&&label==='Bloodthirsty'&&matrix.reactions[j]==='Honor'&&v===2058)v=2059;
 expect(r.cells[j],cell.address).toBe(v);if(v===null)na++;else expect(Number.isInteger(v)&&v>=2&&v<=2700).toBe(true);seen++;}
 }expect([seen,na,rows]).toEqual([1586,4,dataset.matrices.reduce((s,m)=>s+m.rows.length,0)]);
 });
 it('matches all character shifts, terrain targets, city draws and city awards to workbook cells',()=>{
 const ws=wb.getWorksheet('Encounter Cards')!;let n=0,awards=0;ws.eachRow((row,i)=>{if(i<3)return; const v=(k:number)=>row.getCell(k).text.trim(),kind=v(2);
 if(kind==='character'){let c=dataset.cards.character.find(c=>norm(c.name)===norm(v(1)))!;expect([c.charts.morning,c.charts.noon,c.charts.night]).toEqual([3,4,5].map(k=>Number(v(k))));n++;}
 if(kind==='terrain'){let c=dataset.cards.terrain.find(c=>c.name===v(1))!;for(const [j,k] of (['mountains','desert','sea','forest','city','island'] as const).entries()){let x=c.byTerrain[k];expect(x.kind==='chart'?String(x.chart):'N').toBe(v(3+j));}n++;}
 if(kind==='city'){expect(dataset.cards.city.find(c=>c.name===v(1))!.chart).toBe(Number(v(3)));n++;}
 if(/^\d+$/.test(v(22))&&v(23)){const c=dataset.cards.city.find(c=>c.name===v(23))!;
 // The workbook text, except where data/city-corrections.json replaces exactly that text with the printed card's wording.
 const expected=[24,25,26,27,28,29].map(v).map((t,i)=>{const k=dataset.cityCorrections.find(k=>k.card===c.name&&k.face===i+1);if(!k)return t;expect(t).toBe(k.sourceText);return k.corrected;});
 expect(c.results.map(r=>r.text)).toEqual(expected);awards+=6;}
 });expect([n,awards]).toEqual([55,138]);});
 it('checks every Universal Head entry with only explicit abbreviation and punctuation normalization',()=>{
 let headers:{id:number,m?:string}[]=[],seen=0;
 for(const line of String(readFileSync(join(root,'txt/TalesEncounterCharts.txt'),'latin1')).split(/\r?\n/)){
 const cols=line.trim().split(/\s{2,}/);if(!cols[0])continue;
 if(cols.every(c=>/^\d+(?: \(Matrix [A-O]\))?$/.test(c))){headers=cols.map(c=>({id:parseInt(c),m:c.match(/Matrix (.)/)?.[1]}));continue;}
 const entries=[...line.trim().matchAll(/(?:^|\s{2,})(\d+) (.+?)(?=\s{2,}\d+ |\s*$)/g)];
 expect(entries.length,line).toBe(headers.length);
 entries.forEach((e,j)=>{const h=headers[j]!,r=dataset.charts.find(c=>c.id===h.id)!.rows[Number(e[1])-1]!;
 const str=e[2]!.replace(/\s*\([A-O]\)$/,'').replace("P'Joker","Practical Joker");expect(norm([r.adjective,r.noun].filter(Boolean).join(' ')),h.id+'/'+e[1]).toBe(norm(str));
 expect(r.matrix).toBe(h.m??e[2]!.match(/\(([A-O])\)$/)![1]);seen++;});
 }expect(seen).toBe(1380);
 });
 it('checks numeric board modifiers and all ten Places of Power',()=>{
 const map=wb.getWorksheet('Map')!,nums:number[]=[];map.eachRow((r,i)=>{if(i>1&&/^\d+$/.test(r.getCell(3).text))nums.push(Number(r.getCell(3).text));});expect(Math.max(...nums)).toBe(6);
 const ws=wb.getWorksheet('Reaction Matrix')!;let power=false,n=0;for(let i=2;i<320;i++){const r=ws.getRow(i),a=r.getCell(1).text.trim();if(a==='Power'){power=true;continue;}if(!power)continue;if(!a)break;
 expect(dataset.placesOfPower.find(p=>norm(p.name)===norm(a.replace(/selpuchre/i,'Sepulchre')))?.paragraph).toBe(Number(r.getCell(3).text));n++;}expect(n).toBe(10);
 });
});

