export function newState(){return {version:1,sources:[],cards:[]}}

function clean(value,max){if(typeof value!=="string"||!value.trim()||value.trim().length>max)throw new Error("Enter text between 1 and "+max+" characters.");return value.trim()}

export function addSource(state,{id,title,text}){if(!id||state.sources.some(s=>s.id===id))throw new Error("Invalid source ID.");return {...state,sources:[...state.sources,{id,title:clean(title,150),text:clean(text,50000)}]}}

export function addCard(state,{id,sourceId,question,answer,now}){if(!id||state.cards.some(c=>c.id===id)||!state.sources.some(s=>s.id===sourceId)||!Number.isFinite(now))throw new Error("Invalid card or source.");return {...state,cards:[...state.cards,{id,sourceId,question:clean(question,1000),answer:clean(answer,4000),due:now,interval:0,reviews:0,lastRating:null}]}}

export function dueCards(state,now){return state.cards.filter(c=>c.due<=now).sort((a,b)=>a.due-b.due||a.id.localeCompare(b.id))}

export function reviewCard(state,id,rating,now){const card=state.cards.find(c=>c.id===id);if(!card||card.due>now||!Number.isFinite(now)||!["again","hard","good","easy"].includes(rating))throw new Error("Invalid or premature review.");const day=86400000;let interval;if(rating==="again")interval=0;else if(rating==="hard")interval=Math.max(1,Math.ceil(card.interval*1.2));else if(rating==="good")interval=Math.max(1,Math.ceil(card.interval*2));else interval=Math.max(3,Math.ceil(card.interval*3));interval=Math.min(365,interval);return {...state,cards:state.cards.map(c=>c.id===id?{...c,interval,due:now+(rating==="again"?600000:interval*day),reviews:c.reviews+1,lastRating:rating}:c)}}

export function metrics(state,now){return {sources:state.sources.length,cards:state.cards.length,due:dueCards(state,now).length,reviews:state.cards.reduce((sum,c)=>sum+c.reviews,0)}}

export function validState(s){if(!s||s.version!==1||!Array.isArray(s.sources)||!Array.isArray(s.cards))return false;const ids=new Set();for(const x of s.sources){if(!x||typeof x.id!=="string"||!x.id||ids.has(x.id)||typeof x.title!=="string"||!x.title.trim()||x.title.length>150||typeof x.text!=="string"||!x.text.trim()||x.text.length>50000)return false;ids.add(x.id)}const cards=new Set();for(const c of s.cards){if(!c||typeof c.id!=="string"||!c.id||cards.has(c.id)||!ids.has(c.sourceId)||typeof c.question!=="string"||!c.question.trim()||c.question.length>1000||typeof c.answer!=="string"||!c.answer.trim()||c.answer.length>4000||!Number.isFinite(c.due)||!Number.isInteger(c.interval)||c.interval<0||c.interval>365||!Number.isInteger(c.reviews)||c.reviews<0||![null,"again","hard","good","easy"].includes(c.lastRating))return false;cards.add(c.id)}return true}
