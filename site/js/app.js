(() => {
'use strict';
const D = window.RITUALS, DAY = 1440, T0 = D.dayStart;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clock = m => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
const dur = m => { const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`; };
const at = m => (m - T0 + DAY) % DAY;

const byId = new Map(D.people.map(p => [p.id, p]));
const act = new Map(D.activities.map(a => [a.id, a]));
const LIGHT = new Set(['nonwork', 'family', 'creative', 'otherwork', 'everyday', 'rest']);
// Only routines with times are drawn. People without any stay out of the timetables,
// but still count in the filters and have a square on the Habits page.
const visible = p => p.routines.filter(r => r.blocks.length);
// "Jane Austen" becomes "Austen, Jane"; single names such as Voltaire stay as they are.
const lastFirst = p => p.name === p.sort_name ? p.name : `${p.sort_name}, ${p.name.slice(0, -p.sort_name.length).trim()}`;
const typical = p => p.routines.find(r => r.typical);
const cls = b => (LIGHT.has(b.activity) ? ' darktext' : '') + (b.estimated ? ' est' : '');
const century = p => Math.floor((p.born - 1) / 100) + 1;
const CENTURIES = [...new Set(D.people.map(century))].sort((a, b) => a - b);
const centuryName = c => `${c}th century`;
const FIELDS = [...new Set(D.people.flatMap(p => p.fields))].sort();
// Number of work stretches on a typical day; five or more count as one group.
const COUNTS = [1, 2, 3, 4, 5];
const countName = n => `${n}${n === 5 ? ' or more' : ''}`;
// A person can have several fields; one of the chosen ones is enough.
const inFields = p => !state.fields.size || p.fields.some(f => state.fields.has(f));
const state = { fields: new Set(), counts: new Set(), born: new Set(), facts: {}, active: null };
let shown = [], timed = [];  // people who match the filters, and those of them with a timetable

/* A block may cross the 04:00 edge of the timetable; cut it there. */
const pieces = b => {
  const s = at(b.start), len = b.end - b.start;
  return s + len <= DAY ? [[s, len]] : [[s, DAY - s], [0, s + len - DAY]];
};
const gaps = blocks => {
  const ps = blocks.flatMap(pieces).sort((a, b) => a[0] - b[0]), out = [];
  let t = 0;
  for (const [s, l] of ps) { if (s > t) out.push([t, s - t]); t = Math.max(t, s + l); }
  if (t < DAY) out.push([t, DAY - t]);
  return out;
};
// Meals, walks and rest spent with others keep their colour and get a stripe.
const stripe = b => b.company && !['family', 'social'].includes(b.activity);
const tipText = b => `<strong>${esc(b.label)}</strong>${clock(b.start)} to ${clock(b.end)}, ${dur(b.end - b.start)}` +
  `<em>${esc(act.get(b.activity).label)}${stripe(b) ? `, with ${b.company === 'family' ? 'family' : 'friends or guests'}` : ''}. ` +
  `${b.estimated ? 'Estimated.' : 'Stated in the book.'}${b.basis ? ' ' + esc(b.basis) : ''}</em>`;

/* Stretches of work, from getting up onwards. A new kind of work starts a new stretch, even without a break. */
function stretches(r) {
  const sleep = r.blocks.filter(b => b.activity === 'sleep').sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
  const up = sleep ? sleep.end % DAY : T0, from = b => (b.start - up + DAY) % DAY, out = [];
  for (const b of r.blocks.filter(b => act.get(b.activity).counts_as === 'work').sort((a, b) => from(a) - from(b))) {
    out.push({ s: from(b), e: from(b) + b.end - b.start, estimated: b.estimated, activity: b.activity });
  }
  return out.map(x => ({ minutes: x.e - x.s, estimated: x.estimated, activity: x.activity, start: (x.s + up) % DAY }));
}
/* One bar for each stretch, in the order of the day. The scale is the same on every card, so bars can be compared between people. */
function workHtml(r) {
  return `<div class="work"><strong>${dur(r.totals.work)} of work</strong><ol class="bars" aria-label="Stretches of work">${stretches(r).map(x =>
    `<li title="${clock(x.start)} to ${clock(x.start + x.minutes)}${x.estimated ? ', estimated' : ''}"${x.minutes > 14 * 60 ? ' class="long"' : ''}><i style="--h:${(x.minutes / 60).toFixed(3)};background:var(--${x.activity})"></i><span>${dur(x.minutes)}${x.estimated ? '<sup>e</sup>' : ''}</span></li>`).join('')}</ol></div>`;
}
/* Timetables only line up if the text above them takes the same height on every card. */
function level() {
  for (const [name, sel] of [['--head', '.person header'], ['--work', '.work'], ['--title', '.day h3']]) {
    reel.style.setProperty(name, 'auto');
    const h = Math.max(0, ...[...reel.querySelectorAll(sel)].map(e => e.offsetHeight));
    reel.style.setProperty(name, h + 'px');
  }
}
function dayHtml(p, r) {
  const head = `${workHtml(r)}<h3>${esc(r.label)}</h3>`;
  const y = m => `calc(var(--hour)*${(m / 60).toFixed(4)})`;
  const bl = r.blocks.map((b, i) => pieces(b).map(([s, l]) =>
    `<button type="button" class="b${cls(b)}${stripe(b) ? ` with ${b.company}` : ''}${l < 28 ? ' tiny' : l < 63 ? ' slim' : ''}" style="top:${y(s)};height:${y(l)};--c:var(--${b.activity})" data-tip="${esc(p.id)}|${esc(r.id)}|${i}" aria-label="${esc(`${b.label}, ${clock(b.start)} to ${clock(b.end)}${b.estimated ? ', estimated' : ''}`)}"><b>${esc(b.label)}</b><time>${clock(b.start)}–${clock(b.end)}</time></button>`).join('')).join('');
  const gp = gaps(r.blocks).map(([s, l]) => `<div class="gap${s ? '' : ' first'}" style="top:${y(s)};height:${y(l)}">${l >= 45 ? 'Not known' : ''}</div>`).join('');
  return `<div class="day">${head}<div class="grid">${gp}${bl}</div></div>`;
}
function personHtml(p) {
  const list = visible(p), n = list.length;
  const hours = `<div class="hours" aria-hidden="true">${Array.from({ length: 13 }, (_, i) => `<span style="top:calc(var(--hour)*${i * 2})">${(4 + i * 2) % 24}:00</span>`).join('')}</div>`;
  // One routine fills the card. Several get half a card each, so three or more widen it.
  const w = n > 1 ? `calc(var(--w)*${n / 2})` : 'var(--w)';
  return `<article class="person${n > 1 ? ' multi' : ''}" data-id="${esc(p.id)}" style="width:${w}"><header><h2>${esc(p.name)}</h2>
  <p>${esc(p.profession)}, ${p.died ? `${p.born}–${p.died}` : `born ${p.born}`}</p><p>${esc(p.summary)}</p></header>
  <div class="days">${hours}${list.map(r => dayHtml(p, r)).join('')}</div></article>`;
}

/* ---- filters ---- */
// 1 yes, 0 no, undefined not known. A no needs a statement in the book, or a timetable that would show the habit and does not.
const inTimetable = new Set(D.factTypes.filter(f => f.timetableShows).map(f => f.id));
const answer = (p, id) => p.facts[id]?.value ?? (p.assumed.includes(id) ? 0 : undefined);
const count = p => { const r = typical(p); return r.blocks.length ? Math.min(stretches(r).length, 5) : null; };
const passes = (p, skip) =>
  (skip === 'field' || inFields(p)) &&
  (skip === 'born' || !state.born.size || state.born.has(century(p))) &&
  (skip === 'counts' || !state.counts.size || state.counts.has(count(p))) &&
  Object.entries(state.facts).every(([k, v]) => k === skip || answer(p, k) === v);

const matches = (k, v) => D.people.filter(p => passes(p, k) && answer(p, k) === v).length;

// Habits and stretches show percentages, as on the Habits page: the share of the people in the chosen fields and centuries
// whose answer is known. Other filters do not change them. Fields and centuries themselves show numbers of people.
const here = () => D.people.filter(p => inFields(p) && (!state.born.size || state.born.has(century(p))));
const share = (n, of) => of ? `${Math.round(n / of * 100)} %` : 'not known';

/* A row of buttons where any of the selected values is enough, such as 18th or 19th century. */
const several = (title, key, values, name, get, percent) => `<div class="group" role="group" aria-label="${title}"><span>${title}</span>` + values.map(v => {
  const n = D.people.filter(p => get(p) === v && passes(p, key)).length, on = state[key].has(v);
  const all = percent && here().filter(p => get(p) != null), part = percent && all.filter(p => get(p) === v).length;
  return `<button type="button" class="chip${n || on ? '' : ' empty'}" data-set="${key}" data-value="${v}" ${on ? 'data-state="1"' : ''} aria-pressed="${on}"${percent ? ` title="${part} of the ${all.length} people with a timetable"` : ''}>${name(v)}<small>${percent ? share(part, all.length) : n}</small></button>`;
}).join('') + '</div>';
function drawFilters() {
  $('fields').innerHTML = '<span>Field</span>' + FIELDS.map(f => {
    const n = D.people.filter(p => p.fields.includes(f) && passes(p, 'field')).length, on = state.fields.has(f);
    return `<button type="button" class="chip${n || on ? '' : ' empty'}" data-field="${esc(f)}" ${on ? 'data-state="1"' : ''} aria-pressed="${on}">${esc(f)}<small>${n}</small></button>`;
  }).join('') + (state.fields.size ? '<button type="button" class="clear" id="clearField">Clear field</button>' : '');
  const groups = [...new Set(D.factTypes.map(f => f.group))];
  $('chips').innerHTML = groups.map(g => `<div class="group" role="group" aria-label="${esc(g)}"><span>${esc(g)}</span>` +
    D.factTypes.filter(f => f.group === g).map(f => {
      const s = state.facts[f.id], want = s ?? 1;
      const n = matches(f.id, want), all = here().filter(p => answer(p, f.id) != null), part = all.filter(p => answer(p, f.id) === want).length;
      return `<button type="button" class="chip${n || s != null ? '' : ' empty'}" data-fact="${f.id}" ${s != null ? `data-state="${s}"` : ''} aria-pressed="${s != null}" title="${esc(`${f.definition ? f.definition + '. ' : ''}${part} of the ${all.length} people whose answer is known${inTimetable.has(f.id) ? '. Missing from a timetable counts as no' : ''}`)}" ${!n && s == null && !matches(f.id, 0) ? 'disabled' : ''}>${esc(s === 0 ? f.negative : f.label)}<small>${share(part, all.length)}</small></button>`;
    }).join('') + '</div>').join('') +
    several('Stretches of work', 'counts', COUNTS, countName, count, true) + several('Born in the', 'born', CENTURIES, centuryName, century);
}
$('chips').addEventListener('click', e => {
  const any = e.target.closest('[data-set]');
  if (any) {
    const { set, value } = any.dataset; if (!state[set].delete(+value)) state[set].add(+value);
    apply(); document.querySelector(`[data-set="${set}"][data-value="${value}"]`).focus({ preventScroll: true }); return;
  }
  const c = e.target.closest('[data-fact]'); if (!c) return;
  const k = c.dataset.fact, s = state.facts[k];
  // off, then yes, then no, then off again; answers nobody has are skipped
  const next = (s == null ? [1, 0] : s === 1 ? [0] : []).find(v => matches(k, v));
  if (next == null) delete state.facts[k]; else state.facts[k] = next;
  apply(); document.querySelector(`[data-fact="${k}"]`)?.focus({ preventScroll: true });
});
$('fields').addEventListener('click', e => {
  if (e.target.id === 'clearField') { state.fields.clear(); apply(); $('fields').querySelector('button').focus({ preventScroll: true }); return; }
  const c = e.target.closest('[data-field]'); if (!c) return;
  const f = c.dataset.field; if (!state.fields.delete(f)) state.fields.add(f);
  apply(); [...$('fields').querySelectorAll('[data-field]')].find(b => b.dataset.field === f).focus({ preventScroll: true });
});
$('clear').addEventListener('click', () => { state.facts = {}; state.born.clear(); state.counts.clear(); apply(); $('fbox').querySelector('summary').focus({ preventScroll: true }); });

function apply(start = false) {
  shown = D.people.filter(p => passes(p));
  timed = shown.filter(p => visible(p).length);
  const without = shown.length - timed.length;
  drawFilters();
  const on = Object.keys(state.facts).length || state.counts.size || state.born.size;
  $('count').textContent = on || state.fields.size ? `${shown.length} of ${D.people.length} people match${!without ? '' : without === shown.length ? ', but without a timetable' : `, ${without} of them without a timetable`}.` : `${D.people.length} people.`;
  $('clear').hidden = !on;
  // Named on the closed box too, so a filter is never active out of sight.
  $('active').textContent = [
    ...D.factTypes.filter(f => state.facts[f.id] != null).map(f => state.facts[f.id] ? f.label : f.negative),
    ...(state.counts.size ? [`${[...state.counts].sort().map(countName).join(' or ')} stretch${state.counts.size === 1 && state.counts.has(1) ? '' : 'es'} of work`] : []),
    ...(state.born.size ? [`born in the ${[...state.born].sort((a, b) => a - b).map(centuryName).join(' or ')}`] : []),
  ].join(', ');
  $('reel').innerHTML = timed.map(personHtml).join('') || `<p class="none">${shown.length ? 'The book gives no times for the people who match. You can find them on the <a href="people.html">Habits page</a>.' : 'Nobody matches all of these filters. Remove one to see people again.'}</p>`;
  level();
  $('jump').innerHTML = timed.map(p => `<option value="${esc(p.id)}">${esc(lastFirst(p))}</option>`).join('');
  $('jump').disabled = !timed.length;
  if (!(start ? shown : timed).some(p => p.id === state.active)) state.active = (timed[0] ?? shown[0])?.id ?? null;
  show(state.active); centre(state.active, false);
}

/* ---- sideways scrolling ---- */
const reel = $('reel');
function centre(id, smooth = true) {
  const el = [...reel.children].find(c => c.dataset.id === id); if (!el) return;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  // A card wider than the window starts at its left edge, where the name is.
  const room = reel.clientWidth - el.offsetWidth;
  reel.scrollTo({ left: el.offsetLeft - Math.max(room / 2, 12), behavior: smooth && !calm ? 'smooth' : 'instant' });
}
let ticking = false, target = null, settle;
reel.addEventListener('scroll', () => {
  clearTimeout(settle); settle = setTimeout(() => { target = null; follow(); }, 120);
  if (ticking || target) return; ticking = true;
  requestAnimationFrame(() => { ticking = false; if (!target) follow(); });
}, { passive: true });
function follow() {
  const mid = reel.scrollLeft + reel.clientWidth / 2; let best = null, d = Infinity;
  for (const c of reel.children) { if (!c.dataset.id) continue;
    const q = Math.max(c.offsetLeft - mid, mid - c.offsetLeft - c.offsetWidth, 0); if (q < d) { d = q; best = c.dataset.id; } }
  if (best && best !== state.active) show(best);
}
function go(id) {
  if (!id) return;
  if (!visible(byId.get(id)).length) { show(id); $('detail').scrollIntoView({ block: 'start', behavior: 'instant' }); return; }
  target = id; show(id); centre(id); }
const step = n => go(timed[timed.findIndex(p => p.id === state.active) + n]?.id);
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
$('jump').onchange = e => go(e.target.value);
reel.addEventListener('keydown', e => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); step(n); } });
addEventListener('resize', () => { level(); centre(state.active, false); });
addEventListener('hashchange', load);

/* ---- the address: the person, then the filters, in the same words as on the other pages ---- */
function save() {
  LINK.save([...(state.active ? [state.active] : []), ...[...state.fields].map(f => 'field-' + LINK.slug(f)), ...[...state.born].map(c => 'born-' + c),
    ...[...state.counts].map(n => 'stretches-' + n), ...Object.entries(state.facts).map(([id, v]) => (v ? '' : 'not.') + id)]);
}
function load() {
  const has = new Set(LINK.tokens());
  state.active = [...has].find(x => byId.has(x)) ?? null;
  state.fields = new Set(FIELDS.filter(f => has.has('field-' + LINK.slug(f))));
  state.born = new Set(CENTURIES.filter(c => has.has('born-' + c)));
  state.counts = new Set(COUNTS.filter(n => has.has('stretches-' + n)));
  state.facts = Object.fromEntries(D.factTypes.filter(f => has.has(f.id) || has.has('not.' + f.id)).map(f => [f.id, has.has(f.id) ? 1 : 0]));
  apply(true);
  if (state.active && !visible(byId.get(state.active)).length) go(state.active);
}

/* ---- one person's numbers and facts ---- */
const MEASURES = [['work', 'worked', 'creative'], ['rest', 'rested', 'rest'], ['awake', 'awake', 'sleep'], ['friends', 'socialising', 'social'], ['family', 'with family', 'family']];
// With gaps in the day a total is a minimum, and a zero only means the book is silent.
// Time known only as "not work" is no gap for work and waking hours, but could hide rest or company.
const open = (t, k) => t.unknown + (k === 'work' || k === 'awake' ? 0 : t.vague) > 0;
const value = (t, k) => !t || t[k] == null || (t[k] === 0 && open(t, k)) ? null : t[k];
const sayHours = (t, k) => !t[k] ? 'none mentioned' : (k !== 'awake' && open(t, k) ? 'at least ' : '') + dur(t[k]);
// One bar per hour. All five histograms share one height scale, so their bars can be compared.
function histograms(p) {
  const r = typical(p), mine = r.totals, bin = v => Math.min(Math.floor(v / 60), 23);
  const all = MEASURES.map(([k]) => {
    const bins = Array.from({ length: 24 }, () => []);
    for (const q of timed) { const v = value(typical(q).totals, k); if (v != null) bins[bin(v)].push(q); }
    return bins;
  });
  const top = Math.max(1, ...all.flat().map(b => b.length));
  const body = MEASURES.map(([k, label, c], m) => {
    const v = value(mine, k), words = v == null ? 'Not known' : sayHours(mine, k), at = v == null ? -1 : bin(v);
    const bars = all[m].map((people, h) => {
      if (!people.length) return '';
      const names = people.filter(q => q !== p).map(q => q.name), more = names.length - 8;
      const list = [...(h === at ? [p.name] : []), ...names.slice(0, 8)].join(', ') + (more > 0 ? ` and ${more} more` : '');
      const say = esc(`${h} to ${h + 1} h ${label}, ${people.length} ${people.length === 1 ? 'person' : 'people'}: ${list}`);
      return `<span class="col${h === at ? ' me' : ''}" style="left:${(h / 24 * 100).toFixed(3)}%;--c:var(--${c})" data-say="${say}"><i style="height:${(people.length / top * 100).toFixed(1)}%"></i><b>${h}</b></span>`;
    }).join('');
    const n = all[m].reduce((t, x) => t + x.length, 0);
    return `<div class="hist"><dt><strong>${words[0].toUpperCase() + words.slice(1)}</strong><span>${label}</span></dt><dd role="img" aria-label="${esc(`${label}: histogram of ${n} people. ${p.name}: ${words}.`)}">${bars}</dd></div>`;
  }).join('');
  const what = visible(p).length > 1 ? ` These totals are for “${esc(r.label)}”.` : '';
  return `<div class="strips"><h3>Hours compared with everyone shown</h3><dl style="margin:0">${body}</dl><p class="note">The number under a bar is the hours: 7 means from 7 h to just under 8 h. The height is the number of people. The coloured bar is where ${esc(p.name)} falls. The tallest bar is ${top} ${top === 1 ? 'person' : 'people'}. Work includes day jobs and letters. Rest means naps and leisure while awake. Socialising is time with friends or guests, family is time with relatives or a partner. Both include shared meals, walks and rest, so they overlap with the other totals.${what}</p></div>`;
}
function show(id) {
  state.active = id; const p = byId.get(id), box = $('detail'), i = timed.indexOf(p);
  $('prev').disabled = i <= 0; $('next').disabled = i >= timed.length - 1;
  for (const c of reel.children) c.classList.toggle('on', c.dataset.id === id);
  save();
  if (!p) { box.innerHTML = ''; return; }
  $('jump').value = i < 0 ? '' : id;
  const r = typical(p), sum = e => r.blocks.filter(b => b.activity !== 'nonwork' && b.estimated === e).reduce((t, b) => t + b.end - b.start, 0);
  const know = r.totals ? `Of these 24 hours, ${dur(sum(false))} are stated in the book and ${dur(sum(true))} are estimated${r.totals.vague ? `. For ${dur(r.totals.vague)} we only know that it was not work` : ''}${r.totals.unknown ? `. ${dur(r.totals.unknown)} are not known` : ''}.` : 'There is no timetable for this person, so there are no hours to compare.';
  const has = D.factTypes.filter(f => p.facts[f.id]).sort((a, b) => p.facts[b.id].value - p.facts[a.id].value);
  const rest = v => D.factTypes.filter(f => !p.facts[f.id] && (answer(p, f.id) === 0) === v).map(f => f.label.toLowerCase()).join(', ');
  const tables = p.routines.filter(q => q.blocks.length).map(q => `<div class="tbl"><table><caption>${esc(q.label)}</caption><thead><tr><th>Time</th><th>What</th><th>Source</th></tr></thead><tbody>${q.blocks.map(b => `<tr><td>${clock(b.start)}–${clock(b.end)}</td><td>${esc(b.label)}</td><td>${b.estimated ? 'Estimated.' : 'Stated.'} ${esc(b.basis)}</td></tr>`).join('')}</tbody></table></div>`).join('');
  box.innerHTML = `<h2>${esc(p.name)}</h2><p class="know">${know}</p>
  <div class="cols">${r.totals ? histograms(p) : `<p class="note">${esc(r.note)}</p>`}<div class="facts"><h3>What is known</h3><ul>${has.map(f => { const x = p.facts[f.id], src = x.source && D.sources[x.source];
    return `<li class="${x.value ? 'yes' : 'no'}"><button type="button" data-filter="${f.id}" data-v="${x.value}" title="Show everyone like this"><strong>${esc(x.value ? f.label : f.negative)}</strong>${x.detail ? `<span>${esc(x.detail)}</span>` : ''}</button>${src ? `<a class="src" href="${esc(src.url)}" rel="noopener noreferrer">${esc(src.title)}</a>` : ''}</li>`; }).join('')}</ul><p class="nm">Facts without a link come from the book.</p>
  ${rest(true) ? `<p class="nm">Not in the timetable, so counted as no: ${esc(rest(true))}.</p>` : ''}${rest(false) ? `<p class="nm">Not known: ${esc(rest(false))}.</p>` : ''}</div></div>${tables ? `<details><summary>Show the timetable as a list, with sources</summary>${tables}</details>` : ''}`;
}
$('detail').addEventListener('click', e => {
  const f = e.target.closest('[data-filter]');
  if (f) { state.facts = { ...state.facts, [f.dataset.filter]: +f.dataset.v }; apply(); document.querySelector('.filters').scrollIntoView({ behavior: 'instant' }); }
});

/* ---- explanations on hover, focus and tap ---- */
const tip = $('tip');
const hide = () => { tip.hidden = true; };
function say(el) {
  if (el.dataset.say) tip.textContent = el.dataset.say;
  else { const [p, r, i] = el.dataset.tip.split('|'); tip.innerHTML = tipText(byId.get(p).routines.find(x => x.id === r).blocks[+i]); }
  tip.hidden = false;
  const a = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
  const x = Math.min(Math.max(8, a.left + a.width / 2 - t.width / 2), innerWidth - t.width - 8);
  const y = a.bottom + 8 + t.height < innerHeight ? a.bottom + 8 : Math.max(8, a.top - t.height - 8);
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
for (const ev of ['pointerover', 'focusin', 'click']) document.addEventListener(ev, e => {
  const el = e.target.closest?.('[data-tip],[data-say]');
  if (el && el.isConnected) say(el); else if (ev !== 'focusin') hide();
});
addEventListener('scroll', hide, { passive: true, capture: true });
addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });

$('key').innerHTML = D.activities.map(a => `<li><i style="background:var(--${a.id})"></i>${esc(a.label)}</li>`).join('') +
  `<li><i class="est"></i>Estimated</li><li><i style="background:linear-gradient(90deg,var(--social) 5px,var(--line) 5px)"></i>With friends or guests</li><li><i style="background:linear-gradient(90deg,var(--family) 5px,var(--line) 5px)"></i>With family</li>` +
  (D.people.some(p => p.routines.some(r => r.blocks.length && gaps(r.blocks).length)) ? '<li><i style="border:1px dashed var(--soft)"></i>Not known</li>' : '');
load();
document.fonts?.ready.then(() => { level(); centre(state.active, false); });
})();
