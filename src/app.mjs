import {
  importDocument, addSource, editSource, deleteSource, addCard, editCard, deleteCard, searchLibrary,
  metrics, dueCards, schedule, reviewCard, studySessions, RATINGS
} from './core.mjs';
import { KEY, MAX_BYTES, openWorkspace, backup, readBackup } from './storage.mjs';
import { extractFile, pageLabel, suggestions, MAX_TEXT } from './documents.mjs';
import { examples } from './samples.mjs';
import { questionBank, choicesFor, scoreAnswer, knowledgeGaps } from './assessment.mjs';
import { $, count, titleCase, displayDate, element as el, button, tool, link, empty, options } from './ui.mjs';

const filters = $('filters');
const modal = $('modal');
const routes = ['library', 'review', 'quiz', 'history'];
let quizSession = null;
let store;
let blocked = false;
let saving = false;
let noticeTimer;
let cardInView;
let revealed = false;
let nextDue = Infinity;
let expanded = new Set();

function route() {
  const name = location.hash.slice(1);
  return routes.includes(name) ? name : 'library';
}

function message(text, error = false) {
  if (modal.open) {
    $('error').textContent = text;
    return;
  }
  clearTimeout(noticeTimer);
  $('notice').textContent = text;
  $('notice').classList.toggle('failed', error);
  noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, error ? 9000 : 3500);
}

function block(reason) {
  blocked = true;
  $('warning').hidden = false;
  $('warning').querySelector('p').textContent = reason;
  for (const id of routes) $(id).inert = true;
  $('backup').disabled = true;
  if (modal.open) message(reason, true);
}

function checkFresh() {
  if (blocked) return;
  try {
    if (store.changed()) block('Another tab changed the workspace. Copy any unsaved text, then reload.');
  } catch {
    block('Browser storage is unavailable. Check site permissions before reloading.');
  }
}

// Serialize writes between supporting tabs. The store also compares its snapshot before every save.
async function commit(change, success, after = () => {}) {
  if (blocked || saving) return;
  saving = true;
  try {
    const save = () => {
      if (blocked) throw new Error('Reload the workspace before making changes.');
      store.save(change(store.state));
    };
    if (navigator.locks) await navigator.locks.request(KEY, save);
    else save();
  } catch (error) {
    checkFresh();
    if (!blocked) message(error.name === 'QuotaExceededError'
      ? 'Browser storage is full. Nothing was saved. Download a backup before freeing space.'
      : error.message, true);
    return;
  } finally {
    saving = false;
  }
  if (modal.open) modal.close();
  after();
  render();
  message(success);
}

function dialog(title, content) {
  $('modal-heading').textContent = title;
  $('body').replaceChildren(content);
  $('error').textContent = '';
  const cancel = $('body').querySelector('.cancel');
  if (cancel) cancel.onclick = () => modal.close();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}

function sourceEditor(source) {
  const form = $('source-editor').content.firstElementChild.cloneNode(true);
  for (const key of ['title','subject','topic','text']) form.elements[key].value = source?.[key] ?? '';
  options(form.querySelector('#subjects'), store.state.sources.map(s => s.subject));
  options(form.querySelector('#topics'), store.state.sources.map(s => s.topic));
  form.onsubmit = event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    const id = source?.id ?? crypto.randomUUID();
    commit(state => source ? editSource(state, id, fields) : addSource(state, { id, ...fields }),
      'Source saved.', () => showSource(id));
  };
  dialog(source ? 'Edit source' : 'Add source', form);
}

