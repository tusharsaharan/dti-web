// Local browser counterparts to CollegeNotificationContext and the Attune typing pad.
// Keep the ranker independent of sender names. They may contain misleading group titles.
const topic = /\b(?:exam\w*|viva\w*|practical\w*|lectur\w*|class(?:es)?|lab\w*|attendance|submission\w*|registration\w*|assignment\w*|deadline\w*|interview\w*|placement\w*|timetable|quiz\w*|assessment\w*|office hours)\b/u;
const update = /\b(?:cancell?ed|cancel\s+(?:hai|hoga|hogi|ho gaya|ho gayi)|rescheduled|postponed|shifted|moved|relocated|changed|extended|revised|preponed|badal\w*|badla|badli)\b/u;
const noEvent = /^(?:(?:today|tomorrow|tonight)\s*[:,]?\s+)?(?:there\s+(?:is|will be)\s+)?no\s+(?:[a-z]+\s+){0,2}(?:class(?:es)?|lab|lecture|exam|viva)(?:\s+(?:today|tomorrow|tonight))?[.!]*$|^(?:aaj|kal)\s+(?:k[iae]\s+)?(?:[a-z]+\s+){0,2}(?:class|lab|viva|exam|lecture)\s+(?:nahi|nahin|nhi)\s+(?:hai|hoga|hogi|honge)[.!]*$/u;
const deadline = /\b(?:deadline|due|last (?:day|date)|closes?)\b|\b(?:submit|upload|register|jama)\b.{0,55}\b(?:by|before|tak|today|tonight|aaj|kal)\b/u;
const dates = /\b(?:aaj|today|tonight|tomorrow|tmrw|tomrrow|tomorow|tommorow|next|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/u;
const clocks = /\b(?:[01]?\d|2[0-3])(?::[0-5]\d)?\s*(?:am|pm|baje)\b|\b(?:[01]?\d|2[0-3]):[0-5]\d\b|\b(?:at|by|before)\s+(?:[01]?\d|2[0-3])\b/u;
const location = /\b(?:room|hall|block|venue|auditorium|classroom|online|zoom|meet)\b|\b[a-z]{1,3}\s*-\s*\d{2,4}\b/u;
const question = /[?？]|^(?:when|where|why|who|how|can|could|is|are|will|do|does|did|kya|kab|kahan|kaise|kaun)\b/u;
const unsure = /\b(?:rumou?rs?|fwd|forwarded|apparently|maybe|perhaps|probably|possibly|unconfirmed|shayad|suna|heard that|i think|guess|agar|suppose|what if|if|might|ho sakta|may be)\b|^\s*[>»"'“]/u;
const history = /\b(?:yesterday|ago|previously|earlier|already|tha|thi|finished|ended|over now|completed|resolved|submitted|sorted now|ho chuk[ai]|last (?:week|month|year|semester))\b/u;
const flexible = /\b(?:whenever|anytime|flexible|no rush|not urgent|aaram se|jab time mile)\b/u;
const material = /\b(?:memes?|jokes?|reels?|syllabus|solutions?|notes?|study guides?|slides?|sample papers?|practice papers?|previous papers?|photos?)\b/u;
const banter = /\b(?:lol|lmao|jk|just kidding|kidding|haha\w*|mazak|masti|troll)\b/u;
const promotion = /\b(?:coupon|sale|discount|promo(?:tion)?|cashback|offer|deal|giveaway|win|buy now|limited time)\b/u;
const promoAction = /\b(?:off|save|code|coupon|buy|shop|deal|sale|discount|cashback|giveaway|limited time)\b/u;
const negation = /\b(?:never|not|nahi|nahin|nhi|isn't|isnt|wasn't|wasnt|didn't|didnt|mat)\b/u;
const action = /\b(?:starts?|begins?|shuru|hoga|hogi|honge|schedule[ds]?|report|attend|bring|arrive|join|compulsory|mandatory|upload|submit|collect)\b/u;
const scheduleNotice = /^(?:(?:the|our|my|your|maths?|physics|chemistry|biology|english|computer|science|dti)\s+){0,3}(?:exam|test|quiz|viva|practical|lecture|class|lab)(?:\s+(?:is|will|be|scheduled|for|on|today|tonight|tomorrow|aaj|kal|hai|hoga|hogi))+[.!]*$/u;
const urgent = /\b(?:urgent|emergency|asap|immediately|right now|abhi|fatafat)\b/u;
const concreteRequest = /\b(?:call|help|report|bring|send|submit|upload|respond|reply|join|approve|confirm)\b/u;

export function rankMessage({ text = '' } = {}) {
  const message = String(text).normalize('NFKC').toLowerCase().replace(/’/gu, "'")
    .replace(/(?<=\d)\s*:\s*(?=\d)/gu, ':').replace(/\s+/gu, ' ').trim();
  if (!message) return { score: 0, verdict: 'original', reason: 'No message text' };
  if (message.length > 4096) return { score: 0, verdict: 'original', reason: 'Long message needs review' };
  const academic = topic.test(message);
  const change = update.test(message);
  const cancellation = noEvent.test(message) || /\b(?:cancell?ed|cancel ho gay[ai]|cancel hai)\b/u.test(message);
  const due = deadline.test(message);
  const time = clocks.test(message);
  const date = dates.test(message) || (/\bkal\b/u.test(message) && /\b(?:hai|hoga|hogi|honge|tak)\b/u.test(message));
  const place = location.test(message);
  const request = concreteRequest.test(message);
  if (question.test(message) || unsure.test(message)) return { score: 35, verdict: 'original', reason: 'Question or unconfirmed information' };
  if (banter.test(message)) return { score: 20, verdict: 'digest', reason: 'Casual or joking message' };
  if (history.test(message) && !(change && date && /\b(?:new|now|revised|has been)\b/u.test(message))) {
    return { score: 25, verdict: 'digest', reason: 'Past or resolved information' };
  }
  if (flexible.test(message) || (negation.test(message) && !noEvent.test(message))) {
    return { score: 32, verdict: 'original', reason: 'Urgency is uncertain' };
  }
  if (promotion.test(message) && promoAction.test(message) && !(academic && (change || due))) {
    return { score: 15, verdict: 'digest', reason: 'Promotion or shopping offer' };
  }
  if (academic && (change || cancellation) && (date || time || place)) {
    return { score: 92, verdict: 'priority', reason: cancellation ? 'Class or exam cancellation' : 'Class, exam or viva schedule changed' };
  }
  if (due && (date || time)) return { score: 88, verdict: 'priority', reason: 'Action or submission deadline' };
  if (academic && !material.test(message) && (time || (date && (action.test(message) || place || scheduleNotice.test(message))))) {
    return { score: 82, verdict: 'priority', reason: 'Time-sensitive class, exam or viva' };
  }
  if (request && urgent.test(message)) return { score: 79, verdict: 'priority', reason: 'Direct request that needs attention now' };
  if (academic && (change || cancellation || due)) {
    return { score: 55, verdict: 'original', reason: 'Important update without a clear time or place' };
  }
  if (material.test(message)) return { score: 30, verdict: 'digest', reason: 'Study material or casual media' };
  return { score: 40, verdict: 'original', reason: 'No time-sensitive action found' };
}

const vocabulary = (
  'ab abhi accha acha aaj aana aap aapka agar aur baad bahut baat bata batao bas baje bhai bhi bilkul bolo chalo chal ' +
  'chahiye de dena der din diya dost gana gaya gayi ghar hai hain haan hi ho hoga hogi hoon hum humare idhar jaldi ' +
  'jana jao jaunga jaungi kab kahaan kahan kaafi kaam kal kar karo karna kaisa kaise karunga karungi kitna koi kuch kyun ' +
  'kyu kya laptop le lekin log lo mai main maalum maine mat mera mere meri mil milna milte mujhe nahi nahin namaste par ' +
  'paani paas pata pe per phir please raha rahi rahe raat roti sab sahi samajh se sirf soch subah suno tak tere theek ' +
  'thik thoda toh tu tum tumhara tumhe upar uska udhar wapas waqt woh wo yaar ye yeh zaroor zyada ' +
  'assignment bus campus canteen class college exam file free group hall hostel lab lecture library lunch meeting message ' +
  'notes office paper project reply report room school send sorry submit test thanks tomorrow urgent viva'
).split(/\s+/u);

// Authored examples seed short context pairs. Personal learning stays in bounded counts.
const examples = [
  'bhai kya haal hai', 'bhai tu kahan hai', 'bhai kal milte hain', 'bhai abhi free hai kya', 'yaar mujhe pata nahi',
  'mai ghar ja raha hoon', 'main ghar ja rahi hoon', 'mai ghar jaunga', 'main ghar jaungi', 'main abhi ghar pe hoon',
  'mai kal college aaunga', 'mai kal college jaunga', 'mein abhi meeting mein hoon', 'tum kahan ho', 'tum kab aaoge',
  'aaj class kitne baje hai', 'kal ka viva kitne baje hai', 'kal ka exam room mein hai', 'aaj lab nahi hai',
  'kal lecture nahi hoga', 'aaj assignment submit karna hai', 'kal tak project jama kar dena', 'assignment kal due hai',
  'notes group pe send karo', 'mujhe notes bhej dena', 'bhai ye file dekh', 'please jaldi reply karo',
  'hum library mein milte hain', 'class ke baad canteen chalo', 'main campus ke paas hoon', 'aap kab tak free hain',
  'tum aaj kaam kar rahe ho', 'mujhe samajh nahi aaya', 'haan bilkul theek hai', 'accha phir baad mein baat karte hain',
  'ho gaya bas thodi der lagegi', 'yeh wala sahi hai', 'kal subah time pe aana', 'mai thodi der mein aata hoon',
  'bahut accha tha', 'aur batao kya chal raha hai', 'chalo wapas ghar chalte hain', 'tumhare paas laptop hai kya',
  'thanks bhai kal milte hain', 'sorry yaar aaj nahi aa paunga', 'aaj lunch ke liye kab chalo',
  'meeting abhi shuru ho rahi hai', 'presentation upload kar diya hai', 'exam se pehle library chalega',
];

const wordPattern = /^[a-z]+(?:'[a-z]+)?$/u;
const tokens = (text) => String(text ?? '').toLowerCase().match(/[a-z]+(?:'[a-z]+)?/gu) ?? [];
const MAX_ROWS = 450;
const seed = new Map(vocabulary.map((word, index) => [word, 0.7 - index / 2000]));
const seededContext = new Map();

function nextCounts(words, counts) {
  for (let i = 0; i < words.length; i++) {
    const next = words[i];
    if (next.length > 25 || !wordPattern.test(next)) continue;
    for (let n = 0; n <= Math.min(2, i); n++) {
      const key = [...words.slice(i - n, i), next].join(' ');
      counts.set(key, Math.min(40, (counts.get(key) || 0) + 1));
    }
  }
}

for (const sample of examples) nextCounts(tokens(sample), seededContext);

function savedCounts(learned) {
  const rows = Array.isArray(learned) ? learned.slice(0, MAX_ROWS) : [];
  return rows.filter((row) => Array.isArray(row) && typeof row[0] === 'string' && row[0].length <= 77 &&
    row[0].split(' ').length <= 3 && row[0].split(' ').every((word) => wordPattern.test(word)) &&
    Number.isInteger(row[1]) && row[1] > 0 && row[1] <= 40);
}

export function learnWords(text, learned) {
  const counts = new Map(savedCounts(learned));
  const clean = String(text ?? '').slice(-5000).replace(/\b(?:https?:\/\/|www\.)\S+|\S+@\S+|\S*\d\S*/giu, ' ');
  for (const sentence of clean.split(/[.!?;\n]+/u)) nextCounts(tokens(sentence), counts);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, MAX_ROWS);
}

export function suggestWords(text, learned) {
  const tail = String(text ?? '').slice(-300).split(/[.!?;\n]+/u).at(-1) ?? '';
  const words = tokens(tail);
  const prefix = /[a-z']$/iu.test(tail) ? words.pop() ?? '' : '';
  const context = words.slice(-2);
  const scores = new Map([...seed].filter(([word]) => word.startsWith(prefix) && word !== prefix));
  const addMatches = (entries, multiplier) => {
    for (const [sequence, count] of entries) {
      const fields = sequence.split(' ');
      const word = fields.pop();
      if (!word.startsWith(prefix) || word === prefix || fields.length > context.length) continue;
      if (fields.some((field, i) => field !== context[context.length - fields.length + i])) continue;
      const contextWeight = [1, 8, 30][fields.length];
      scores.set(word, (scores.get(word) ?? 0) + count * contextWeight * multiplier);
    }
  };
  addMatches(seededContext, 1);
  addMatches(savedCounts(learned), 2.5);
  return [...scores].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([word]) => word);
}

let worker;
let modelUnavailable = false;
let requestId = 0;
const pending = new Map();

export function suggestModelWords(text) {
  if (modelUnavailable || typeof Worker === 'undefined' || !String(text ?? '').trim()) return Promise.resolve([]);
  if (!worker) {
    try {
      worker = new Worker(new URL('./hinglish-model.mjs', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const resolve = pending.get(data.id);
        pending.delete(data.id);
        resolve?.(data.words);
      };
      worker.onerror = () => {
        modelUnavailable = true;
        worker.terminate();
        worker = undefined;
        for (const resolve of pending.values()) resolve([]);
        pending.clear();
      };
    } catch {
      modelUnavailable = true;
      return Promise.resolve([]);
    }
  }
  return new Promise((resolve) => {
    const id = ++requestId;
    pending.set(id, resolve);
    worker.postMessage({ id, text: String(text).slice(-300) });
  });
}
