// Run with node tests/audit/patterns.mjs. Coordinates are candidates for physical verification.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const d=JSON.parse(fs.readFileSync(new URL('../../src/data/generated/dataset.json',import.meta.url)));
const table=[];const counts={equal:0,neighbor:0,transpose:0},na=[];
for(const m of d.matrices)for(const r of m.rows)for(const [i,a] of r.cells.entries()){
 if(a===null){na.push([m.id,r.adjective,m.reactions[i]].join('/'));continue}
 for(let j=i+1;j<r.cells.length;j++){
 const b=r.cells[j];if(b===null)continue;const x=String(a),y=String(b);let kind='';
 if(a===b)kind='equal';else if(Math.abs(a-b)===1)kind='neighbor';else if(x.length===y.length&&Array.from(x).some((_,k)=>k+1<x.length&&x.slice(0,k)+x[k+1]+x[k]+x.slice(k+2)===y))kind='transpose';
 if(!kind)continue; counts[kind]++;
 table.push([m.id,r.adjective,m.reactions[i],a,m.reactions[j],b,j===i+1?'yes':'',kind].join(' | '));
 }}
assert.equal(na.length,4);assert.ok(table.length>0);
console.log('# Suspicions, unverified\n\nPairs of reactions in the same row with equal bases, bases one apart or one adjacent digit swap apart. Reuse is legal. These are lookup coordinates for the printed 2009 matrix booklet. None is evidence of an error by itself. The intentionally shared base and adjacent outcomes in the published Matrix F sample illustrate why numbers alone are a weak oracle.\n'.replace('The intentionally shared base and adjacent outcomes in the published Matrix F sample illustrate why numbers alone are a weak oracle.','The official rulebook provides only a sample of the matrix booklet.'));
console.log('Counts: '+JSON.stringify(counts)+'. Explicit N/A cells: '+na.join(', ')+'.\n');
console.log('Matrix | Row | Reaction 1 | Base 1 | Reaction 2 | Base 2 | Adjacent columns | Pattern\n---|---|---|---:|---|---:|---|---\n'+table.join('\n'));