function cardEditor(source, card, draft) {
  const form = $('card-editor').content.firstElementChild.cloneNode(true);
  const input = form.elements.sourceId;
  store.state.sources.forEach((s, i) => {
    const name = [s.subject, s.topic, s.title].filter(Boolean).join(' / ');
    input.add(new Option((i + 1) + '. ' + name, s.id));
  });
  input.value = source.id;
  const page = form.elements.page;
  function showExcerpt() {
    const doc = documentFor(input.value);
    form.querySelector('.written').textContent = page.value && doc ? doc.pages[Number(page.value)-1] : store.state.sources.find(s => s.id === input.value).text;
  }
  input.onchange = () => {
    const doc = documentFor(input.value);
    form.querySelector('#page-label').hidden = !doc;
    page.replaceChildren(new Option('Source notes (no page)', ''));
    doc?.pages.forEach((value,i) => { if (value.trim()) page.add(new Option(pageLabel(doc,i+1),String(i+1))); });
    showExcerpt();
  };
  page.onchange = showExcerpt;
  input.onchange();
  page.value = String(draft?.page ?? store.state.references.find(r => r.cardId === card?.id)?.page ?? '');
  showExcerpt();
  if (draft) {
    form.elements.question.value = draft.question;
    form.elements.answer.value = draft.answer;
    form.querySelector('details').open = true;
  }
  if (card) {
    form.elements.question.value = card.question;
    form.elements.answer.value = card.answer;
    form.querySelector('#preserved').hidden = false;
  }
  form.onsubmit = event => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    fields.page = fields.page ? Number(fields.page) : null;
    commit(state => card ? editCard(state, card.id, fields) :
      addCard(state, { id: crypto.randomUUID(), ...fields, now: Date.now() }),
    'Card saved.', () => showSource(fields.sourceId));
  };
  dialog(card ? 'Edit card' : 'Add card', form);
}

function documentFor(id) { return store.state.documents.find(d => d.sourceId === id); }

function referenceDetails(card) {
  const ref = store.state.references.find(r => r.cardId === card.id);
  const doc = documentFor(card.sourceId);
  if (!ref || !doc) return null;
  return el('details','notes citation',el('summary','',doc.filename + ' · ' + pageLabel(doc,ref.page)),
    el('p','written',doc.pages[ref.page-1]));
}

function importEditor() {
  const form = $('import-editor').content.firstElementChild.cloneNode(true);
  dialog('Import document', form);
  const file = form.querySelector('#document-file');
  const status = form.querySelector('#extract-status');
  const preview = form.querySelector('#import-preview');
  const select = form.querySelector('#import-page');
  const editor = form.querySelector('#import-text');
  const save = form.querySelector('#save-document');
  let draft, index = 0, controller;
  const active = () => modal.open && form.isConnected;
  modal.addEventListener('close', () => controller?.abort(), {once:true});
  function countText() {
    if (!draft) return;
    const size = draft.pages.reduce((n,p) => n+p.length,0);
    form.querySelector('#import-count').textContent = size.toLocaleString() + ' / ' + MAX_TEXT.toLocaleString() + ' characters · ' + draft.pages.filter(p => !p.trim()).length + ' blank pages';
    save.disabled = size > MAX_TEXT || !draft.pages.some(p => p.trim());
  }
  editor.oninput = () => { draft.pages[index] = editor.value; countText(); };
  select.onchange = () => { draft.pages[index] = editor.value; index = Number(select.value); editor.value = draft.pages[index]; countText(); };
  file.onchange = async () => {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    draft = null; preview.hidden = true; save.disabled = true; message('');
    if (!file.files[0]) { status.textContent = ''; return; }
    status.textContent = 'Extracting text…';
    try {
      const result = await extractFile(file.files[0], {signal:current.signal,progress:(n,total) => {
        if (active() && controller === current) status.textContent = 'Extracted ' + n + ' of ' + total + ' pages';
      }});
      if (!active() || controller !== current) return;
      draft = result; index = 0;
      form.elements.title.value = result.filename.replace(/\.[^.]+$/, '').slice(0,150) || 'Imported document';
      select.replaceChildren(...draft.pages.map((_,i) => new Option(pageLabel(draft,i+1),String(i))));
      editor.value = draft.pages[0]; preview.hidden = false; countText();
      status.textContent = 'Extraction ready. Review the text before saving.';
    } catch (error) {
      if (!active() || controller !== current) return;
      status.textContent = '';
      message(error.name === 'PasswordException' ? 'Password-protected PDF. Unlock a copy before importing.' : error.message, true);
    }
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!draft || save.disabled) return;
    draft.pages[index] = editor.value;
    const id = crypto.randomUUID();
    const fields = Object.fromEntries(new FormData(form));
    commit(state => importDocument(state,{...fields,id},draft),'Document imported.',() => showSource(id));
  };
}

