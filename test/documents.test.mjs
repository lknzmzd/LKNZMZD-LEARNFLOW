import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newState, importDocument, addCard, editCard, editSource, deleteSource, deleteCard, reviewCard, validState, upgrade, searchLibrary} from '../src/core.mjs';
import {extractFile, suggestions, MAX_TEXT} from '../src/documents.mjs';
import {backup, readBackup} from '../src/storage.mjs';
import {examplePdf} from '../scripts/pdf-fixture.mjs';
const file = (name,content) => new File([content],name);
const draft = {sourceId:'preview',filename:'physics.pdf',kind:'pdf',pages:['Gravity: attraction between masses.','','Inertia: resistance to changes in motion.']};
const state = () => importDocument(newState(),{id:'s',title:'Physics'},draft);
const card = {id:'c',sourceId:'s',question:'What is inertia?',answer:'Resistance to changes in motion.',page:3,now:100};
test('real PDF text extraction retains page boundaries', async () => {
  const result = await extractFile(file('sample.pdf',examplePdf()),{loadPdf:async()=>{const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs'); return {...pdfjs,getDocument:opts=>pdfjs.getDocument({...opts,standardFontDataUrl:new URL('../node_modules/pdfjs-dist/standard_fonts/',import.meta.url).pathname})}}});
  assert.equal(result.pages.length,2);
  assert.match(result.pages[0],/Gravity: attraction/);
  assert.match(result.pages[1],/Inertia: resistance/);
});
test('text and Markdown extraction, input rejection and aborted import',async () => {
  const text = await extractFile(file('lecture.txt','Café\r\nA definition.'));
  assert.deepEqual(text.pages,['Café\nA definition.']);
  assert.equal((await extractFile(file('lecture.md','**Gravity**: attraction between masses.'))).kind,'markdown');
  for(const [name,content] of [['no.pdf','invalid'],['bad.txt',new Uint8Array([255])],['empty.txt',' '],['x.txt','a'.repeat(MAX_TEXT+1)],['x.exe','test']]) await assert.rejects(extractFile(file(name,content)));
  await assert.rejects(extractFile(file('x.txt','test'),{signal:AbortSignal.abort()}),{name:'AbortError'});
});
test('duplicate imported text is blocked; page notes searchable even after source edit',()=>{
  const s = state();
  assert.throws(()=>importDocument(s,{id:'s2',title:'Copy'},{...draft,filename:'other.pdf'}),/already/);
  const updated=editSource(s,'s',{text:'Personal notes'});
  assert.equal(searchLibrary(updated,{query:'inertia',kind:'pdf'},100).length,1);
  assert.equal(searchLibrary(updated,{kind:'notes'},100).length,0);
});
test('definition drafts use actual page numbers and skip existing questions',()=>{
  const drafts=suggestions(draft);
  assert.deepEqual(drafts.map(d=>d.page),[1,3]);
  assert.match(drafts[0].answer,/attraction between masses/);
  assert.equal(suggestions(draft,[drafts[0]]).length,1);
  assert.equal(suggestions({...draft,pages:['This paragraph has no explicit definition pattern.']}).length,0);
});
test('page reference validates, persists, clears on move/delete and survives backup',()=>{
  let s=state();
  assert.throws(()=>addCard(s,{...card,page:2}));
  assert.throws(()=>addCard(s,{...card,page:4}));
  s=reviewCard(addCard(s,card),'c','good',100);
  assert.deepEqual(s.references,[{cardId:'c',page:3}]);
  assert.deepEqual(readBackup(backup(s)).state,s);
  const updated=editCard(s,'c',{answer:'Revised'});
  assert.deepEqual(updated.references,s.references);
  assert.equal(updated.cards[0].due,s.cards[0].due);
  assert.equal(deleteCard(s,'c').references.length,0);
  assert.equal(deleteSource(s,'s').documents.length,0);
  assert.equal(deleteSource(s,'s').references.length,0);
  const moved=importDocument(s,{id:'other',title:'Other'},{...draft,pages:['Other fact']});
  assert.deepEqual(editCard(moved,'c',{sourceId:'other'}).references,[]);
  for (const bad of [{...s,references:[{cardId:'missing',page:1}]},{...s,documents:[]},{...s,references:[{cardId:'c',page:2}]}]) assert.equal(validState(bad),false);
});
test('v2 backup and legacy workspace migrate without schedule loss',()=>{
  let s=reviewCard(addCard(state(),card),'c','good',100);
  const {documents,references,...old}=s;
  old.version=2;
  const migrated=upgrade(old);
  assert.deepEqual(migrated.cards,old.cards);
  assert.deepEqual(migrated.history,old.history);
  assert.deepEqual(migrated.documents,[]);
  assert.deepEqual(readBackup(JSON.stringify({format:'learnflow-backup',version:2,exportedAt:new Date(100).toISOString(),workspace:old})).state,migrated);
});
