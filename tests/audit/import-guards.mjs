// Integration harness. Original inputs are opened read-only. Only generated files go in the temporary folder.
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url));
const dest=mkdtempSync(path.join(os.tmpdir(),'totan-audit-')),req=createRequire(import.meta.url);
const sourceDir=process.env.TOTAN_SOURCE_DIR??'D:/dev/_src_arabian';
const get=(s)=>readFileSync(path.join(root,s),'utf8');
mkdirSync(path.join(dest,'scripts/lib'),{recursive:true});mkdirSync(path.join(dest,'docs'));
cpSync(path.join(root,'data'),path.join(dest,'data'),{recursive:true});cpSync(path.join(root,'scripts/import-data.mjs'),path.join(dest,'scripts/import-data.mjs'));
const src=get('scripts/lib/read-sources.mjs').replace("from 'exceljs'","from "+JSON.stringify(new URL('file:///'+req.resolve('exceljs').replaceAll('\\','/')).href));
const manifest=JSON.parse(get('data/errata.json'));const original=JSON.parse(get('src/data/generated/dataset.json'));
function run(inject='',patches=manifest.patches){
 // Pin Poppler transliteration for the guard tests. In-memory cell substitutions simulate alternate printings.
 let reader=src.replace("['-layout', pdf", "['-enc', 'ASCII7', '-layout', pdf").replace('return wb;',inject+'\n return wb;');
 writeFileSync(path.join(dest,'scripts/lib/read-sources.mjs'),reader);
 writeFileSync(path.join(dest,'data/errata.json'),JSON.stringify({...manifest,patches}));
 let child=spawnSync(process.execPath,['scripts/import-data.mjs'],{cwd:dest,encoding:'utf8',env:{...process.env,TOTAN_SOURCE_DIR:sourceDir}});
 return {status:child.status,output:child.stderr+child.stdout,read:()=>JSON.parse(readFileSync(path.join(dest,'src/data/generated/dataset.json')))};
}
let normal=run();assert.equal(normal.status,0,normal.output);assert.deepEqual(normal.read(),original);console.log('PASS pinned encoding reproduces whole shipped dataset');
let corrected=run("wb.getWorksheet('Reaction Matrix').getCell('B154').value=2059; wb.getWorksheet('Reaction Matrix').getCell('B166').value=1005;");
assert.equal(corrected.status,0,corrected.output);const entries=corrected.read().errata.log;
assert.deepEqual(entries.filter(e=>e.id.includes('matrix-i')).map(e=>e.outcome),['applied','already-corrected-in-source']);console.log('PASS reversed printed and already-corrected sources');
let wrong=run("wb.getWorksheet('Reaction Matrix').getCell('B154').value=2099;");
assert.notEqual(wrong.status,0);assert.match(wrong.output,/source holds 2099/);console.log('PASS unexpected source value fails closed');
let no613=run('',manifest.patches.filter(p=>!p.id.includes('613')));assert.equal(no613.status,0,no613.output);
for(const k of ['charts','matrices','cards','placesOfPower'])assert.deepEqual(no613.read()[k],original[k]);console.log('PASS removing 613 changes no game data');
const duplicate=run('',[...manifest.patches,manifest.patches.find(p=>p.id.includes('bloodthirsty'))]);
assert.notEqual(duplicate.status,0,'duplicate patch ID silently accepted and logged twice');
