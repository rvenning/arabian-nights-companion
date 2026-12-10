// @vitest-environment jsdom
import {expect,it} from 'vitest';
import {render} from 'preact';
import {act} from 'preact/test-utils';
import {dataset} from '../../src/engine/data';
import {store} from '../../src/app/store';
import {NO_CONDITIONS,type Player} from '../../src/engine/types';
import {Encounter} from '../../src/ui/screens/Encounter';
import type {EncounterDraft} from '../../src/engine/wizard';
it('scans the actual pre-choice chart DOM at all 1380 entries, including attributes',()=>{
 const ps:Player[]=['a','b'].map((id,i)=>({id,name:id,character:i?'aladdin':'sindbad',skills:{},conditions:{...NO_CONDITIONS},destiny:0,startingSex:'male',skipNextTurn:false}));
 const root=document.createElement('div');document.body.append(root);store.startGame(ps);
 let count=0;const issues:string[]=[];
 function scan(d:EncounterDraft,values:(number|null)[],label:string){
 act(()=>{store.beginEncounter(d);render(<Encounter/>,root);});
 const text=[root.textContent??''];
 for(const el of root.querySelectorAll('*'))for(const attr of el.attributes){
 // Decorative SVG paths and sizing are geometry. Retain accessibility attributes on SVG too.
 if(el.namespaceURI?.endsWith('/svg')&&['d','viewBox','viewbox','transform','x','y','cx','cy','r','points','width','height'].includes(attr.name))continue;
 text.push(attr.value);}
 const nums=new Set((text.join(' ').match(/\b\d+\b/g)??[]).map(Number));
 const hits=values.filter((n):n is number=>n!==null&&nums.has(n));if(hits.length)issues.push(label+' '+hits.join(','));
 }
 for(const chart of dataset.charts){const source={kind:'chart' as const,chart:chart.id};
 const all=chart.rows.flatMap(r=>dataset.matrices.find(m=>m.id===r.matrix)!.rows.find(x=>x.adjective===r.adjective)!.cells);
 scan({source},all,'chart roll '+chart.id);scan({source,fated:true},all,'Fated picker '+chart.id);
 for(const r of chart.rows){const m=dataset.matrices.find(m=>m.id===r.matrix)!,row=m.rows.find(x=>x.adjective===r.adjective)!;
 scan({source,fated:true,fatedEntry:r.roll,...((chart.characterNouns?.length??0)>1?{noun:chart.characterNouns![0]!}:{})},row.cells,chart.id+'/'+r.roll);expect(root.querySelector('[data-testid="subject"]')?.textContent).toContain(r.adjective);count++;}
 }
 for(const source of [{kind:'loveStruck'},{kind:'pursued'},{kind:'imprisoned'}] as const){
 const matrices=source.kind==='loveStruck'?['L','A']:source.kind==='pursued'?['H']:['K'];
 scan({source},dataset.matrices.filter(m=>matrices.includes(m.id)).flatMap(m=>m.rows.flatMap(r=>r.cells)),source.kind);
 }
 act(()=>render(null,root));root.remove();expect(count).toBe(1380);expect(issues).toEqual([]);
},120000);