function documentViewer(source) {
  const doc = documentFor(source.id);
  const select = el('select','');
  select.setAttribute('aria-label','Document page');
  doc.pages.forEach((_,i) => select.add(new Option(pageLabel(doc,i+1),String(i))));
  const passage = el('p','written doc-passage');
  const create = button('Create card from this page','btn primary',() => cardEditor(source,null,{page:Number(select.value)+1,question:'',answer:''}));
  select.onchange = () => {
    passage.textContent = doc.pages[Number(select.value)] || 'No extracted text on this page.';
    create.disabled = !doc.pages[Number(select.value)].trim();
  };
  select.onchange();
  dialog('Document preview',el('div','document-panel',el('p','sub',doc.filename),select,passage,create));
}

function suggestionDialog(source) {
  const doc = documentFor(source.id);
  const items = suggestions(doc,store.state.cards.filter(c => c.sourceId === source.id));
  const content = el('div','document-panel',el('p','sub','Local definition-based drafts. Check the original passage, edit the card and save only if useful.'));
  if (!items.length) content.append(el('p','','No new definition patterns found. Create a card from the document preview.'));
  for (const item of items) {
    const use = button('Edit & save card','btn outline',() => cardEditor(source,null,item));
    content.append(el('div','suggestion',el('p','tags',pageLabel(doc,item.page)),el('strong','written',item.question),
      el('p','written',item.answer),el('details','notes',el('summary','','Original passage'),el('p','written',item.excerpt)),use));
  }
  dialog('Suggested flashcards',content);
}

function confirmDelete(source, card) {
  const cards = card ? [card] : store.state.cards.filter(c => c.sourceId === source.id);
  const reviews = cards.reduce((sum,c) => sum + c.reviews, 0);
  const what = card ? 'card' : 'source';
  const label = card ? card.question : source.title;
  const impact = card ? count(reviews, 'review') : count(cards.length, 'card') + ' and ' + count(reviews, 'review');
  const remove = button('Delete ' + what, 'btn danger', () => {
    commit(state => card ? deleteCard(state, card.id) : deleteSource(state, source.id),
      titleCase(what) + ' deleted.', () => { if (!card) expanded.delete(source.id); });
  });
  const cancel = button('Cancel', 'btn outline cancel', () => modal.close());
  cancel.autofocus = true;
  dialog('Delete ' + what + '?', el('div', 'confirm',
    el('strong', 'excerpt', label),
    el('p', '', 'This permanently removes the ' + what + ' and its linked data (' + impact + ').'),
    el('div', 'end', cancel, remove)));
}

function summary(state) {
  const m = metrics(state, Date.now());
  return [count(m.sources, 'source'), count(m.cards, 'card'), count(m.reviews, 'review')].join(' · ');
}

