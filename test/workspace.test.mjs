import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addSource, editSource, deleteSource, addCard, editCard, deleteCard, newState,
  reviewCard, dueCards, validState, studySessions, searchLibrary, metrics, schedule, DAY, SESSION_GAP
} from '../src/core.mjs';
import { KEY, MAX_BYTES, openWorkspace, backup, readBackup } from '../src/storage.mjs';

const now = 1_800_000_000_000;
const source = { id: 's1', title: ' Intro ', text: 'Position, time and speed', subject: ' Physics ', topic: 'Motion' };
const card = { id: 'c1', sourceId: 's1', question: 'Average speed?', answer: 'Distance over time', now };
function fixture() {
  let s = addSource(newState(), source);
  s = addSource(s, { ...source, id:'s2', title:'Orbits', subject:'Astronomy', topic:'Gravity', text:'Kepler' });
  s = addCard(s, card);
  s = addCard(s, { ...card, id:'c2', question:'Scalar?', answer:'Magnitude only' });
  return addCard(s, { ...card, sourceId:'s2', id:'c3', question:'Our star?', answer:'Sun' });
}
const reviewed = () => reviewCard(fixture(), 'c1', 'good', now);
const legacy = {
  version: 1, sources: [{ id:'s1', title:'Legacy', text:'Preserve me' }],
  cards: [{ id:'c1', sourceId:'s1', question:'Old?', answer:'Yes',
    due:now + DAY, interval:1, reviews:10, lastRating:'good' }]
};
function memory(data = null) {
  return {
    value: data,
    getItem(key) { assert.equal(key, KEY); return this.value; },
    setItem(key, value) { assert.equal(key, KEY); this.value = value; }
  };
}

test('sources normalize names, group by subject and keep labels editable', () => {
  const state = addSource(fixture(), { ...source, id:'s3', subject:'physics', topic:'  MOTION ' });
  assert.equal(state.sources[2].subject, 'Physics');
  assert.equal(state.sources[2].topic, 'Motion');
  const next = editSource(state,'s1',{title:' Updated ', topic:'Linear   acceleration'});
  assert.equal(next.sources[0].title, 'Updated');
  assert.equal(next.sources[0].topic, 'Linear acceleration');
  assert.equal(state.sources[0].title, 'Intro');
  assert.deepEqual(next.cards, state.cards);
});

test('rejects invalid IDs, text, topics, source links and unknown targets', () => {
  const state = fixture();
  for (const bad of [12, ' ', '', 'a\n', 'x'.repeat(129)]) {
    assert.throws(() => addSource(state, { ...source, id:bad }));
    assert.throws(() => addCard(state, { ...card, id:bad }));
  }
  assert.throws(() => editSource(state,'s1',{topic:'e'.repeat(81)}));
  assert.throws(() => editSource(state,'s1',{text:' '}));
  assert.throws(() => editCard(state,'c1',{question:' '}));
  assert.throws(() => editCard(state,'c1',{sourceId:'missing'}));
  assert.throws(() => deleteCard(state,'missing'));
  assert.throws(() => deleteSource(state,'missing'));
});

test('editing and moving cards preserves ratings, dates and history', () => {
  const s = reviewed();
  const next = editCard(s, 'c1', { sourceId:'s2', answer:'Revised', reviews:999, due:1, id:'changed' });
  assert.deepEqual(next.cards[0], { ...s.cards[0], sourceId:'s2', answer:'Revised' });
  assert.deepEqual(next.history, s.history);
  assert.equal(s.cards[0].sourceId, 's1');
  assert.equal(validState(deleteSource(next,'s1')), true);
  assert.equal(deleteSource(next,'s1').history.length, 1);
});

test('deleting a card removes only its history and leaves the parent', () => {
  const next = deleteCard(reviewed(),'c1');
  assert.deepEqual(metrics(next,now), { sources:2, cards:2, due:2, reviews:0 });
  assert.deepEqual(next.history, []);
  assert.ok(validState(next));
});

test('deleting a source removes its linked cards and events only', () => {
  const state = reviewCard(reviewed(),'c3','again',now);
  const next = deleteSource(state,'s1');
  assert.deepEqual(next.cards.map(c => c.id), ['c3']);
  assert.deepEqual(next.history, [{cardId:'c3', at:now, rating:'again'}]);
  assert.ok(validState(next));
  assert.equal(state.history.length, 2);
});

test('search combines notes, subject, topic, question, answer and due time', () => {
  const state = reviewed();
  const hits = fields => searchLibrary(state, fields, now).flatMap(g => g.cards.map(c => c.id));
  assert.deepEqual(hits({query:'  POSitION '}), ['c1','c2']);
  assert.deepEqual(hits({query:'MagNITUDE'}), ['c2']);
  assert.deepEqual(hits({query:'star?'}), ['c3']);
  assert.deepEqual(hits({subject:'Physics',topic:'Motion',status:'due'}), ['c2']);
  assert.deepEqual(hits({status:'scheduled'}), ['c1']);
  assert.deepEqual(hits({query:'phySics',status:'scheduled'}), ['c1']);
  assert.deepEqual(hits({subject:'Physics',topic:'Gravity'}), []);
  assert.deepEqual(hits({query:'Gravity'}), ['c3']);
  const onlyNotes = addSource(newState(), { ...source,title:'Café' });
  assert.equal(searchLibrary(onlyNotes,{query:'CAFE\u0301'},now).length, 1);
  assert.equal(searchLibrary(onlyNotes,{status:'due'},now).length, 0);
});

