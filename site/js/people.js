(() => {
'use strict';
const D = window.RITUALS, $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const century = p => Math.floor((p.born - 1) / 100) + 1;

// 1 yes, 0 no, undefined not known. A no needs a statement in the book, or a timetable that would show the habit and does not.
const inTimetable = new Set(D.factTypes.filter(f => f.timetableShows).map(f => f.id));
const answer = (p, id) => p.facts[id]?.value ?? (p.assumed.includes(id) ? 0 : undefined);

/* Everything that can be selected. Every selected habit gets a colour and its own strip in each square.
   Several fields or centuries mean any of them; a person can have more than one field.
   These two decide who is shown at all; habits only colour the squares. */
const options = D.factTypes.map(f => ({ id: f.id, label: f.label, negative: f.negative, group: f.group, hint: f.definition, has: p => answer(p, f.id) === 1 }));
const single = (group, prefix, get, name) => [...new Set(D.people.flatMap(get))].sort((a, b) => a > b ? 1 : -1)
  .forEach(v => options.push({ id: prefix + String(v).toLowerCase().replace(/[^a-z0-9]+/g, '-'), label: name(v), group, single: true, has: p => [get(p)].flat().includes(v) }));
single('Field', 'field-', p => p.fields, v => v);
single('Born in the', 'born-', century, v => `${v}th century`);
options.unshift(...options.splice(D.factTypes.length));  // first, because these decide who is shown
const byId = new Map(options.map(o => [o.id, o]));
/* What is selected, and whether the person should have it (1) or not (0). In the address, "not." marks the second. */
const picked = new Map(decodeURIComponent(location.hash.slice(1)).split(',')
  .map(x => x.startsWith('not.') ? [x.slice(4), 0] : [x, 1]).filter(([id, v]) => byId.has(id) && (v || !byId.get(id).single)));
// People for whom every selected habit is not known are hidden unless asked for.
let showUnknown = location.hash.slice(1).split(',').includes('show-unknown');
/* "or" (the default): a person matches with at least one selected habit. "and": only with all of them. */
let mode = location.hash.slice(1).split(',').includes('and') ? 'and' : 'or';
/* Whether a person matches the selected habits as a whole: true, false, or null while unknown answers could still decide it. */
function matchAll(p, ids) {
  if (!ids.length) return true;
  if (mode === 'and') return ids.every(id => fits(p, id)) ? true : ids.some(id => answer(p, id) != null && !fits(p, id)) ? false : null;
  // In "or" mode everyone with at least one known answer counts: a person who matches none of the known ones does not match.
  return ids.some(id => fits(p, id)) ? true : ids.some(id => answer(p, id) != null) ? false : null;
}
const fits = (p, id) => answer(p, id) === picked.get(id);
const label = id => picked.get(id) === 0 ? byId.get(id).negative : byId.get(id).label;
/* How many of these people match, out of those for whom the book says yes or no. */
const known = (people, id) => people.filter(p => answer(p, id) != null);
const share = (n, of) => of ? `${Math.round(n / of * 100)} %` : 'not known';
const swatch = id => `<i class="${picked.get(id) === 0 ? 'not' : ''}" style="--k:${colour(id)}"></i>`;
const inWho = (p, ids) => ids.map(id => byId.get(id)).every(o => ids.some(id => byId.get(id).group === o.group && byId.get(id).has(p)));

/* Surnames that occur twice get an initial. */
const times = {};
for (const p of D.people) times[p.sort_name] = (times[p.sort_name] || 0) + 1;
const short = p => times[p.sort_name] > 1 ? `${p.name[0]}. ${p.sort_name}` : p.sort_name;

$('picks').innerHTML = [...new Set(options.map(o => o.group))].map(g => `<div class="group${g === 'Born in the' ? ' last-who' : ''}" role="group" aria-label="${esc(g)}"><span>${esc(g)}</span>` +
  options.filter(o => o.group === g).map(o => `<button type="button" class="chip" data-id="${esc(o.id)}" title="${esc(o.hint)}"><span></span><small></small></button>`).join('') + (g === 'Born in the' ? '<button type="button" class="clear" id="clearWho" hidden>Clear field and century</button>' : '') + '</div>').join('');
$('squares').innerHTML = D.people.map(p => `<li><a${/[^\s-]{11}/.test(short(p)) ? ' class="long"' : ''} href="index.html#${encodeURIComponent(p.id)}" data-id="${esc(p.id)}"><span class="segs" aria-hidden="true"></span>${esc(short(p))}</a></li>`).join('');

/* Each selected habit gets a colour of its own and keeps it until it is deselected.
   There are eight that can be told apart; any further habits share a neutral one. */
const COLOURS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#8c5a3c'];
const slots = [];
const colour = id => COLOURS[slots.indexOf(id)] ?? '#7d8ba3';
function giveColours(ids) {
  slots.forEach((id, i) => { if (!ids.includes(id)) slots[i] = null; });
  for (const id of ids) if (!slots.includes(id)) { const free = slots.indexOf(null); slots[free < 0 ? slots.length : free] = id; }
}
const whoWords = ids => [['Field', ''], ['Born in the', 'born in the ']].map(([g, before]) =>
  [before, ids.map(id => byId.get(id)).filter(o => o.group === g).map(o => o.label.toLowerCase()).join(' or ')]).filter(x => x[1]).map(x => x.join('')).join(' + ');
function draw() {
  const who = [...picked.keys()].filter(id => byId.get(id).single);
  giveColours([...picked.keys()].filter(id => !byId.get(id).single));
  const habits = slots.filter(Boolean);
  const here = D.people.filter(p => inWho(p, who));
  const silent = here.filter(p => habits.length && habits.every(id => answer(p, id) == null));
  const shown = new Set(here.filter(p => showUnknown || !silent.includes(p)).map(p => p.id));
  for (const b of $('picks').querySelectorAll('[data-id]')) {
    const o = byId.get(b.dataset.id), on = picked.has(o.id);
    // A field or century shows how many people it would show. A habit shows its share of the people with a known answer.
    const n = o.single ? D.people.filter(p => o.has(p) && inWho(p, who.filter(id => byId.get(id).group !== o.group))).length : here.filter(p => answer(p, o.id) === (picked.get(o.id) ?? 1)).length;
    b.querySelector('span').textContent = on ? label(o.id) : o.label;
    const of = o.single ? 0 : known(here, o.id).length;
    b.querySelector('small').textContent = o.single ? n : share(n, of);
    if (!o.single) b.title = `${o.hint ? o.hint + '. ' : ''}${n} of the ${of} people whose answer is known${inTimetable.has(o.id) ? '. Missing from a timetable counts as no' : ''}`;
    b.setAttribute('aria-pressed', on);
    if (on) b.dataset.state = picked.get(o.id); else delete b.dataset.state;
    b.classList.toggle('coloured', on && !o.single);
    b.style.setProperty('--k', on && !o.single ? colour(o.id) : '');
    b.classList.toggle('empty', !n && !on);
  }
  for (const a of $('squares').querySelectorAll('a')) {
    const p = D.people.find(q => q.id === a.dataset.id), v = habits.map(id => answer(p, id));
    a.parentElement.hidden = !shown.has(p.id);
    a.classList.toggle('off', matchAll(p, habits) !== true);
    a.querySelector('.segs').innerHTML = habits.map((id, i) => fits(p, id) ? swatch(id) : v[i] == null ? '<i class="q">?</i>' : '<i class="n"></i>').join('');
    const list = x => habits.filter((_, i) => v[i] === x).map(id => byId.get(id).label.toLowerCase()).join(', ');
    a.setAttribute('aria-label', p.name + (list(1) && `. Yes: ${list(1)}`) + (list(0) && `. No: ${list(0)}`) + (list(undefined) && `. Not mentioned: ${list(undefined)}`));
  }
  const all = here.filter(p => matchAll(p, habits) === true).length;
  const sure = here.filter(p => matchAll(p, habits) != null).length;
  const together = habits.length === 2 ? (mode === 'and' ? 'Both' : 'Either') : mode === 'and' ? `All ${habits.length}` : `Any of ${habits.length}`;
  $('count').innerHTML = esc(who.length || shown.size < D.people.length ? `${shown.size} of ${D.people.length} people shown${who.length ? `: ${whoWords(who)}` : ''}.` : `${D.people.length} people.`) +
    habits.map(id => ` <span class="tally">${swatch(id)}${esc(label(id))}: ${here.filter(p => fits(p, id)).length} of ${known(here, id).length}</span>`).join('') +
    (habits.length > 1 ? ` <span class="tally"><i></i>${together}: ${all} of ${sure}</span>` : '');
  /* A bar per selected habit with the share of people who match it, and one for all of them together.
     Shares are of the people whose answers are known; the numbers themselves appear on hovering. */
  /* Habits that differ only in length stand together in the chart, the shorter first. */
  const SPANS = [['break_60', 'long_break'], ['lunch_90', 'lunch_120']];
  const order = id => { const g = SPANS.find(x => x.includes(id)); return g ? Math.min(...g.map(x => habits.includes(x) ? habits.indexOf(x) : Infinity)) + g.indexOf(id) / 10 : habits.indexOf(id); };
  const bars = [...habits].sort((a, b) => order(a) - order(b)).map(id => ({ cls: picked.get(id) === 0 ? 'neg' : '', k: colour(id), name: label(id), n: here.filter(p => fits(p, id)).length, of: known(here, id).length }));
  if (habits.length > 1) bars.push({ cls: 'all', k: '', name: together, n: all, of: sure });
  // In "or" mode a second column counts only the people for whom every selected habit is known.
  if (habits.length > 1 && mode === 'or') {
    const full = here.filter(p => habits.every(id => answer(p, id) != null));
    bars.push({ cls: 'all full', k: '', name: `${together}, all known`, n: full.filter(p => habits.some(id => fits(p, id))).length, of: full.length });
  }
  $('chart').hidden = !bars.length;
  $('chart').setAttribute('aria-label', bars.map(b => `${b.name}: ${share(b.n, b.of)}, ${b.n} of ${b.of}`).join('; '));
  $('chart').innerHTML = !bars.length ? '' : `<h2>How many match</h2><p class="bc-sub">Percentages are out of the people shown whose answer is known, so each column has its own total. Point at a column for the numbers.</p>` +
    `<div class="bc-plot" style="--n:${bars.length}"><div class="bc-y" aria-hidden="true">${[1, .5, 0].map(y => `<span style="--y:${y}">${y * 100} %</span>`).join('')}</div>` +
    bars.map(b => `<div class="bc-col ${b.cls}" tabindex="0" style="--k:${b.k};--p:${b.of ? b.n / b.of : 0}" data-tip="${esc(`<strong>${esc(b.name)}</strong>${b.n} of ${b.of} people whose ${b.cls === 'all full' ? 'answers are all known' : b.cls === 'all' ? (mode === 'and' ? 'answers decide it' : 'answer is known for at least one') : 'answer is known'}`)}">` +
      `<div class="bc-track"><span class="bc-bar"><b>${b.of ? Math.round(b.n / b.of * 100) + ' %' : '–'}</b></span></div><span class="bc-name">${esc(b.name)}</span></div>`).join('') + '</div>';
  $('result').hidden = habits.length < 2;
  // Out of everyone for whom the known answers decide it, whether or not they are on show.
  $('result').innerHTML = habits.length < 2 ? '' : `<strong>${all} of ${sure}</strong> people ${mode === 'and' ? 'for whom it is known' : 'with at least one known answer'} match ${mode === 'and' ? (habits.length === 2 ? 'both' : `all ${habits.length}`) : (habits.length === 2 ? 'at least one of the two' : `at least one of the ${habits.length}`)}${sure ? ` (${share(all, sure)})` : ''}: ${esc(habits.map(id => label(id).toLowerCase()).join(mode === 'and' ? ' + ' : ' or '))}.`;
  $('mode').hidden = habits.length < 2;
  for (const b of $('mode').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.mode === mode);
  $('segkey').querySelector('.everything').textContent = mode === 'and' ? 'matches everything selected' : 'matches at least one';
  $('unknown').hidden = !silent.length;
  $('unknown').querySelector('span').textContent = `Show ${silent.length} not known`;
  $('unknown').setAttribute('aria-checked', showUnknown);
  $('segkey').hidden = !habits.length;
  $('segkey').classList.toggle('sure', ![...shown].some(id => habits.some(h => answer(D.people.find(q => q.id === id), h) == null)));
  $('clear').hidden = !habits.length;
  $('clearWho').hidden = !who.length;
  try { history.replaceState(null, '', picked.size ? '#' + [...who, ...habits.map(id => (picked.get(id) === 0 ? 'not.' : '') + id), ...(mode === 'and' ? ['and'] : []), ...(showUnknown ? ['show-unknown'] : [])].join(',') : location.pathname + location.search); } catch { /* not available in some embedded previews */ }
}
$('picks').addEventListener('click', e => {
  const b = e.target.closest('[data-id]'); if (!b) return;
  const o = byId.get(b.dataset.id);
  // Habits go from off to yes, then to no if the book says so of anyone, then off again.
  const v = picked.get(o.id);
  if (v == null) picked.set(o.id, 1);
  else if (v === 1 && !o.single && D.people.some(p => answer(p, o.id) === 0)) picked.set(o.id, 0);
  else picked.delete(o.id);
  draw();
});
/* Two buttons: one for who is shown, one for the habits. */
const clear = (button, single) => $(button).addEventListener('click', () => {
  for (const id of [...picked.keys()]) if (Boolean(byId.get(id).single) === single) picked.delete(id);
  draw(); $('picks').querySelector(`[data-id="${options.find(o => Boolean(o.single) === single).id}"]`).focus({ preventScroll: true });
});
$('unknown').addEventListener('click', () => { showUnknown = !showUnknown; draw(); });
$('mode').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) { mode = b.dataset.mode; draw(); } });
clear('clearWho', true); clear('clear', false);

