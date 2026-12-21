// v0.4 offline assessment: deterministic, source-linked; no remote AI claims.
const fold = value => String(value).normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const tokens = value => new Set(fold(value).split(' ').filter(x => x.length > 2));
export function scoreAnswer(expected, actual) {
  const a=tokens(expected), b=tokens(actual);
  if (!fold(actual)) return {score:0, label:'No answer', matched:0, total:a.size};
  if (fold(actual)===fold(expected)) return {score:1,label:'Exact match',matched:a.size,total:a.size};
  let matched=0; for(const t of a) if(b.has(t)) matched++;
  const score=a.size ? matched/a.size : 0;
  return {score,matched,total:a.size,label:score>=.8?'Strong overlap':score>=.45?'Partial overlap':'Low overlap'};
}
export function questionBank(state,{sourceId='',limit=40}={}) {
  const sources=new Map(state.sources.map(s=>[s.id,s]));
  const docs=new Map(state.documents.map(d=>[d.sourceId,d]));
  const refs=new Map(state.references.map(r=>[r.cardId,r.page]));
  return state.cards.filter(c=>!sourceId||c.sourceId===sourceId).slice(0,limit).map(c=>{
    const source=sources.get(c.sourceId),doc=docs.get(c.sourceId),page=refs.get(c.id);
    return {id:c.id,sourceId:c.sourceId,question:c.question,answer:c.answer,
      source:source?.title??'',page:page??null,excerpt:page&&doc?doc.pages[page-1]:source?.text??'',
      reviews:c.reviews,lastRating:c.lastRating,due:c.due};
  });
}
export function choicesFor(bank,cardId) {
  const card=bank.find(c=>c.id===cardId);
  if(!card) throw Error('Unknown question');
  const used=new Set([fold(card.answer)]);
  const alternatives=[];
  for(const candidate of bank) {
    const value=fold(candidate.answer);
    if(candidate.id===card.id||!value||used.has(value))continue;
    used.add(value);alternatives.push(candidate.answer);
    if(alternatives.length===3)break;
  }
  if(alternatives.length<2)return null; // No misleading synthetic distractors.
  const options=[card.answer,...alternatives];
  const offset=Array.from(card.id).reduce((sum,c)=>sum+c.charCodeAt(0),0)%options.length;
  return [...options.slice(offset),...options.slice(0,offset)];
}
export function knowledgeGaps(state,now=Date.now()) {
  const sources=new Map(state.sources.map(s=>[s.id,s.title]));
  return state.cards.map(c=>({
    id:c.id,sourceId:c.sourceId,source:sources.get(c.sourceId)??'Unknown source',
    question:c.question, reviews:c.reviews,due:c.due,
    priority:(c.lastRating==='again'?4:c.lastRating==='hard'?3:c.reviews===0?2:0)+(c.due<=now?2:0),
    reason:c.lastRating==='again'?'Previously forgotten':c.lastRating==='hard'?'Previously difficult':c.reviews===0?'Not yet practiced':c.due<=now?'Due for review':'On schedule'
  })).sort((a,b)=>b.priority-a.priority||a.question.localeCompare(b.question));
}
