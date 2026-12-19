import { validDocument, duplicateDocument } from './documents.mjs';
export const RATINGS = ['again', 'hard', 'good', 'easy'];
export const DAY = 86_400_000;
export const SESSION_GAP = 30 * 60_000;

export function newState() {
  return { version: 3, sources: [], cards: [], history: [], documents: [], references: [] };
}

const hasText = (value, limit) => typeof value === 'string' && value.length <= limit && !!value.trim();
const isId = id => hasText(id, 128) && !/[\x00-\x1f\x7f]/.test(id) && id.trim() === id;
const isTime = value => Number.isSafeInteger(value) && value >= 0 && value <= 8_640_000_000_000_000;
const isTag = value => value === '' || (hasText(value, 80) && value === normalizeTag(value));
const shape = (obj, keys) => !!obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));
const fold = text => text.normalize('NFC').toLowerCase();

function clean(value, max, label) {
  if (!hasText(value, max)) throw new Error(label + ' must contain 1 to ' + max + ' characters.');
  return value.trim();
}

function normalizeTag(value = '') {
  if (typeof value !== 'string') throw new Error('Invalid subject or topic.');
  return value.trim().replace(/\s+/gu, ' ').normalize('NFC');
}

function tag(value, existing) {
  const name = normalizeTag(value);
  if (!isTag(name)) throw new Error('Subjects and topics can have up to 80 characters.');
  return existing.find(label => fold(label) === fold(name)) ?? name;
}

function sourceFields(state, fields) {
  const subject = tag(fields.subject, state.sources.map(s => s.subject));
  const topic = tag(fields.topic, state.sources.filter(s => s.subject === subject).map(s => s.topic));
  return { title: clean(fields.title, 150, 'Title'), text: clean(fields.text, 50000, 'Notes'), subject, topic };
}

function cardFields(state, fields) {
  if (!state.sources.some(s => s.id === fields.sourceId)) throw new Error('Choose an existing source.');
  return {
    sourceId: fields.sourceId,
    question: clean(fields.question, 1000, 'Question'),
    answer: clean(fields.answer, 4000, 'Answer')
  };
}

function find(items, id) {
  const item = items.find(row => row.id === id);
  if (!item) throw new Error('This item no longer exists.');
  return item;
}

function assertNew(items, id) {
  if (!isId(id) || items.some(row => row.id === id)) throw new Error('Invalid or duplicate identifier.');
}

export function addSource(state, fields) {
  assertNew(state.sources, fields.id);
  return { ...state, sources: [...state.sources, { id: fields.id, ...sourceFields(state, fields) }] };
}

export function editSource(state, id, fields) {
  const old = find(state.sources, id);
  const changes = sourceFields(state, { ...old, ...fields });
  return { ...state, sources: state.sources.map(s => s === old ? { id, ...changes } : s) };
}

export function addCard(state, fields) {
  assertNew(state.cards, fields.id);
  if (!isTime(fields.now)) throw new Error('Invalid creation date.');
  const card = { id: fields.id, ...cardFields(state, fields),
    due: fields.now, interval: 0, reviews: 0, lastRating: null };
  return withReference({ ...state, cards: [...state.cards, card] }, card, fields.page);
}

export function editCard(state, id, fields) {
  const old = find(state.cards, id);
  const changes = cardFields(state, { ...old, ...fields });
  const card = { ...old, ...changes };
  const page = fields.page === undefined && old.sourceId === card.sourceId ? state.references.find(r => r.cardId === id)?.page : fields.page;
  return withReference({ ...state, cards: state.cards.map(c => c === old ? card : c) }, card, page);
}

function withoutCards(state, ids) {
  return { ...state, cards: state.cards.filter(c => !ids.has(c.id)),
    history: state.history.filter(entry => !ids.has(entry.cardId)), references: state.references.filter(r => !ids.has(r.cardId)) };
}

export function deleteCard(state, id) {
  find(state.cards, id);
  return withoutCards(state, new Set([id]));
}