function backups() {
  dialog('Backups', $('backups').content.cloneNode(true));
  $('present').textContent = 'Current workspace · ' + summary(store.state);
  $('download').onclick = () => {
    try {
      const file = new Blob([backup(store.state)], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const a = link('Download', '', url);
      a.download = 'learnflow-' + new Date().toISOString().replaceAll(':','-') + '.json';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) { message(error.message, true); }
  };
  const input = $('file');
  const consent = $('confirm');
  const restore = $('restore');
  const preview = $('preview');
  let candidate;
  let attempt = 0;
  input.onchange = async () => {
    const thisAttempt = ++attempt;
    candidate = null;
    preview.hidden = true;
    restore.disabled = true;
    consent.checked = false;
    message('');
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > MAX_BYTES) throw new Error('Choose a backup up to 16 MiB.');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (thisAttempt !== attempt || !input.isConnected || !modal.open) return;
      const { state, exportedAt } = readBackup(text);
      candidate = state;
      const when = exportedAt === null ? 'Recovered workspace' : 'Backup from ' + displayDate(exportedAt);
      $('incoming').textContent = when + ' · ' + summary(state);
      preview.hidden = false;
      consent.focus();
    } catch (error) {
      if (thisAttempt === attempt && input.isConnected && modal.open) message(error.message, true);
    }
  };
  consent.onchange = () => { restore.disabled = !consent.checked || !candidate; };
  restore.onclick = () => {
    if (!candidate || !consent.checked) return;
    const selected = candidate;
    commit(() => selected, 'Workspace restored.', () => {
      clearFilters();
      expanded.clear();
      revealed = false;
      location.hash = 'library';
    });
  };
}

function addExamples() {
  const id = crypto.randomUUID();
  commit(state => {
    const source = { id, subject: 'Astronomy', topic: 'Solar system', title: 'The solar system',
      text: examples.map(c => c.answer).join('\n\n') };
    return examples.reduce((next, c) => addCard(next, {
      id: crypto.randomUUID(), sourceId: id, question: c.question, answer: c.answer, now: Date.now()
    }), addSource(state, source));
  }, 'Added four example cards.', () => showSource(id));
}

function showSource(id) {
  clearFilters();
  expanded.add(id);
  requestAnimationFrame(() => {
    const target = [...$('sources').children].find(node => node.dataset.source === id);
    target?.querySelector('summary')?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  });
}

function clearFilters() {
  for (const field of ['query', 'subject', 'topic', 'status', 'kind']) filters.elements[field].value = '';
}

function updateFilters() {
  const data = store.state.sources;
  const { subject, topic } = filters.elements;
  options(subject, data.map(s => s.subject), 'All subjects');
  options(topic, data.filter(s => !subject.value || s.subject === subject.value).map(s => s.topic), 'All topics');
}

function cardRow(source, card, now) {
  const details = el('details', 'entry',
    el('summary', 'written', card.question),
    el('p', 'written', card.answer),
    el('p', 'sub', count(card.reviews, 'review') + ' · Next review ' + displayDate(card.due)));
  const ref = referenceDetails(card);
  if (ref) details.append(ref);
  const due = card.due <= now;
  const badge = el('span', due ? 'badge due' : 'badge', due ? 'Due now' : 'Scheduled');
  return el('div', 'row', details, badge,
    tool('Edit card', 'edit', () => cardEditor(source, card)),
    tool('Delete card', 'trash', () => confirmDelete(source, card)));
}

function sourceGroup({source, cards, total}, now, filtered) {
  const tags = [source.subject, source.topic].filter(Boolean).join(' / ');
  const info = el('span', 'source-info', el('strong', '', source.title));
  if (tags) info.prepend(el('span', 'tags', tags));
  const size = total === cards.length ? count(total, 'card') : cards.length + ' of ' + count(total, 'card');
  const toggle = el('summary', 'source-title', info, el('span', 'sub', size));
  const details = el('details', 'group', toggle);
  details.open = filtered || expanded.has(source.id);
  const actions = el('div', 'manage',
    button('Add card', 'btn dark', () => cardEditor(source), 'plus'),
    button('Edit source', 'subtle', () => sourceEditor(source), 'edit'),
    button('Delete source', 'subtle remove', () => confirmDelete(source), 'trash'));
  const notes = el('details', 'notes', el('summary', '', 'View source notes'), el('p', 'written', source.text));
  const doc = documentFor(source.id);
  if (doc) {
    info.prepend(el('span','sub', doc.kind.toUpperCase() + ' · ' + count(doc.pages.length,doc.kind === 'pdf' ? 'page' : 'excerpt')));
    actions.append(button('View document','subtle',() => documentViewer(source)),button('Suggest cards','subtle',() => suggestionDialog(source)));
  }
  const list = el('div', 'card-list');
  function populate() {
    if (details.open && !list.childElementCount) {
      if (cards.length) list.append(...cards.map(c => cardRow(source, c, now)));
      else list.append(el('p', 'sub first', 'Add a card to start practicing this source.'));
    }
  }
  details.ontoggle = () => {
    if (!details.isConnected) return;
    if (!filtered) {
      if (details.open) expanded.add(source.id);
      else expanded.delete(source.id);
    }
    populate();
  };
  details.append(actions, notes, list);
  details.dataset.source = source.id;
  populate();
  return details;
}

