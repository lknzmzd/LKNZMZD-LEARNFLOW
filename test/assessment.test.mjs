import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {newState,addSource,addCard,reviewCard,importDocument,upgrade,validState} from '../src/core.mjs';
import {questionBank,choicesFor,scoreAnswer,knowledgeGaps} from '../src/assessment.mjs';
test('quiz derives source evidence and never mutates workspace',()=>{
  let state=newState();const now=1000;
  state=importDocument(state,{id:'s',title:'Biology',subject:'Science',topic:'Cells'},
    {sourceId:'preview',filename:'cells.pdf',kind:'pdf',pages:['DNA stores hereditary information.']});
  for(let i=0;i<4;i++)state=addCard(state,{id:'c'+i,sourceId:'s',question:'Q'+i,
    answer:['DNA','RNA','Protein','Lipid'][i],page:1,now});
  const before=JSON.stringify(state);
  const bank=questionBank(state);
  assert.equal(bank.length,4);assert.equal(bank[0].page,1);
  assert.match(bank[0].excerpt,/hereditary/);
  const options=choicesFor(bank,'c0');
  assert.equal(options.length,4);assert.equal(new Set(options).size,4);
  assert.ok(options.includes('DNA'));
  assert.equal(scoreAnswer('DNA','dna').score,1);
  assert.equal(scoreAnswer('DNA','').score,0);
  assert.equal(scoreAnswer('alpha beta gamma','alpha beta').label,'Partial overlap');
  assert.equal(knowledgeGaps(state,now).length,4);
  assert.equal(JSON.stringify(state),before);
  assert.ok(validState(upgrade(JSON.parse(before))));
});
test('multiple choice avoids fabricated distractors',()=>{
  const bank=[{id:'a',answer:'same'},{id:'b',answer:'SAME'},{id:'c',answer:'other'}];
  assert.equal(choicesFor(bank,'a'),null);
  assert.throws(()=>choicesFor(bank,'missing'));
});
test('knowledge gap priority reflects real review data',()=>{
  let s=addSource(newState(),{id:'s',title:'Notes',text:'Knowledge'});
  s=addCard(s,{id:'a',sourceId:'s',question:'Hard?',answer:'A',now:1000});
  s=addCard(s,{id:'b',sourceId:'s',question:'New?',answer:'B',now:1000});
  s=reviewCard(s,'a','again',1000);
  assert.equal(knowledgeGaps(s,1000)[0].id,'a'); // previously forgotten and due unreviewed tie; alphabetical fallback
  assert.equal(knowledgeGaps(s,601000)[0].id,'a');
});