/* The full name, and how the person compares on what is selected. */
const tip = $('tip'), hide = () => { tip.hidden = true; };
function say(a) {
  const p = D.people.find(q => q.id === a.dataset.id);
  const lines = slots.filter(Boolean).map(id => byId.get(id)).map(o => {
    const f = p.facts[o.id];
    return `<em>${swatch(o.id)}${esc(o.label)}: ${!f ? (p.assumed.includes(o.id) ? 'no, it is not in the timetable' : '? Not known') : (f.value ? 'yes' : 'no') + (f.detail ? `. ${esc(f.detail)}` : '') + (f.source && D.sources[f.source] ? ` (${esc(D.sources[f.source].title)})` : '')}</em>`;
  });
  place(a, `<strong>${esc(p.name)}</strong>${esc(p.profession)}, ${p.died ? `${p.born}–${p.died}` : `born ${p.born}`}${lines.join('')}`);
}
function place(a, html) {
  tip.innerHTML = html;
  tip.hidden = false;
  const r = a.getBoundingClientRect(), t = tip.getBoundingClientRect();
  tip.style.left = Math.min(Math.max(8, r.left + r.width / 2 - t.width / 2), innerWidth - t.width - 8) + 'px';
  tip.style.top = (r.bottom + 8 + t.height < innerHeight ? r.bottom + 8 : Math.max(8, r.top - t.height - 8)) + 'px';
}
for (const ev of ['pointerover', 'focusin']) document.addEventListener(ev, e => {
  const a = e.target.closest?.('.squares a'), c = e.target.closest?.('.chart [data-tip]');
  if (a) say(a); else if (c) place(c, c.dataset.tip); else hide();
});
addEventListener('scroll', hide, { passive: true });
addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
draw();
})();