export function deleteSource(state, id) {
  find(state.sources, id);
  const ids = new Set(state.cards.filter(c => c.sourceId === id).map(c => c.id));
  return { ...withoutCards(state, ids), sources: state.sources.filter(s => s.id !== id), documents: state.documents.filter(d => d.sourceId !== id) };
}

export function importDocument(state, fields, draft) {
  const document = { ...draft, sourceId: fields.id };
  if (!validDocument(document)) throw new Error('Invalid document.');
  if (duplicateDocument(state.documents, document)) throw new Error('This extracted document is already in your library.');
  const text = document.pages.join('\n\n').trim();
  // Keep the full page text independently. Source notes display a bounded editable copy.
  const next = addSource(state, { ...fields, text: text.slice(0,50000) });
  return { ...next, documents: [...state.documents, document] };
}

function withReference(state, card, page) {
  const references = state.references.filter(r => r.cardId !== card.id);
  if (page !== undefined && page !== null && page !== '') {
    const doc = state.documents.find(d => d.sourceId === card.sourceId);
    if (!doc || !Number.isInteger(page) || page < 1 || page > doc.pages.length || !doc.pages[page-1].trim()) throw new Error('Choose a readable document page.');
    references.push({ cardId: card.id, page });
  }
  return { ...state, references };
}

export function dueCards(state, now) {
  return state.cards.filter(c => c.due <= now).sort((a, b) => a.due - b.due || a.id.localeCompare(b.id));
}

export function schedule(interval, rating) {
  switch (rating) {
    case 'again': return 0;
    case 'hard': return Math.min(365, Math.max(1, Math.ceil(interval * 1.2)));
    case 'good': return Math.min(365, Math.max(1, interval * 2));
    case 'easy': return Math.min(365, Math.max(3, interval * 3));
    default: throw new Error('Choose a valid rating.');
  }
}

export function reviewCard(state, id, rating, now) {
  const card = find(state.cards, id);
  if (!isTime(now) || card.due > now) throw new Error('This card is not due yet.');
  const interval = schedule(card.interval, rating);
  const due = now + (interval * DAY || 600_000);
  if (!isTime(due)) throw new Error('Invalid review date.');
  const update = { ...card, due, interval, reviews: card.reviews + 1, lastRating: rating };
  return { ...state, cards: state.cards.map(c => c === card ? update : c),
    history: [...state.history, { cardId: id, at: now, rating }] };
}

export function metrics(state, now) {
  return {
    sources: state.sources.length,
    cards: state.cards.length,
    due: state.cards.reduce((sum, c) => sum + Number(c.due <= now), 0),
    reviews: state.cards.reduce((sum, c) => sum + c.reviews, 0)
  };
}

// A source match includes its cards. A card-only match includes just the matching cards.
export function searchLibrary(state, { query = '', subject = '', topic = '', status = '', kind = '' }, now) {
  const term = fold(query.trim());
  const bySource = new Map();
  for (const card of state.cards) {
    if (!bySource.has(card.sourceId)) bySource.set(card.sourceId, []);
    bySource.get(card.sourceId).push(card);
  }
  const groups = [];
  for (const source of state.sources) {
    if ((subject && source.subject !== subject) || (topic && source.topic !== topic)) continue;
    const all = bySource.get(source.id) ?? [];
    const document = state.documents.find(d => d.sourceId === source.id);
    if (kind && (document?.kind ?? 'notes') !== kind) continue;
    const sourceMatch = !term || [source.title, source.text, source.subject, source.topic, document?.filename ?? '', ...(document?.pages ?? [])]
      .some(value => fold(value).includes(term));
    const cards = all.filter(card => {
      if (status === 'due' && card.due > now) return false;
      if (status === 'scheduled' && card.due <= now) return false;
      return sourceMatch || fold(card.question).includes(term) || fold(card.answer).includes(term);
    });
    if (cards.length || (!status && sourceMatch)) groups.push({ source, cards, total: all.length });
  }
  return groups;
}