function renderSources() {
  const state = store.state;
  const fields = Object.fromEntries(new FormData(filters));
  const filtered = Object.values(fields).some(Boolean);
  $('clear').disabled = !filtered;
  const target = $('sources');
  const now = Date.now();
  const matches = searchLibrary(state, fields, now);
  const total = matches.reduce((sum,g) => sum + g.cards.length, 0);
  $('result-count').textContent = filtered ? count(matches.length, 'source') + ' · ' + count(total, 'card') : '';
  if (!state.sources.length) {
    target.replaceChildren(empty('notes', 'Add your first notes',
      'A source is a set of notes. Save one, then write a flashcard for each idea you want to remember.',
      button('Add a source', 'btn dark', () => sourceEditor(), 'plus'),
      button('Try 4 example cards', 'subtle', addExamples)));
  } else if (!matches.length) {
    target.replaceChildren(empty('cards', 'No matches', 'Try fewer filters or a different search.',
      button('Clear filters', 'btn outline', resetSearch)));
  } else {
    target.replaceChildren(...matches.reverse().map(group => sourceGroup(group, now, filtered)));
  }
}

function resetSearch() {
  clearFilters();
  updateFilters();
  renderSources();
  filters.elements.query.focus();
}

function renderLibrary(m) {
  const stats = [['Sources',m.sources],['Cards',m.cards],['Reviews',m.reviews],['Due now',m.due]];
  $('summary').replaceChildren(...stats.map(([label, n]) => el('div', 'stat', el('span','',label), el('strong','',String(n)))));
  if (m.due) $('summary').append(link('Review now →', 'btn dark', '#review'));
  filters.hidden = !m.sources;
  updateFilters();
  renderSources();
}

function renderReview(now) {
  const state = store.state;
  const queue = dueCards(state, now);
  const target = $('queue');
  const card = queue[0];
  if (cardInView !== card?.id) revealed = false;
  cardInView = card?.id;
  if (!card) {
    const hasCards = !!state.cards.length;
    target.replaceChildren(empty('calendar', hasCards ? 'You’re caught up' : 'No cards yet',
      hasCards ? 'Next review ' + displayDate(nextDue) + '.' : 'Add a source and a flashcard in your library.',
      link(hasCards ? 'View history' : 'Open library', 'btn dark', hasCards ? '#history' : '#library')));
    target.firstElementChild.tabIndex = -1;
    return;
  }

  const source = state.sources.find(s => s.id === card.sourceId);
  const root = el('div', 'review-card',
    el('div','review-meta',el('span','tags',source.title),el('span','sub', count(queue.length, 'card') + ' due')),
    el('h2','written',card.question));
  if (!revealed) {
    root.append(button('Reveal answer', 'btn primary big', () => {
      revealed = true;
      renderReview(Date.now());
      const answer = $('queue').querySelector('.solution');
      if (answer) answer.focus();
    }, 'flip'));
  } else {
    const answer = el('p','written solution',card.answer);
    answer.tabIndex = -1;
    root.append(answer, el('details','notes',el('summary','','View source notes'),el('p','written',source.text)),
      el('p','sub','How well did you remember?'));
    const ref = referenceDetails(card);
    if (ref) root.append(ref);
    const controls = el('div','ratings');
    for (const rating of RATINGS) {
      const interval = schedule(card.interval, rating);
      const rate = button(titleCase(rating), 'btn outline ' + rating, () => {
        commit(s => reviewCard(s, card.id, rating, Date.now()), 'Review saved.', () => {
          revealed = false;
          requestAnimationFrame(() => $('queue').querySelector('button,.empty')?.focus());
        });
      });
      rate.append(el('small','',interval ? count(interval, 'day') : '10 min'));
      controls.append(rate);
    }
    root.append(controls);
  }
  target.replaceChildren(root);
}


