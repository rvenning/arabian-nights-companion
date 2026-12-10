import {it,expect} from 'vitest';
import {dataset} from '../../src/engine/data';
import {fold,currentPlayerId,makeEvent,undoLast,type GameEvent} from '../../src/engine/game';
import {setInputs,evaluate,type EncounterDraft} from '../../src/engine/wizard';
import {seededSource,uniformInt} from '../../src/engine/rng';
import {NO_CONDITIONS,type Player} from '../../src/engine/types';
import {loadState,STORAGE_KEY} from '../../src/app/store';
const ps:Player[]=['a','b','c'].map((id,i)=>({id,name:id,character:(['aladdin','ali-baba','maaruf'] as const)[i]!,skills:{},destiny:0,startingSex:'male',conditions:{...NO_CONDITIONS},skipNextTurn:false}));
const start=()=>makeEvent({type:'gameStarted',players:ps,timeOfDay:'morning'} as const);
const end=(id:string)=>makeEvent({type:'turnEnded',playerId:id} as const);
it('checks exact chart coordinates, adjective spellings and inverse card membership',()=>{
 expect(dataset.charts.map(c=>c.id)).toEqual(Array.from({length:121},(_,i)=>i+1).filter(i=>![89,96,103,104,111,112].includes(i)));
 for(const c of dataset.charts){
 expect(c.rows.map(r=>r.roll)).toEqual(Array.from({length:12},(_,i)=>i+1));
 for(const r of c.rows)expect(dataset.matrices.find(m=>m.id===r.matrix)!.rows.filter(x=>x.adjective===r.adjective)).toHaveLength(1);
 if(c.id>=84){expect(new Set(c.rows.map(r=>r.matrix)).size).toBe(1);expect(c.characterNouns).toEqual(dataset.cards.character.filter(k=>Object.values(k.charts).includes(c.id)).map(k=>k.name).sort());}}
 const {character,terrain,city}=dataset.cards;expect([character.length,terrain.length,city.length]).toEqual([14,18,23]);
 for(const c of character){expect(Object.keys(c.charts).sort()).toEqual(['morning','night','noon']);for(const n of Object.values(c.charts))expect(dataset.charts.find(x=>x.id===n)?.characterNouns).toContain(c.name);}
 for(const t of terrain){expect(Object.values(t.byTerrain).filter(v=>v.kind==='matrixN')).toEqual([{kind:'matrixN',place:t.name}]);expect(dataset.matrices.find(m=>m.id==='N')!.rows.some(r=>r.adjective===t.name)).toBe(true);}
 expect(dataset.errata.log.map(l=>l.id).sort()).toEqual(dataset.errata.patches.map(p=>p.id).sort());
});
it('5000 seeded edits keep derived paragraphs consistent with the actual chart and matrix',()=>{
 const rand=seededSource(707),p={...ps[0]!,skills:{Magic:'master' as const}};let d:EncounterDraft={},results=0;
 for(let i=0;i<5000;i++){let v=evaluate(d,p);const k=rand()%15;
 let patch:EncounterDraft;
 if(k===0||!d.source)patch={source:{kind:'chart',chart:dataset.charts[rand()%115]!.id}};
 else if(k===1)patch={terrainModifier:rand()%7,destinyPoints:rand()%10};
 else if(k===2)patch={override:!d.override};
 else if(k===3)patch={fated:!d.fated};
 else if(v.step==='chartRoll')patch=d.fated?{fatedEntry:1+rand()%12}:{terrainModifier:rand()%7,destinyPoints:rand()%10,die:1+rand()%6};
 else if(v.step==='reaction'){const a=v.menu!.options.filter(o=>o.available);patch={reaction:a[rand()%a.length]!.reaction};}
 else if(v.step==='readerCheck')patch={masterMarks:rand()%2?[v.base!+1]:[]};
 else if(v.step==='masterChoice')patch={masterDecision:rand()%2?'roll':v.base!+1};
 else if(v.step==='destiny')patch={destinyFace:([-1,0,1] as const)[rand()%3]!};
 else {const c=dataset.charts.find(c=>d.source?.kind==='chart'&&c.id===d.source.chart)!;
 const idx=d.fated?d.fatedEntry!:Math.min(12,d.die!+d.terrainModifier!+(d.destinyPoints!>=5?2:d.destinyPoints!>=3?1:0));
 const row=c.rows[idx-1]!,m=dataset.matrices.find(m=>m.id===row.matrix)!,base=m.rows.find(r=>r.adjective===row.adjective)!.cells[m.reactions.indexOf(d.reaction!)]!;
 expect(v.final).toBe(typeof d.masterDecision==='number'?d.masterDecision:base+d.destinyFace!);results++;patch={reaction:undefined};}
 d=setInputs(d,patch).draft;}expect(results).toBeGreaterThan(50);
});
it('a full skipped circuit resumes with the next eligible player',()=>{
 const events=[start(),...ps.map(p=>makeEvent({type:'skipNextTurnSet',playerId:p.id,value:true} as const)),end('a')];expect(currentPlayerId(fold(events))).toBe('b');
});
it('reordering in the last round gives no second turn to the declarer',()=>{
 const events=[start(),makeEvent({type:'victoryDeclared',playerId:'a'} as const),end('a'),makeEvent({type:'orderChanged',order:['b','a','c']} as const),end('b')];expect(currentPlayerId(fold(events))).toBe('c');
});
it('cannot persist a duplicate seat permutation',()=>{expect(()=>fold([start(),makeEvent({type:'orderChanged',order:['b','b','c']})])).toThrow();});
it('voiding the first of two consecutive turn ends cannot silently advance past the missing turn',()=>{
 const first=end('a');const events=[start(),first,end('b'),makeEvent({type:'eventVoided',targetId:first.id} as const)];
 let state;try{state=fold(events);}catch{return;}expect(currentPlayerId(state)).toBe('a');
});
it('seeded turn edits, voids, restores and undo preserve basic state invariants',()=>{
 const rand=seededSource(781);let events:GameEvent[]=[start()];
 for(let i=0;i<900;i++){let s=fold(events),id=currentPlayerId(s)!; const k=rand()%9;
 if(k===0)events=undoLast(events);else if(k<=2&&events.length>1)events.push(makeEvent({type:'eventVoided',targetId:events[1+rand()%(events.length-1)]!.id}));
 else if(k===3)events.push(makeEvent({type:'skipNextTurnSet',playerId:ps[rand()%3]!.id,value:true}));
 else if(k===4)events.push(makeEvent({type:'orderChanged',order:rand()%2?['a','c','b']:['b','a','c']}));
 else if(k===5&&!s.finalRound)events.push(makeEvent({type:'victoryDeclared',playerId:id}));
 else if(!s.gameOver)events.push(end(id)); s=fold(events);
 expect(s.order).toContain(currentPlayerId(s));expect(s.round).toBeGreaterThan(0);expect(Object.values(s.players).every(p=>p.destiny>=0)).toBe(true);
 if(s.gameOver)expect(s.finalRound?.remaining).toEqual([]);
 }
});
it('does not promise a backup when recovery storage is full',()=>{
 const st={getItem:()=>'{',setItem:()=>{throw Error('quota')},removeItem:()=>{}};expect(loadState(st).recovery).not.toContain('A copy was kept');
});
it('reports an orphaned saved encounter before dropping it',()=>{
 const raw=JSON.stringify({v:1,events:[start()],screen:'encounter',encounter:{playerId:'missing',draft:{},followUps:[]}});const map=new Map([[STORAGE_KEY,raw]]);
 expect(loadState({getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v)},removeItem:k=>{map.delete(k)}}).recovery).toBeTruthy();
});
it('rejects precisely the incomplete final block',()=>{for(const n of [1,3,6,2**31+1,2**32]){const lim=2**32-2**32%n;let q=[...(lim<2**32?[lim,2**32-1]:[]),lim-1];expect(uniformInt(n,()=>q.shift()!)).toBe(n-1);expect(q).toHaveLength(0);}});
import {explainCityResult} from '../../src/app/format';
it('Bantus face 3 specifies a held Talent becoming Master (printed card, rules.pdf p.9)',()=>{
 const c=dataset.cards.city.find(c=>c.name==='Bantus')!;expect(explainCityResult(c.results[2]!.text,dataset.skills)).toMatch(/talent.*master/i);
});
it('Bantus face 5 allows losing multiple statuses (printed card, rules.pdf p.9)',()=>{
 const c=dataset.cards.city.find(c=>c.name==='Bantus')!;expect(explainCityResult(c.results[4]!.text,dataset.skills)).toMatch(/statuses/i);
});
import {stepBack} from '../../src/ui/screens/Encounter';
import {rejectWithDetermined,rerollWithRespected} from '../../src/engine/wizard';
const stormDraft:EncounterDraft={source:{kind:'matrix',matrix:'F',adjective:'Terrible'},reaction:'Pray',destinyFace:-1};
it('back after a Respected result does not authorize a third roll without an explicit correction',()=>{
 const p={...ps[0]!,conditions:{...NO_CONDITIONS,respected:true}};
 const d=rerollWithRespected(stormDraft,evaluate(stormDraft,p),1,'physical');
 const back=stepBack(d,p);
 expect(evaluate(setInputs(back,{destinyFace:0}).draft,p).canRespected).toBe(false);
});
it('Love Struck cannot turn compulsory Court into unrestricted reactions using Determined',()=>{
 const p={...ps[0]!,conditions:{...NO_CONDITIONS,determined:true}};
 const d:EncounterDraft={source:{kind:'loveStruck'},tableDie:1,reaction:'Court',destinyFace:0};const e=evaluate(d,p);
 if(!e.canDetermined)return;
 const next=evaluate(rejectWithDetermined(d,e),p);expect(next.menu!.options.filter(o=>o.available&&o.reaction!=='Court')).toEqual([]);
});
it('encounter history indexes the record under the traveller who had it',()=>{
 const source={kind:'paragraph',paragraph:88} as const;
 const e=makeEvent({type:'encounterRecorded',record:{playerId:'a',source,sourceLabel:'88',final:88,finalVia:'direct',followUps:[],notes:[]}} as const);
 expect(fold([start(),e]).log.at(-1)?.playerId).toBe('a');
});