test('ratings reveal exact intervals and enforce due boundaries', () => {
  const s = reviewCard(fixture(),'c1','again',now);
  assert.deepEqual(dueCards(s,now+599999).map(c => c.id), ['c2','c3']);
  assert.equal(dueCards(s,now+600000).length, 3);
  assert.throws(() => reviewCard(s,'c1','good',now+599999));
  assert.ok(validState(reviewCard(s,'c1','hard',now+600000)));
  assert.equal(schedule(4,'hard'), 5);
  for (const rating of ['hard','good','easy']) assert.equal(schedule(365,rating),365);
  assert.throws(() => reviewCard(s,'c2','easy',Number.MAX_SAFE_INTEGER));
});

test('sessions split at exactly 30 minutes and report newest first', () => {
  let s = reviewed();
  s = reviewCard(s,'c2','hard',now+SESSION_GAP-1);
  s = reviewCard(s,'c3','again',now+2*SESSION_GAP-1);
  const groups = studySessions(s);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].again, 1);
  assert.equal(groups[1].hard, 1);
  assert.equal(groups[1].good, 1);
  assert.equal(groups[1].start, now);
  assert.equal(groups[1].entries.length, 2);
  assert.equal(s.history[0].cardId, 'c1');
});

test('the v0.1 storage key and data survive lazy migration without fabricated sessions', () => {
  assert.equal(KEY, 'lknzmzd.learnflow.v1');
  const raw = JSON.stringify(legacy);
  const storage = memory(raw);
  const ws = openWorkspace(storage);
  assert.equal(storage.value, raw);
  assert.deepEqual(readBackup(raw).state, ws.state);
  assert.equal(ws.state.sources[0].subject,'');
  assert.equal(ws.state.version, 2);
  assert.deepEqual(ws.state.cards, legacy.cards);
  assert.deepEqual(studySessions(ws.state), []);
  ws.save(reviewCard(ws.state,'c1','easy',now+DAY));
  const saved = openWorkspace(storage).state;
  assert.equal(saved.cards[0].reviews,11);
  assert.equal(saved.history.length,1);
  assert.deepEqual(saved, readBackup(backup(saved)).state);
});

test('versioned backup preserves notes, emoji, HTML as text, reviews and due dates', () => {
  const state = editSource(reviewed(),'s1',{text:'Üçüncü ⚙️\n<script>text</script>'});
  const file = backup(state, now);
  assert.equal(JSON.parse(file).version, 2);
  assert.deepEqual(readBackup(file), { state, exportedAt:now });
  assert.deepEqual(readBackup(JSON.stringify(state)), { state, exportedAt:null });
});

test('rejects malformed, oversized, foreign and unsupported backups', () => {
  const value = JSON.parse(backup(reviewed()));
  for (const raw of ['{', 'null', '[]', '{}', 'x'.repeat(MAX_BYTES+1),
    JSON.stringify({ ...value, format:'unrelated' }), JSON.stringify({ ...value, version:3 }),
    JSON.stringify({ ...value, exportedAt:'invalid' }), JSON.stringify({ ...value, extra:true }),
    JSON.stringify({ ...value, workspace:legacy })]) {
    assert.throws(() => readBackup(raw));
  }
});

test('invalid relationships, dates, types and history never enter storage', () => {
  const store = memory();
  const ws = openWorkspace(store);
  for (const mutate of [
    s => s.sources.push(s.sources[0]), s => s.cards.push(s.cards[0]),
    s => { s.sources[0].subject = 42; }, s => { s.cards[0].sourceId = 'unknown'; },
    s => { s.cards[0].due = 1.5; }, s => { s.cards[0].interval = 370; },
    s => { s.cards[0].reviews = -2; }, s => { s.cards[0].other = true; },
    s => { s.history[0].at++; }, s => { s.history[0].rating = 'easy'; },
    s => { s.history[0].cardId = 'missing'; }, s => s.history.push(s.history[0]),
    s => { s.history = 'none'; }, s => { s.version = 4; }
  ]) {
    const bad = reviewed();
    mutate(bad);
    assert.equal(validState(bad), false);
    assert.throws(() => readBackup(JSON.stringify(bad)));
    assert.throws(() => ws.save(bad));
    assert.equal(store.value, null);
  }
});

test('corrupt data, blocked writes and stale tabs never overwrite saved state', () => {
  const broken = memory('{');
  assert.throws(() => openWorkspace(broken));
  assert.equal(broken.value,'{');
  const storage = memory();
  const ws = openWorkspace(storage);
  const other = openWorkspace(storage);
  ws.save(fixture());
  assert.equal(other.changed(),true);
  assert.throws(() => other.save(newState()), /another tab/);
  const original = storage.value;
  storage.setItem = () => { throw new Error('full'); };
  assert.throws(() => ws.save(reviewed()), /full/);
  assert.deepEqual(ws.state,fixture());
  assert.equal(storage.value,original);
  storage.value = null;
  assert.throws(() => ws.save(reviewed()), /another tab/);
  assert.equal(storage.value, null);
});
