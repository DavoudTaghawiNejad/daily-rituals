(() => {
'use strict';
const D = window.RITUALS, DAY = 1440, $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const dur = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`; };
const century = p => Math.floor((p.born - 1) / 100) + 1;
const byId = new Map(D.people.map(p => [p.id, p]));
const typical = p => p.routines.find(r => r.typical);

// 1 yes, 0 no, undefined not known: the same rule as on the other pages.
const answer = (p, id) => p.facts[id]?.value ?? (p.assumed.includes(id) ? 0 : undefined);

/* Minutes per activity on the typical day, and how many of them are estimated. Blocks never overlap. */
const KINDS = [...D.activities.map(a => ({ id: a.id, label: a.label })), { id: 'unknown', label: 'Not known' }];
// Total work, creative and other work together, right after them.
KINDS.splice(KINDS.findIndex(k => k.id === 'creative'), 0, { id: 'work', label: 'Total work', parts: ['creative', 'otherwork'], split: true });
// Time known only not to be work goes with rest and leisure, in one chart in its place.
KINDS.splice(KINDS.findIndex(k => k.id === 'rest'), 0, { id: 'leisure', label: 'Rest and leisure', parts: ['rest', 'nonwork'], split: true,
  // The not-work time is drawn hatched in the rest colour, so it reads as part of rest yet stays apart from it.
  look: { nonwork: 'repeating-linear-gradient(135deg,var(--rest) 0 2px,#c9dff3 2px 5px)' } });
const CHARTED = KINDS.filter(k => k.id !== 'rest' && k.id !== 'nonwork');
const minutes = new Map(D.people.map(p => {
  const t = Object.fromEntries(KINDS.map(k => [k.id, { all: 0, est: 0 }]));
  for (const b of typical(p).blocks) { t[b.activity].all += b.end - b.start; if (b.estimated) t[b.activity].est += b.end - b.start; }
  t.unknown.all = Math.max(0, DAY - D.activities.reduce((s, a) => s + t[a.id].all, 0));
  for (const k of KINDS) if (k.parts) t[k.id] = { all: k.parts.reduce((s, a) => s + t[a].all, 0), est: k.parts.reduce((s, a) => s + t[a].est, 0) };
  return [p.id, t];
}));

/* What can be chosen: fields and centuries (any of them), and habits, each yes or "not". */
const options = [];
const single = (group, prefix, get, name) => [...new Set(D.people.flatMap(get))].sort((a, b) => a > b ? 1 : -1)
  .forEach(v => options.push({ id: prefix + String(v).toLowerCase().replace(/[^a-z0-9]+/g, '-'), label: name(v), group, single: true, has: p => [get(p)].flat().includes(v) }));
single('Field', 'field-', p => p.fields, v => v);
single('Born in the', 'born-', century, v => `${v}th century`);
for (const f of D.factTypes) options.push({ id: f.id, label: f.label, negative: f.negative, group: f.group, hint: f.definition });
const byOpt = new Map(options.map(o => [o.id, o]));

/* State, also kept in the address: chosen options ("not." for a no), "and", "+id" or "-id" for people added or left out by hand,
   and "open." or "shut." for chart cards that are not as they start. */
const tokens = LINK.tokens();
const picked = new Map(tokens.map(x => x.startsWith('not.') ? [x.slice(4), 0] : [x, 1]).filter(([id, v]) => byOpt.has(id) && (v || !byOpt.get(id).single)));
let mode = tokens.includes('and') ? 'and' : 'or';
const hand = new Map(tokens.filter(x => /^[+-]/.test(x) && byId.has(x.slice(1))).map(x => [x.slice(1), x[0] === '+']));

const fits = (p, id) => answer(p, id) === picked.get(id);
function matches(p) {
  // Nobody is chosen until something is.
  if (!picked.size) return false;
  const ids = [...picked.keys()], who = ids.filter(id => byOpt.get(id).single), habits = ids.filter(id => !byOpt.get(id).single);
  // A field or century: any of those chosen in the same group.
  if (!who.every(id => who.some(j => byOpt.get(j).group === byOpt.get(id).group && byOpt.get(j).has(p)))) return false;
  if (!habits.length) return true;
  // Unknown answers do not count as a match.
  return mode === 'and' ? habits.every(id => fits(p, id)) : habits.some(id => fits(p, id));
}
const chosen = p => hand.get(p.id) ?? matches(p);
const sorted = [...D.people].sort((a, b) => a.sort_name.localeCompare(b.sort_name));

function drawPicks() {
  const habits = [...picked.keys()].filter(id => !byOpt.get(id).single);
  $('picks').innerHTML = [...new Set(options.map(o => o.group))].map(g => `<div class="group${g === 'Born in the' ? ' last-who' : ''}" role="group" aria-label="${esc(g)}"><span>${esc(g)}</span>` +
    options.filter(o => o.group === g).map(o => {
      const v = picked.get(o.id), on = v != null;
      const n = o.single ? D.people.filter(o.has).length : D.people.filter(p => answer(p, o.id) === (v ?? 1)).length;
      return `<button type="button" class="chip" data-id="${esc(o.id)}" aria-pressed="${on}"${on ? ` data-state="${v}"` : ''}${o.hint ? ` title="${esc(o.hint)}"` : ''}>${esc(v === 0 ? o.negative : o.label)}<small>${n}</small></button>`;
    }).join('') + '</div>').join('');
  $('mode').hidden = habits.length < 2;
  for (const b of $('mode').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.mode === mode);
  $('clear').hidden = !picked.size && !hand.size;
}

const personChip = (p, on) => `<button type="button" class="chip st-p${hand.has(p.id) ? ' byhand' : ''}" data-person="${esc(p.id)}" aria-pressed="${on}"${on ? ' data-state="1"' : ''} title="${esc(`${p.name}, ${p.profession}. ${on ? 'Press to leave out' : 'Press to add'}`)}">${esc(p.name)}</button>`;
function drawPeople(list) {
  const rest = sorted.filter(p => !list.includes(p));
  $('chosen').innerHTML = list.map(p => personChip(p, true)).join('') || '';
  $('others').querySelector('summary').textContent = `Not chosen: ${rest.length} ${rest.length === 1 ? 'person' : 'people'}`;
  $('others').hidden = !rest.length;
  if (!list.length) $('others').open = true;  // with nobody chosen, show whom to choose from
  $('rest').innerHTML = rest.map(p => personChip(p, false)).join('');
  $('names').innerHTML = rest.map(p => `<option value="${esc(p.name)}">`).join('');
}

/* ---- charts ---- */
const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const hours = m => (m / 60).toFixed(m % 60 ? 1 : 0).replace('.0', '');
const colour = id => id === 'unknown' ? 'transparent' : id === 'work' ? 'var(--creative)' : id === 'leisure' ? 'var(--rest)' : `var(--${id})`;
// Axis steps that give at most about eight gridlines.
const step = h => [1, 2, 3, 4, 6, 12].find(s => h / s <= 8) ?? 12;


/* One box: a bar per person and a histogram of everyone in it. Rows carry the person, the minutes, the tooltip and the coloured parts of the bar. */
/* Chart cards fold. What the reader opened or closed is kept while the selection changes; otherwise a card starts as given. */
const STARTS_SHUT = new Set(CHARTED.filter(k => ['creative', 'otherwork', 'everyday'].includes(k.id)).map(k => k.label));
const folded = new Map(['Stretches of work', ...CHARTED.map(k => k.label)].flatMap(title =>
  tokens.includes('shut.' + LINK.slug(title)) ? [[title, true]] : tokens.includes('open.' + LINK.slug(title)) ? [[title, false]] : []));
/* hist: what the histogram counts for a row, if not the length of its bar; summary replaces the average and median line. */
function chartCard({ title, c, unk, mix, rows, sub, everyone, legend, hist = r => r.all, summary, histTitle = 'Share of people per hour' }) {
  const open = !(folded.get(title) ?? STARTS_SHUT.has(title));
  rows = [...rows].sort((a, b) => b.all - a.all || a.p.sort_name.localeCompare(b.p.sort_name));
  const top = Math.max(60, ...rows.map(r => r.all)), axis = Math.ceil(top / 60), s = step(axis), span = Math.ceil(axis / s) * s;
  const avg = rows.reduce((t, r) => t + r.all, 0) / rows.length;
  const ticks = Array.from({ length: span / s + 1 }, (_, i) => `<span style="left:${(i * s / span * 100).toFixed(3)}%">${i * s} h</span>`).join('');
  const width = m => (m / (span * 60) * 100).toFixed(3);
  const bars = rows.map(r => `<li data-tip="${esc(r.tip)}" tabindex="0">` +
    `<a class="st-name" href="index.html#${encodeURIComponent(r.p.id)}">${esc(r.p.name)}</a><span class="st-track" style="--g:${(s / span * 100).toFixed(4)}%">${(r.segs ?? [{ m: r.all }]).map(x => `<i style="width:${width(x.m)}%${x.c ? `;background:${x.c}` : ''}"></i>`).join('')}</span><span class="st-val">${r.all ? dur(r.all) : '–'}</span></li>`).join('');
  /* Histogram: a column for none at all, one for under an hour, then one per hour, 7 meaning 7 h to just under 8 h.
     The chosen people in colour, in front of everyone on the site in grey, both as shares of their group so that they can be compared. */
  const binOf = m => m <= 0 ? 0 : Math.min(Math.floor(m / 60), 23) + 1;
  const bins = Array.from({ length: 25 }, () => []), all = Array(25).fill(0);
  const binName = i => i === 0 ? 'None' : i === 1 ? 'Some, under 1 h' : `${i - 1} to ${i} h`;
  const binMark = i => i === 0 ? '0' : i === 1 ? '<1' : String(i - 1);
  for (const r of rows) bins[binOf(hist(r))].push(r.p.name);
  for (const m of everyone) all[binOf(m)]++;
  const pc = (n, of) => of ? n / of * 100 : 0, mine = bins.map(b => pc(b.length, rows.length)), theirs = all.map(n => pc(n, everyone.length));
  const most = Math.max(1, ...mine, ...theirs);
  const last = Math.max(5, Math.max(bins.findLastIndex(b => b.length), all.findLastIndex(Boolean)) + 1);
  const round = x => `${Math.round(x)} %`;
  const cols = bins.slice(0, last).map((b, h) => `<span class="st-bin" style="--h:${(mine[h] / most * 100).toFixed(1)}%;--a:${(theirs[h] / most * 100).toFixed(1)}%" data-tip="${esc(`<strong>${binName(h)}</strong>Chosen: ${round(mine[h])} (${b.length} of ${rows.length})<br>Everyone: ${round(theirs[h])} (${all[h]} of ${everyone.length})${b.length ? `<em>${esc(b.slice(0, 12).join(', '))}${b.length > 12 ? ` and ${b.length - 12} more` : ''}</em>` : ''}`)}" tabindex="0"><i class="all"></i><i class="me"></i>${b.length ? `<b>${round(mine[h])}</b>` : ''}<small>${esc(binMark(h))}</small></span>`).join('');
  return `<details class="chart st-card st-fold${unk ? ' unk' : ''}" style="--c:${c}" data-card="${esc(title)}"${open ? ' open' : ''}><summary><h2><i class="st-key${unk ? ' unknown' : ''}${mix ? ' mix' : ''}"></i>${esc(title)}</h2></summary>
  <p class="bc-sub">${sub ? sub + ' ' : ''}${summary ?? `Average ${dur(avg)}, median ${dur(median(rows.map(r => r.all)))}.`} Point at a bar for details.</p>
  <div class="st-two"><div class="st-bars"><h3>Per person</h3>${legend ? `<p class="st-legend">${legend.map(([c, l]) => `<i style="background:${c}"></i>${esc(l)}`).join(' ')}</p>` : ''}<div class="st-axis" aria-hidden="true">${ticks}</div><ol class="st-rows">${bars}</ol></div>
  <div class="st-hist"><h3>${esc(histTitle)}</h3><p class="st-legend"><i class="me"></i>Chosen (${rows.length}) <i class="all"></i>Everyone on the site (${everyone.length})</p><div class="st-bins" role="img" aria-label="${esc(`Histogram, chosen against everyone: ${bins.map((b, h) => b.length || all[h] ? `${binName(h)}: ${round(mine[h])} against ${round(theirs[h])}` : '').filter(Boolean).join(', ')}`)}">${cols}</div><p class="nm">Hours: 0 is none at all, &lt;1 some but under an hour, then from 1 to ${last - 1} h. The height is the share of each group in that hour; the tallest column is ${round(most)}.</p></div></div></details>`;
}
function card(k, list) {
  return chartCard({ title: k.label, c: colour(k.id), unk: k.id === 'unknown', mix: k.id === 'work',
    legend: k.split && k.parts.map(a => [k.look?.[a] ?? `var(--${a})`, D.activities.find(q => q.id === a).label]), everyone: D.people.map(p => minutes.get(p.id)[k.id].all), rows: list.map(p => {
    const m = minutes.get(p.id)[k.id];
    const t = minutes.get(p.id), parts = k.parts?.filter(a => t[a].all);
    return { p, all: m.all, segs: k.split && parts.map(a => ({ c: k.look?.[a] ?? `var(--${a})`, m: t[a].all })),
      tip: `<strong>${esc(p.name)}</strong>${dur(m.all)} ${esc(k.label.toLowerCase())}${parts?.length ? `<em>${parts.map(a => `${esc(D.activities.find(q => q.id === a).label.toLowerCase())} ${dur(t[a].all)}`).join(', ')}</em>` : ''}` };
  }) });
}

/* ---- stretches of work ---- */
// A stretch is work without a break, counted from getting up; creative and other work that follow each other directly are one stretch.
const clock = m => `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
const WORK = new Set(D.activities.filter(a => a.counts_as === 'work').map(a => a.id));
const stretches = new Map(D.people.map(p => {
  const r = typical(p), sleep = r.blocks.filter(b => b.activity === 'sleep').sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
  const up = sleep ? sleep.end % DAY : D.dayStart, from = b => (b.start - up + DAY) % DAY, out = [];
  for (const b of r.blocks.filter(b => WORK.has(b.activity)).sort((a, b) => from(a) - from(b))) {
    const s = from(b), len = b.end - b.start, last = out[out.length - 1];
    if (last && last.s + last.all === s) last.all += len; else out.push({ s, all: len, start: b.start % DAY, parts: {}, est: 0 });
    const x = out[out.length - 1]; x.parts[b.activity] = (x.parts[b.activity] ?? 0) + len; if (b.estimated) x.est += len;
  }
  return [p.id, out];
}));
const ORD = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
/* One chart for all stretches: each person's bar is their stretches one after another, first in full colour, later ones paler.
   The histogram counts each person once, by the average length of their stretches. */
const stretchLook = n => `color-mix(in srgb, var(--creative) ${[100, 70, 48, 32, 22][Math.min(n, 4)]}%, var(--sheet))`;
const avgStretch = xs => xs.reduce((t, x) => t + x.all, 0) / xs.length;
function stretchSection(list) {
  const working = list.filter(p => stretches.get(p.id).length);
  if (!working.length) return '';
  const most = Math.max(...working.map(p => stretches.get(p.id).length));
  const counts = Array.from({ length: most }, (_, n) => working.filter(p => stretches.get(p.id).length === n + 1).length);
  const rows = working.map(p => {
    const xs = stretches.get(p.id), all = xs.reduce((t, x) => t + x.all, 0);
    return { p, all, h: avgStretch(xs), segs: xs.map((x, n) => ({ c: stretchLook(n), m: x.all })),
      tip: `<strong>${esc(p.name)}</strong>${xs.length} ${xs.length === 1 ? 'stretch' : 'stretches'}, ${dur(all)} in all, on average ${dur(avgStretch(xs))}<em>${xs.map((x, n) => `${ORD[n] ?? n + 1 + 'th'}: ${clock(x.start)} to ${clock(x.start + x.all)}, ${dur(x.all)}`).join('<br>')}</em>` };
  });
  const avgs = rows.map(r => r.h);
  return `<h2 class="st-h">Stretches of work</h2><p class="st-intro">Stretches are counted from getting up; a break of any length starts a new one. Of the chosen, ${counts.map((c, n) => c ? `${c} work in ${n + 1} ${n ? 'stretches' : 'stretch'}` : '').filter(Boolean).join(', ')}${list.length > working.length ? `, ${list.length - working.length} with no work in the timetable` : ''}.</p>` +
    chartCard({ title: 'Stretches of work', c: 'var(--creative)', rows, hist: r => r.h, histTitle: 'Average stretch per person',
      legend: Array.from({ length: most }, (_, n) => [stretchLook(n), `${ORD[n] ?? n + 1 + 'th'}`]),
      everyone: D.people.filter(p => stretches.get(p.id).length).map(p => avgStretch(stretches.get(p.id))),
      summary: `A stretch lasts ${dur(avgs.reduce((a, b) => a + b, 0) / avgs.length)} on average per person, median ${dur(median(avgs))}.` });
}

function save() {
  LINK.save(!picked.size && !hand.size ? [] : [...[...picked].map(([id, v]) => (v === 0 ? 'not.' : '') + id), ...(mode === 'and' ? ['and'] : []), ...[...hand].map(([id, on]) => (on ? '+' : '-') + id),
    ...[...folded].filter(([title, shut]) => shut !== STARTS_SHUT.has(title)).map(([title, shut]) => (shut ? 'shut.' : 'open.') + LINK.slug(title))]);
}
function draw() {
  drawPicks();
  const list = sorted.filter(chosen);
  drawPeople(list);
  const filtered = [...picked.keys()].length;
  $('count').textContent = `${list.length} of ${D.people.length} people chosen${hand.size ? `, ${hand.size} of them changed by hand` : ''}.`;
  // "Not known" only appears when some chosen timetable leaves time open.
  const kinds = CHARTED.filter(k => k.id !== 'unknown' || list.some(p => minutes.get(p.id).unknown.all));
  $('stats').innerHTML = list.length ? stretchSection(list) + '<h2 class="st-h">Activities</h2>' + kinds.map(k => card(k, list)).join('') +
    '<p class="nm st-note">Totals come from each person’s typical day; estimated times count like stated ones. Rest and leisure includes time the book only says is not work. Socialising and family time here are only the blocks spent on them; meals and walks with company count as meals and walks.</p>' :
    '<p class="none">Nobody is chosen yet. Choose a field, century or habit above, or add someone by name.</p>';
  save();
}

$('picks').addEventListener('click', e => {
  const b = e.target.closest('[data-id]'); if (!b) return;
  const o = byOpt.get(b.dataset.id), v = picked.get(o.id);
  if (v == null) picked.set(o.id, 1);
  else if (v === 1 && !o.single && D.people.some(p => answer(p, o.id) === 0)) picked.set(o.id, 0);
  else picked.delete(o.id);
  draw(); $('picks').querySelector(`[data-id="${o.id}"]`)?.focus({ preventScroll: true });
});
// A click anywhere on a person's bar row opens them on the Days page, like the name.
$('stats').addEventListener('click', e => { const li = e.target.closest('.st-rows li'); if (li && !e.target.closest('a')) li.querySelector('a.st-name').click(); });
$('stats').addEventListener('toggle', e => { const d = e.target; if (d.dataset?.card) { folded.set(d.dataset.card, !d.open); save(); } }, true);
$('mode').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) { mode = b.dataset.mode; draw(); } });
$('clear').addEventListener('click', () => { picked.clear(); hand.clear(); draw(); });
const flip = id => {
  const p = byId.get(id), now = chosen(p);
  // Back to what the choices say if that is what is wanted, otherwise remembered as done by hand.
  if (matches(p) === !now) hand.delete(id); else hand.set(id, !now);
  draw();
};
for (const box of ['chosen', 'rest']) $(box).addEventListener('click', e => { const b = e.target.closest('[data-person]'); if (b) flip(b.dataset.person); });
function add() {
  const q = $('find').value.trim().toLowerCase(); if (!q) return;
  const p = sorted.find(x => x.name.toLowerCase() === q) ?? (sorted.filter(x => x.name.toLowerCase().includes(q)).length === 1 ? sorted.find(x => x.name.toLowerCase().includes(q)) : null);
  if (!p) { $('findmsg').textContent = 'No one by that name.'; return; }
  $('findmsg').textContent = chosen(p) ? `${p.name} is already chosen.` : `${p.name} added.`;
  if (!chosen(p)) flip(p.id);
  $('find').value = '';
}
$('find').addEventListener('change', add);
$('find').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
$('find').addEventListener('input', () => { $('findmsg').textContent = ''; });

/* ---- explanations on hover and focus ---- */
const tip = $('tip'), hide = () => { tip.hidden = true; };
for (const ev of ['pointerover', 'focusin']) document.addEventListener(ev, e => {
  const el = e.target.closest?.('[data-tip]'); if (!el) { hide(); return; }
  tip.innerHTML = el.dataset.tip; tip.hidden = false;
  const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
  tip.style.left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), innerWidth - t.width - 8) + 'px';
  tip.style.top = (r.bottom + 8 + t.height < innerHeight ? r.bottom + 8 : Math.max(8, r.top - t.height - 8)) + 'px';
});
addEventListener('scroll', hide, { passive: true, capture: true });
addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
// Another link opened in the same tab.
addEventListener('hashchange', () => location.reload());
draw();
})();
