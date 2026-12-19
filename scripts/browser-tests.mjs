import { KEY } from '/src/storage.mjs';

if (!KEY.startsWith('learnflow.test.')) throw new Error('Only run on an isolated test server.');
const frame = document.getElementById('app');
const doc = () => frame.contentDocument;
const win = () => frame.contentWindow;
const saved = () => JSON.parse(localStorage.getItem(KEY));
const failures = [];
const tests = [];

function test(name, fn) { tests.push({ name, fn }); }
function assert(condition, message) { if (!condition) throw new Error(message); }
function query(selector) {
  const node = doc().querySelector(selector);
  assert(node, 'Missing ' + selector);
  return node;
}
function click(selector) {
  const node = query(selector);
  assert(!node.disabled && node.getClientRects().length, 'Unavailable ' + selector);
  node.click();
}
function text(selector, part) {
  assert(query(selector).textContent.includes(part), selector + ' missing ' + part);
}
function input(selector, value) {
  const field = query(selector);
  field.value = value;
  field.dispatchEvent(new Event('input',{bubbles:true}));
  field.dispatchEvent(new Event('change',{bubbles:true}));
}
async function waitFor(fn, label) {
  const start = performance.now();
  while (!fn()) {
    if (performance.now() - start > 3500) throw new Error('Timed out waiting for ' + label);
    await new Promise(resolve => setTimeout(resolve,16));
  }
}
async function visit(path, width = 1100) {
  frame.width = width;
  const loaded = new Promise(resolve => { frame.onload = resolve; });
  frame.src = path;
  await loaded;
  assert(doc().readyState === 'complete', 'Page incomplete at ' + path);
}
async function navigate(name) {
  click('nav a[href="#' + name + '"]');
  await waitFor(() => !query('#' + name).hidden, name);
}
async function save(selector = 'dialog .end button:last-child') {
  click(selector);
  await waitFor(() => !query('dialog').open, 'save');
}
function fit(label) {
  const html = doc().documentElement;
  assert(html.scrollWidth <= html.clientWidth, label + ' overflows at ' + frame.width + 'px by ' + (html.scrollWidth - html.clientWidth));
  const modal = doc().querySelector('dialog[open]');
  if (modal) assert(modal.scrollWidth <= modal.clientWidth, 'Dialog overflows at ' + frame.width);
}
function chooseFile(body) {
  const transfer = new DataTransfer();
  transfer.items.add(new File([body], 'backup.json', {type:'application/json'}));
  const file = query('#file');
  file.files = transfer.files;
  file.dispatchEvent(new Event('change',{bubbles:true}));
}

test('Interactive samples and guide leave storage empty', async () => {
  await visit('/index.html');
  click('#flip');
  text('#prompt','Saturn.');
  query('#flip').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  text('#prompt','phases of the Moon');
  click('#prev');
  text('#prompt','famous for its rings');
  await visit('/guide/');
  text('h1','Study with LearnFlow');
  assert(!saved(),'Unexpected demo data');
});

test('Create a source and card, edit, filter and search by answer', async () => {
  await visit('/study/');
  click('#new-source');
  input('dialog [name=title]','Lecture 1');
  input('dialog [name=subject]','Physics');
  input('dialog [name=topic]','Motion');
  input('dialog [name=text]','Speed = distance / time');
  await save();
  click('.manage button:nth-child(2)');
  input('dialog [name=title]','Kinematics');
  await save();
  click('.manage button:first-child');
  text('dialog .written','Speed');
  input('dialog [name=question]','What is average speed?');
  input('dialog [name=answer]','Distance divided by time');
  await save();
  input('#filters [name=subject]','Physics');
  input('#filters [name=topic]','Motion');
  input('[name=query]','DIVIDED');
  text('#result-count','1 source · 1 card');
  input('[name=status]','scheduled');
  text('#sources','No matches');
  click('#clear');
  text('.entry','What is average speed?');
});

test('Review, reload, inspect session history and preserve schedule when moving a card', async () => {
  const base = await import('/src/core.mjs');
  const source = base.addSource(base.newState(),{id:'one',title:'Kinematics',text:'Motion'});
  const state = base.addCard(source,{id:'card',sourceId:'one',question:'Speed?',answer:'Distance over time',now:1});
  localStorage.setItem(KEY,JSON.stringify(state));
  await visit('/study/');
  await navigate('review');
  click('#queue button');
  text('.solution','Distance over time');
  click('.ratings .good');
  await waitFor(() => saved().history.length === 1,'rating');
  text('#queue','caught up');
  const original = saved().cards[0];
  await visit('/study/');
  await navigate('history');
  click('#sessions summary');
  await waitFor(() => doc().querySelector('#sessions .entry'),'session details');
  text('#sessions','Speed?');
  text('#sessions','Good 1');
  await navigate('library');
  click('#new-source');
  input('dialog [name=title]','Practice');
  input('dialog [name=text]','Revision');
  await save();
  click('.group:last-child summary');
  await waitFor(() => doc().querySelector('#sources [aria-label="Edit card"]'),'card list');
  click('[aria-label="Edit card"]');
  input('dialog [name=question]','Calculate speed?');
  input('dialog select',saved().sources[1].id);
  await save();
  assert(saved().cards[0].sourceId === saved().sources[1].id,'Move did not persist');
  assert(saved().cards[0].due === original.due,'Schedule changed');
  text('#sources .entry','Calculate speed?');
  click('[aria-label="Delete card"]');
  click('dialog .cancel');
  assert(saved().cards.length === 1,'Cancelled delete took effect');
  click('[aria-label="Delete card"]');
  await save();
  assert(!saved().history.length && !saved().cards.length,'Delete left events');
});

