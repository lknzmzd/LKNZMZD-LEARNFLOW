export const MAX_FILE = 20 * 1024 * 1024;
export const MAX_PAGES = 100;
export const MAX_TEXT = 50000;
const normalized = s => s.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();

export function validDocument(d) {
  return !!d && typeof d === 'object' && Object.keys(d).length === 4 &&
    typeof d.sourceId === 'string' && ['pdf','text','markdown'].includes(d.kind) &&
    typeof d.filename === 'string' && !!d.filename.trim() && d.filename.length <= 255 &&
    Array.isArray(d.pages) && d.pages.length > 0 && d.pages.length <= MAX_PAGES &&
    (d.kind === 'pdf' || d.pages.length === 1) &&
    d.pages.every(p => typeof p === 'string') &&
    d.pages.some(p => p.trim()) && d.pages.reduce((n,p) => n+p.length,0) <= MAX_TEXT;
}

export function duplicateDocument(documents, candidate) {
  const identity = d => JSON.stringify(d.pages.map(normalized));
  const value = identity(candidate);
  return documents.some(d => identity(d) === value);
}

export const pageLabel = (d, page) => d.kind === 'pdf' ? 'Page ' + page : 'Text excerpt';

export function suggestions(document, existing = [], limit = 30) {
  const seen = new Set(existing.map(c => normalized(c.question)));
  const items = [];
  for (const [i, passage] of document.pages.entries()) {
    // Match explicit definitions, including Markdown bold terms and definition lists.
    for (const raw of passage.split(/\n+|(?<=[.!?])\s+/u)) {
      const line = raw.trim().replace(/^[-*]\s+/, '').replace(/\*\*/g, '');
      const m = line.match(/^([\p{L}\p{N}][\p{L}\p{N} ()/,+-]{1,78}?)(?:\s*[:–—]\s*|\s+(?:is|are|means|refers to)\s+)(.{8,420})$/iu);
      if (!m || m[1].split(/\s+/).length > 10) continue;
      const question = 'What is meant by “' + m[1].trim() + '”?';
      const answer = m[2].trim();
      if (seen.has(normalized(question))) continue;
      seen.add(normalized(question));
      items.push({ question, answer, page: i+1, excerpt: raw.trim() });
      if (items.length >= limit) return items;
    }
  }
  return items;
}

export async function extractFile(file, { loadPdf = () => import('/vendor/pdfjs/legacy/build/pdf.mjs'), progress = () => {}, signal } = {}) {
  const check = () => { if (signal?.aborted) throw new DOMException('Import cancelled.', 'AbortError'); };
  check();
  if (!file || !file.size || file.size > MAX_FILE) throw new Error('Choose a nonempty file up to 20 MiB.');
  const ext = file.name.split('.').pop().toLowerCase();
  if (!['pdf','txt','md','markdown'].includes(ext)) throw new Error('Choose PDF, TXT or Markdown.');
  const data = new Uint8Array(await file.arrayBuffer());
  check();
  let pages;
  if (ext !== 'pdf') {
    const value = new TextDecoder('utf-8', { fatal: true }).decode(data).replace(/\r\n?/g, '\n');
    if (value.includes('\0')) throw new Error('Choose a UTF-8 text file.');
    pages = [value];
  } else {
    if (!new TextDecoder().decode(data.slice(0,1024)).includes('%PDF-')) throw new Error('File is not a PDF.');
    const pdfjs = await loadPdf();
    check();
    if (typeof window !== 'undefined') pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/legacy/build/pdf.worker.mjs';
    const task = pdfjs.getDocument({ data, isEvalSupported:false, useWasm:false, disableFontFace:true,
      useSystemFonts:false, stopAtErrors:true,
      ...(typeof window !== 'undefined' ? { cMapUrl:'/vendor/pdfjs/cmaps/', cMapPacked:true,
        standardFontDataUrl:'/vendor/pdfjs/standard_fonts/', useWorkerFetch:true } : {}) });
    const abort = () => { void task.destroy().catch(() => {}); };
    signal?.addEventListener('abort', abort, {once:true});
    const timer = setTimeout(abort, 60_000);
    try {
      const pdf = await task.promise;
      if (pdf.numPages > MAX_PAGES) throw new Error('PDF exceeds 100 pages. Split it first.');
      pages = [];
      let size = 0;
      for (let n=1;n<=pdf.numPages;n++) {
        check();
        const page = await pdf.getPage(n);
        const content = await page.getTextContent();
        const text = content.items.map(it => typeof it.str === 'string' ? it.str + (it.hasEOL ? '\n' : ' ') : '').join('').trim();
        if ((size += text.length) > MAX_TEXT) throw new Error('Extracted text exceeds 50,000 characters. Split the document first.');
        pages.push(text);
        progress(n,pdf.numPages);
        page.cleanup();
      }
    } finally { clearTimeout(timer); signal?.removeEventListener('abort',abort); await task.destroy().catch(() => {}); }
  }
  check();
  const result = { sourceId:'preview', filename:file.name.slice(0,255), kind:ext==='pdf'?'pdf':ext==='txt'?'text':'markdown', pages };
  if (!validDocument(result)) throw new Error('No readable text, or more than 50,000 characters. Scanned PDFs require OCR before import.');
  return result;
}