function startQuiz() {
  const bank=questionBank(store.state);
  if (!bank.length) { message('Add flashcards before starting a quiz.',true); return; }
  quizSession={bank,index:0,correct:0,attempted:0,mode:'written',answered:false};
  renderQuiz();
}
function renderQuiz() {
  const root=$('quiz-content');
  if(!quizSession) {
    const gaps=knowledgeGaps(store.state).slice(0,8);
    root.replaceChildren(el('p','sub','Practice without changing spaced-review schedules. Answers stay in memory only; no quiz responses are uploaded or saved.'),
      button('Start practice quiz','btn primary',startQuiz),
      el('h2','','Knowledge gaps'),
      ...(gaps.length?gaps.map(g=>el('div','row',el('div','entry',el('strong','written',g.question),el('p','sub',g.source+' · '+g.reason)))):
        [el('p','sub','No flashcards yet.')]));
    return;
  }
  const session=quizSession;
  if(session.index>=session.bank.length){
    root.replaceChildren(el('h2','','Practice complete'),
      el('p','',session.correct+' strong or correct answers out of '+session.attempted+'. This is a practice estimate, not an AI grade.'),
      button('Start again','btn primary',startQuiz),button('View gaps','btn outline',()=>{quizSession=null;renderQuiz();}));
    return;
  }
  const card=session.bank[session.index];
  const options=choicesFor(session.bank,card.id);
  const title=el('h2','written',card.question);
  const status=el('p','sub','Question '+(session.index+1)+' of '+session.bank.length+' · '+card.source+(card.page?' · Page '+card.page:''));
  const controls=el('div','manage');
  const written=button('Written answer','btn outline',()=>{session.mode='written';renderQuiz();});
  const multiple=button('Multiple choice','btn outline',()=>{session.mode='choice';renderQuiz();});
  multiple.disabled=!options;
  controls.append(written,multiple);
  const response=el('div','document-panel');
  const feedback=el('div','document-panel');
  function finish(actual,isChoice=false){
    if(session.answered)return;
    session.answered=true;
    const result=scoreAnswer(card.answer,actual);
    const correct=isChoice?actual===card.answer:result.score>=.8;
    session.attempted++;if(correct)session.correct++;
    feedback.append(el('strong','',isChoice?(correct?'Correct':'Incorrect'):result.label+' ('+Math.round(result.score*100)+'% token recall)'),
      el('p','written','Expected: '+card.answer),
      el('details','notes',el('summary','','View source evidence'),el('p','written',card.excerpt||'No source text available.')),
      el('p','sub',isChoice?'Options come from other cards; plausible alternatives are not guaranteed.':'Word overlap is a rough self-check, not semantic grading. Verify meaning against the source.'),
      button('Next question','btn primary',()=>{session.index++;session.answered=false;renderQuiz();}));
  }
  if(session.mode==='choice'&&options){
    for(const choice of options)response.append(button(choice,'btn outline',()=>{if(session.answered)return;finish(choice,true);}));
  }else{
    const textarea=el('textarea','');textarea.rows=4;textarea.maxLength=4000;textarea.placeholder='Recall the answer in your own words';
    const submit=button('Check answer','btn primary',()=>finish(textarea.value));
    response.append(textarea,submit);
  }
  root.replaceChildren(status,title,controls,response,feedback);
}