test('Export a JSON blob, reject a broken file, preview and restore with consent', async () => {
  await visit('/study/',390);
  click('.empty button:last-child');
  await waitFor(() => saved()?.cards.length === 4,'example cards');
  await navigate('review');
  click('#queue button');
  click('.ratings .again');
  await waitFor(() => saved().history.length === 1,'rating');
  const original = localStorage.getItem(KEY);
  click('#backup');
  // Capture the actual file passed to the browser without downloading to a personal folder.
  let blob;
  const create = win().URL.createObjectURL.bind(win().URL);
  win().URL.createObjectURL = value => { blob = value; return create(value); };
  doc().addEventListener('click', event => { if (event.target.download) event.preventDefault(); });
  click('#download');
  const payload = await blob.text();
  assert(JSON.stringify(JSON.parse(payload).workspace) === original,'Export changed data');
  click('#close');
  await navigate('library');
  click('.remove');
  text('.confirm','4 cards and 1 review');
  await save();
  assert(!saved().cards.length,'Linked cards retained');
  click('#backup');
  chooseFile('{');
  await waitFor(() => query('#error').textContent.length,'invalid backup error');
  assert(!saved().cards.length,'Malformed import wrote data');
  chooseFile(payload);
  await waitFor(() => !query('#preview').hidden,'import preview');
  fit('Backup preview');
  assert(query('#restore').disabled,'Missing confirmation');
  click('#confirm');
  await save('#restore');
  await waitFor(() => !query('#library').hidden,'return to library');
  assert(localStorage.getItem(KEY) === original,'Restore changed study data');
});

test('v0.1 migration, literal markup and another tab changing storage', async () => {
  const old = { version:1,sources:[{id:'one',title:'<img src=x>',text:'Keep notes'}],cards:[] };
  localStorage.setItem(KEY,JSON.stringify(old));
  await visit('/study/');
  text('.source-info','<img src=x>');
  assert(!doc().querySelector('.group img') && saved().version === 1, 'Unsafe rendering or early write');
  click('.source-title');
  click('.manage button:nth-child(2)');
  input('dialog [name=subject]','New');
  await save();
  assert(saved().version === 3 && saved().sources[0].text === 'Keep notes','Migration failed');
  localStorage.removeItem(KEY);
  await waitFor(() => !query('#warning').hidden,'stale tab notice');
  assert(query('#library').inert,'Stale tab remains editable');
});

test('Damaged storage disables saving without overwriting the original', async () => {
  localStorage.setItem(KEY,'bad json');
  await visit('/study/');
  text('#warning','Cannot read');
  assert(localStorage.getItem(KEY) === 'bad json' && query('#backup').disabled,'Unsafe recovery');
});

test('Phone, tablet and desktop layouts at seven widths', async () => {
  const widths = [320,375,390,540,768,1024,1440];
  for (const width of widths) {
    await visit('/index.html',width);
    fit('Homepage');
    click('#flip');
    fit('Sample');
    await visit('/guide/',width);
    fit('Guide');
    await visit('/study/',width);
    if (!saved()) {
      click('.empty button:last-child');
      await waitFor(() => saved()?.cards.length === 4,'samples');
    } else click('.source-title');
    fit('Library');
    click('#new-source');
    fit('Source editor');
    click('#close');
    await navigate('review');
    click('#queue button');
    fit('Review');
    await navigate('history');
    fit('History');
  }
});

test('PDF and Markdown import, preview correction, suggestions and cited review', async () => {
  const {examplePdf} = await import('/pdf-fixture.mjs');
  await visit('/study/',390);
  click('#import-document');
  function choose(name, body) {
    const transfer = new DataTransfer();
    transfer.items.add(new File([body],name));
    const input = query('#document-file'); input.files=transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  choose('physics.pdf',examplePdf());
  await waitFor(()=>!query('#import-preview').hidden || !!query('#error').textContent,'PDF extraction');
  assert(!query('#error').textContent, query('#error').textContent);
  text('#extract-status','Extraction ready');
  input('#import-page','1');
  assert(query('#import-text').value.includes('Inertia:'),'Wrong PDF page');
  input('#import-text','Inertia: resistance to a change in motion.');
  await save('#save-document');
  assert(saved().documents[0].pages.length===2,'PDF page count lost');
  click('.manage button:nth-child(5)');
  text('.suggestion','Page 1');
  query('.suggestion:nth-of-type(2) button').click();
  assert(query('dialog [name=page]').value==='2','Suggestion reference missing');
  await save();
  assert(saved().references[0].page===2,'Saved reference missing');
  await navigate('review');
  click('#queue button');
  text('.citation','Page 2');
  await navigate('library');
  click('#import-document');
  choose('lecture.md','**Velocity**: speed in a given direction.');
  await waitFor(()=>!query('#import-preview').hidden,'Markdown preview');
  await save('#save-document');
  assert(saved().documents.length===2,'Markdown missing');
  input('[name=kind]','pdf');
  text('#result-count','1 source');
  fit('Imported document library');
});

for (const {name, fn} of tests) {
  const row = document.createElement('li');
  document.getElementById('tests').append(row);
  row.textContent = 'Running · ' + name;
  try {
    localStorage.removeItem(KEY);
    await fn();
    row.textContent = 'PASS · ' + name;
  } catch (error) {
    row.textContent = 'FAIL · ' + name + ' — ' + error.message;
    failures.push(name);
  }
}
frame.remove();
localStorage.removeItem(KEY);
document.getElementById('result').textContent = (tests.length - failures.length) + ' of ' + tests.length + ' passed';