export function studySessions(state) {
  const sessions = [];
  for (const entry of [...state.history].sort((a, b) => a.at - b.at)) {
    let current = sessions.at(-1);
    if (!current || entry.at - current.end >= SESSION_GAP) {
      current = { start: entry.at, end: entry.at, entries: [], again: 0, hard: 0, good: 0, easy: 0 };
      sessions.push(current);
    }
    current.end = entry.at;
    current[entry.rating]++;
    current.entries.push(entry);
  }
  return sessions.reverse();
}

// Reject unknown fields and malformed relationships before data reaches storage or the UI.
export function validState(state) {
  if (!shape(state, ['version','sources','cards','history','documents','references']) || state.version !== 3 ||
      !Array.isArray(state.documents) || !Array.isArray(state.references) ||
      !Array.isArray(state.sources) || !Array.isArray(state.cards) || !Array.isArray(state.history)) return false;
  const ids = new Set();
  for (const s of state.sources) {
    if (!shape(s, ['id','title','text','subject','topic']) || !isId(s.id) || ids.has(s.id) ||
        !hasText(s.title, 150) || !hasText(s.text, 50000) || !isTag(s.subject) || !isTag(s.topic)) return false;
    ids.add(s.id);
  }
  const cards = new Map();
  let total = 0;
  for (const c of state.cards) {
    if (!shape(c, ['id','sourceId','question','answer','due','interval','reviews','lastRating']) ||
        !isId(c.id) || cards.has(c.id) || !ids.has(c.sourceId) ||
        !hasText(c.question, 1000) || !hasText(c.answer, 4000) || !isTime(c.due) ||
        !Number.isInteger(c.interval) || c.interval < 0 || c.interval > 365 ||
        !Number.isSafeInteger(c.reviews) || c.reviews < 0 ||
        (c.reviews === 0 ? c.lastRating !== null : !RATINGS.includes(c.lastRating)) ||
        (c.interval === 0) !== (c.lastRating === null || c.lastRating === 'again')) return false;
    total += c.reviews;
    if (!Number.isSafeInteger(total)) return false;
    cards.set(c.id, { card: c, count: 0, last: null });
  }
  for (const event of state.history) {
    if (!shape(event, ['cardId','at','rating']) || !cards.has(event.cardId) ||
        !isTime(event.at) || !RATINGS.includes(event.rating)) return false;
    const info = cards.get(event.cardId);
    if (++info.count > info.card.reviews || event.at >= info.card.due ||
        (info.last && event.at <= info.last.at)) return false;
    info.last = event;
  }
  for (const { card, last } of cards.values()) {
    if (last && (last.rating !== card.lastRating || last.at + (card.interval * DAY || 600_000) !== card.due)) return false;
  }
  const docs = new Map();
  for (const d of state.documents) {
    if (!validDocument(d) || !ids.has(d.sourceId) || docs.has(d.sourceId)) return false;
    docs.set(d.sourceId,d);
  }
  const refs = new Set();
  for (const r of state.references) {
    if (!shape(r,['cardId','page']) || refs.has(r.cardId)) return false;
    const doc = docs.get(cards.get(r.cardId)?.card.sourceId);
    if (!doc || !Number.isInteger(r.page) || r.page < 1 || r.page > doc.pages.length || !doc.pages[r.page-1].trim()) return false;
    refs.add(r.cardId);
  }
  return true;
}

export function upgrade(value) {
  let state = value;
  if (value?.version === 1 && shape(value, ['version','sources','cards']) &&
      Array.isArray(value.sources) && value.sources.every(s => shape(s, ['id','title','text']))) {
    state = { version: 2, sources: value.sources.map(s => ({ ...s, subject: '', topic: '' })),
      cards: value.cards, history: [] };
  }
  if (state?.version === 2 && shape(state, ['version','sources','cards','history'])) state = { ...state, version: 3, documents: [], references: [] };
  if (!validState(state)) throw new Error('Unsupported or damaged LearnFlow workspace.');
  return state;
}