function renderHistory(m) {
  const { cards, history } = store.state;
  const groups = studySessions(store.state);
  const target = $('sessions');
  target.replaceChildren();
  const older = m.reviews - history.length;
  if (older) target.append(el('p', 'legacy', count(older, 'review') + ' from an earlier version · No session timestamps available.'));
  if (!groups.length) {
    target.append(empty('calendar', 'No recorded sessions yet', 'Rate a card to record your first session.',
      link('Open review', 'btn dark', '#review')));
    return;
  }
  const lookup = new Map(cards.map(c => [c.id, c.question]));
  for (const session of groups) {
    const breakdown = RATINGS.map(r => titleCase(r) + ' ' + session[r]).join(' · ');
    const title = el('summary', 'source-title',
      el('span', 'source-info', el('strong','', displayDate(session.start)), el('span','sub',breakdown)),
      el('span', 'sub', count(session.entries.length, 'review')));
    const group = el('details','group', title);
    group.ontoggle = () => {
      if (!group.open || group.childElementCount > 1) return;
      for (const entry of session.entries) {
        group.append(el('div', 'row', el('div','entry',
          el('p','sub',displayDate(entry.at)),el('p','written',lookup.get(entry.cardId))),
          el('span','badge',titleCase(entry.rating))));
      }
    };
    target.append(group);
  }
}

function render() {
  if (blocked) return;
  const now = Date.now();
  const m = metrics(store.state, now);
  const view = route();
  nextDue = store.state.cards.reduce((min,c) => c.due > now ? Math.min(c.due, min) : min, Infinity);
  $('due-count').textContent = m.due;
  for (const name of routes) {
    $(name).hidden = view !== name;
    const nav = document.querySelector('nav a[href="#' + name + '"]');
    if (view === name) nav.setAttribute('aria-current','page');
    else nav.removeAttribute('aria-current');
  }
  // Remove hidden study material so a later deletion or restore leaves no stale cards in the page.
  if (view !== 'library') $('sources').replaceChildren();
  if (view !== 'review') $('queue').replaceChildren();
  if (view !== 'history') $('sessions').replaceChildren();
  if (view === 'quiz') renderQuiz();
  if (view === 'library') renderLibrary(m);
  else if (view === 'review') renderReview(now);
  else if (view === 'history') renderHistory(m);
}

function refresh() {
  checkFresh();
  if (!blocked && !modal.open && Date.now() >= nextDue) render();
}

$('reload').onclick = () => location.reload();
$('close').onclick = () => modal.close();
modal.addEventListener('close', () => {
  if (!modal.open) $('body').replaceChildren();
});
$('backup').onclick = backups;
$('import-document').onclick = importEditor;
$('new-source').onclick = () => sourceEditor();
$('clear').onclick = resetSearch;
filters.onsubmit = e => e.preventDefault();
filters.elements.query.oninput = renderSources;
filters.onchange = e => {
  if (e.target === filters.elements.subject) {
    filters.elements.topic.value = '';
    updateFilters();
  }
  if (e.target !== filters.elements.query) renderSources();
};
try {
  store = openWorkspace(localStorage);
} catch {
  block('Cannot read this workspace. Saving is disabled to protect existing data. Check storage permissions or see the guide.');
  $('warning').append(link('Storage help', 'subtle', '/guide/#backups'));
}

if (store) {
  $('backup').disabled = false;
  render();
  window.addEventListener('hashchange', () => {
    if (modal.open) modal.close();
    revealed = false;
    render();
    $(route() + '-title').focus({ preventScroll: true });
    window.scrollTo(0,0);
  });
  window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) checkFresh(); });
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', refresh);
  setInterval(refresh, 15_000);
}
