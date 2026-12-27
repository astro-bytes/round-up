// Round Up's own screens. The connections and common screens are in core.js, and the rules are in game.js.
"use strict";
const APP = {
  key: 'roundup', name: 'Round Up', least: 2, ordered: true,
  note: "An unofficial scorekeeper, not affiliated with the makers of any game.",
  invite: 'Keep score with us on Round Up!',
  lastStep: 'Play your game. After each round, type in your points.',
  describe: o => o ? `${o.name}: ${o.low ? 'lowest' : 'highest'} score wins. ${endsLine(o)}${houseLine(o)}` : 'The host is picking a game.',
};
const endsLine = o => o.end === 'score' ? `Ends when someone ${o.reset ? 'passes' : 'reaches'} ${goalText(o)}.` : o.end === 'rounds' ? `Ends after ${plural(o.rounds, 'round')}.` : 'Ends when you decide.';
const houseLine = o => (o.double ? ' Going out can double your score.' : '') + (o.call ? ` A wrong Cabo call adds ${o.call}.` : '');
// What someone taps if they're the one who ended the round.
const CLOSE = { skyjo: ['I ended the round', 'They ended the round', 'Who ended the round?'], cabo: ['I called Cabo', 'They called Cabo', 'Who called Cabo?'], uno: ['I went out', 'They went out', 'Who went out?'], reign: ['I went out first', 'They went out first', 'Who went out first?'] };
const closeWords = o => CLOSE[o.game] || ['I went out first', 'They went out first', 'Who went out first?'];
const dollars = n => `${n < 0 ? '−' : ''}$${(Math.abs(n) * 1000).toLocaleString('en-US')}`;
const num = n => !state?.opts?.cash ? `${n}`.replace('-', '−') : n ? `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US')}k` : '$0';
const gained = n => state?.opts?.cash ? `+${num(n)}` : signed(n);
const goalText = o => o.cash ? dollars(o.limit) : o.limit;
const person = (s, id) => s.players.find(p => p.id === id);
const called = (s, id) => { const p = person(s, id); return p ? nameOf(s, p) : 'Someone'; };
let helping = null, fixing = null, pick = null, asked = '', cheered = null, editingEnd = false;
const drafts = {};

function button(text, onclick, cls, pressed) {
  const b = el('button', text, cls); b.type = 'button'; b.onclick = onclick;
  if (pressed != null) b.setAttribute('aria-pressed', pressed);
  return b;
}
// Redraw without losing keyboard focus.
function fill(box, parts) {
  const at = [...box.querySelectorAll('button')].indexOf(document.activeElement);
  box.replaceChildren(...parts.filter(Boolean));
  if (at >= 0) box.querySelectorAll('button')[at]?.focus({ preventScroll: true });
}
let sureEnd = 0;   // ending the game takes a second tap

// ---- Typing in points ----
const valueOf = d => d.text === '' ? null : Number(d.text) * (d.minus ? -1 : 1);
const shown = d => (d.minus ? '−' : '') + (d.text || (d.minus ? '' : '0'));
function pad(d, redraw, minus = true) {
  const box = el('div', null, 'pad keys');
  for (const k of ['1', '2', '3', '4', '5', 'back', '6', '7', '8', '9', '0', 'sign']) {
    if (k === 'sign' && !minus) { box.append(el('span')); continue; }
    const b = button(k === 'back' ? '⌫' : k === 'sign' ? '+/−' : k, () => {
      // A number that was already sent starts over with the first digit.
      if (d.fresh && /\d/.test(k)) d.text = '';
      d.fresh = false;
      if (k === 'back') { if (d.text) d.text = d.text.slice(0, -1); else d.minus = false; }
      else if (k === 'sign') d.minus = !d.minus;
      else if (d.text.length < (state.opts.cash ? 3 : 4)) d.text = d.text === '0' ? k : d.text + k;
      redraw();
    });
    if (k === 'back') b.setAttribute('aria-label', 'Delete'); if (k === 'sign') b.setAttribute('aria-label', 'Plus or minus');
    box.append(b);
  }
  return box;
}
function draftFor(s, p) {
  const key = `${s.gameId}/${s.round}`;
  if (drafts[p.id]?.key !== key) drafts[p.id] = { key, text: '', minus: false, out: false };
  return drafts[p.id];
}
const waiting = s => s.players.filter(p => p.playing && !p.entry);
function waitingLine(s) { const left = waiting(s); return left.length > 3 ? `Waiting for ${left.length} people.` : `Waiting for ${list(left.map(p => nameOf(s, p) === 'You' ? 'you' : p.name))}.`; }
const entryText = (s, e) => s.opts.hand ? (e.out ? 'Went out' : `${e.n} left`) : `Added ${num(e.n)}`;

function stats(s, p, d) {
  const o = s.opts, box = el('div', null, 'stats');
  const part = (label, value, cls) => { const x = el('div'); x.append(el('span', label), el('b', value, cls)); return x; };
  const goal = o.end === 'score' ? part(o.reset ? 'Ends past' : 'Ends at', o.cash ? o.limit % 1000 ? `$${o.limit}k` : `$${o.limit / 1000}M` : o.limit) : o.end === 'rounds' ? part('Rounds left', Math.max(1, o.rounds - s.rounds.length)) : part('Round', s.round);
  box.append(part(p.id === s.me ? 'You have' : 'They have', num(p.score)), part(o.hand ? o.places ? 'Cards left' : 'Points left' : p.id === s.me ? 'Your round' : 'Their round', o.cash ? num(Number(d.text)) : shown(d), o.cash ? 'big money' : 'big'), goal);
  return box;
}
function drawEntry(box, s, p) {
  const o = s.opts, mine = p.id === s.me;
  if (p.entry) {
    const c = el('div', null, 'sent'), left = waiting(s);
    Object.assign(draftFor(s, p), { text: `${Math.abs(p.entry.n)}`, minus: p.entry.n < 0, out: p.entry.out, fresh: true });   // ready if they undo it
    c.append(el('h2', entryText(s, p.entry)), el('p', left.length ? waitingLine(s) : 'Everyone is in.'));
    return fill(box, [c]);
  }
  if (o.game === 'rack') return drawRack(box, s, p, mine);
  const d = draftFor(s, p), n = valueOf(d), close = Game.hasCloser(o), words = closeWords(o)[mine ? 0 : 1], taken = close && s.players.find(x => x.entry?.out);
  const redraw = () => render(), send = out => act('score', { id: p.id, n: n ?? 0, out });
  const go = button(n === null ? o.places ? 'Type your cards left' : 'Type the points' : o.hand ? `Send ${num(n)}` : o.cash ? `Add ${dollars(n)}` : `Add ${num(n)}`, () => send(d.out), 'gold go'); go.disabled = n === null;
  const parts = [stats(s, p, d), o.cash && el('p', 'In thousands: $225,000 is 225', 'hint how'), pad(d, redraw, !o.hand && !o.cash)];
  if (close && !taken && o.hand) parts.push(go, button(words, () => send(true), 'link'));
  else if (close && !taken) parts.push(button(words, () => { d.out = !d.out; redraw(); }, 'tick', d.out), go);
  else { d.out = false; parts.push(go); }
  fill(box, parts);
}

// Rack-O: say how many cards were in order, and the app works out the points.
const RUNS = [['None', 0], ['3', 50], ['4', 100], ['5', 200], ['6+', 400]];
function drawRack(box, s, p, mine) {
  const o = s.opts, d = draftFor(s, p), n = valueOf(d), pick = v => { d.text = `${v}`; d.minus = d.fresh = false; render(); }, won = s.players.some(x => x.entry?.n >= 75);
  if (won) d.rack = false;
  const grid = (cls, items) => { const g = el('div', null, `pad ${cls}`); for (const [text, v] of items) g.append(button(text, () => pick(v), '', n === v)); return g; };
  const go = button(n === null ? 'Tap how many cards' : d.rack || n >= 75 ? `Add ${n}` : `Add ${n} for ${plural(n / 5, 'card')}`, () => act('score', { id: p.id, n: n ?? 0, out: false }), 'gold go'); go.disabled = n === null;
  const flip = text => button(text, () => { d.rack = !d.rack; d.text = d.rack ? '75' : ''; d.minus = d.fresh = false; render(); }, 'link');
  fill(box, d.rack
    ? [stats(s, p, d), el('p', `${mine ? 'Your' : 'Their'} longest run`, 'hint how'), grid('five', RUNS.map(([t, v]) => [t, 75 + v])), go, flip(`${mine ? 'I' : 'They'} didn't get Rack-O`)]
    : [stats(s, p, d), el('p', 'How many cards in order?', 'hint how'), grid('five', Array.from({ length: 9 }, (_, i) => [`${i + 1}`, (i + 1) * 5])), go,
      !won && (o.bonus ? flip(`${mine ? 'I' : 'They'} got Rack-O!`) : button(`${mine ? 'I' : 'They'} got Rack-O: add 75`, () => act('score', { id: p.id, n: 75, out: false }), 'link'))]);
}

function drawHelper() {
  const s = state, p = person(s, helping);
  $('helperTitle').textContent = p.name; drawEntry($('helperForm'), s, p); $('helperUndo').hidden = !p.canUndo;
}
$('helperUndo').onclick = () => act('undo', { id: helping });
APP.enterFor = id => { helping = id; drawHelper(); openPanel('helper'); };

// ---- The game ----
const byPlace = (a, b) => a.place - b.place;
function ladder(s) {
  const o = s.opts, over = s.phase === 'over', ul = $('ladder');
  ul.replaceChildren(...[...s.players].sort(byPlace).map(p => {
    const li = el('li', null, `${p.lead ? 'lead ' : ''}${p.id === s.me ? 'me' : ''}`), top = el('div', null, 'top');
    top.append(el('span', p.place, 'rank'), el('b', nameOf(s, p)), el('span', [!p.online && 'Offline', !over && p.gain != null && gained(p.gain)].filter(Boolean).join(', '), 'sub'), el('span', num(p.score), 'pts')); li.append(top);
    if (o.end === 'score' && !over) { const bar = el('div', null, 'rate'), i = el('i'); i.style.width = `${Math.max(0, Math.min(100, p.score / o.limit * 100))}%`; bar.append(i); li.append(bar); }
    return li;
  }));
}
// The most interesting thing that happened last round.
function headline(s) {
  const r = s.rounds.at(-1), note = k => s.players.find(p => p.note === k), raw = p => r.entries[p.id].n;
  const pName = p => p.id === s.me ? 'Your' : `${p.name}'s`, low = p => s.players.filter(x => x !== p && r.entries[x.id] && raw(x) <= raw(p)).sort((a, b) => raw(a) - raw(b))[0];
  let p;
  if (s.tied) return [`${list(s.players.filter(x => x.lead).map(x => nameOf(s, x)))} are tied`, 'Play one more round to settle it.'];
  if (p = note('doubled')) { const x = low(p); return [`${pName(p)} ${num(raw(p))} doubled to ${num(raw(p) * 2)}`, `${nameOf(s, p)} went out, but ${x ? `${x.id === s.me ? 'you' : x.name} ${x.id === s.me ? 'were' : 'was'} ${raw(x) < raw(p) ? 'lower' : 'just as low'}` : 'someone was as low'}.`]; }
  if (p = note('reset')) return [`${nameOf(s, p)} hit exactly ${s.opts.limit}!`, `That drops ${p.id === s.me ? 'you' : 'them'} to ${num(p.score)}.`];
  if (p = note('wrong')) return [`Wrong call! ${nameOf(s, p)} got ${s.opts.call} extra`, "Someone else's cards were lower."];
  if (p = note('right')) return [`Good call! ${nameOf(s, p)} scored 0`, `${nameOf(s, p)} had the lowest cards.`];
  if (p = note('placed')) { const w = n => s.players.filter(x => x !== p && x.gain === n).map(x => x.id === s.me ? 'you' : x.name), cap = t => t[0].toUpperCase() + t.slice(1), say = (n, who) => who.length ? `${cap(list(who))} ${who.length > 1 || who[0] === 'you' ? 'get' : 'gets'} ${n}.` : ''; return [`${nameOf(s, p)} went out first: 3 points`, [say(2, w(2)), say(1, w(1))].filter(Boolean).join(' ')]; }
  if (p = note('collected')) return [`${nameOf(s, p)} went out`, `That's worth ${plural(p.gain, 'point')}.`];
  const got = s.players.filter(x => x.gain != null); if (!got.length) return ['Round over', ''];
  const top = Math[s.low ? 'min' : 'max'](...got.map(x => x.gain)), who = got.filter(x => x.gain === top);
  return [`Best round: ${who.length > 3 ? `${who.length} people` : list(who.map(x => nameOf(s, x)))}`, `${s.opts.cash ? dollars(top) : plural(top, 'point').replace('-', '−')}${who.length > 1 ? ' each' : ''}.`];
}
const wild = r => ({ 11: 'Jacks', 12: 'Queens', 13: 'Kings' })[Math.min(13, r + 2)] || `${r + 2}s`;

function drawGame(s, me) {
  const o = s.opts, play = s.phase === 'play', between = s.phase === 'between', over = s.phase === 'over', host = s.host === s.me, winners = s.players.filter(p => p.won);
  $('deal').hidden = !(play && o.game === 'crowns'); if (!$('deal').hidden) $('deal').textContent = `Deal ${Math.min(13, s.round + 2)} cards. ${wild(s.round)} are wild.`;
  $('entry').hidden = !play || !me.playing || s.askCloser; if (play && me.playing) drawEntry($('entry'), s, me);
  $('sitOut').hidden = !play || me.playing;
  $('ask').hidden = !s.askCloser;
  if (s.askCloser) {
    $('askTitle').textContent = closeWords(o)[2];
    fill($('askPick'), [...s.players.filter(p => p.entry).map(p => button(nameOf(s, p), () => act('closer', { id: p.id }))), !o.hand && button('Nobody', () => act('closer', {}))]);
  }
  $('news').hidden = !between; if (between) { const [a, b] = headline(s); $('newsTitle').textContent = a; $('newsText').textContent = b; $('newsText').hidden = !b; }
  $('winner').hidden = !over;
  if (over) {
    const youWon = winners.some(p => p.id === s.me);
    $('winnerName').textContent = winners.length > 1 ? `${list(winners.map(p => nameOf(s, p)))} tied!` : youWon ? 'You win!' : `${winners[0]?.name} wins!`;
    $('winnerText').textContent = `${s.low ? 'Lowest' : 'Highest'} score after ${plural(s.rounds.length, 'round')}`;
  }
  $('ladder').hidden = play; if (!play) ladder(s);
  $('next').hidden = !between; $('end').hidden = !(host && s.canEnd && (between || (play && !waiting(s).some(p => p.id !== s.me && p.entry))));
  $('end').textContent = sureEnd ? s.tied ? 'Tap again to share the win' : 'Tap again to end it' : s.tied ? 'Call it a tie' : 'End the game now';
}
$('next').onclick = () => act('next');
$('end').onclick = () => {
  if (sureEnd) { clearTimeout(sureEnd); sureEnd = 0; return act('end'); }
  sureEnd = setTimeout(() => { sureEnd = 0; render(); }, 3500); render();
};

function drawPlayers(s) {
  const lobby = s.phase === 'lobby', play = s.phase === 'play', list = $('players');
  $('listTitle').parentElement.hidden = list.hidden = !lobby && !play && !editing;
  $('listTitle').textContent = lobby ? `Players (${s.players.length})` : 'Players';
  $('tally').textContent = play && !editing ? `${s.players.filter(p => p.entry).length} of ${s.players.filter(p => p.playing).length} done` : '';
  list.className = editing ? 'edit' : s.players.length > 8 ? 'many' : '';
  list.replaceChildren(...s.players.map((p, i) => {
    const li = el('li', null, `p${p.id === s.me ? ' me' : ''}${play && !editing && p.entry ? ' done' : ''}`), who = el('div', null, 'who');
    const notes = lobby || editing ? [p.id === s.host && 'Host', p.noPhone && 'No phone'] : [!p.playing ? 'Next round' : p.entry ? entryText(s, p.entry) + (p.entry.out && !s.opts.hand ? ', ended it' : '') : 'Adding'];
    if (!p.online) notes.push('Offline');
    who.append(el('span', nameOf(s, p), 'n')); const note = notes.filter(Boolean).join(', '); if (note) who.append(el('small', note)); li.append(who); li.dataset.face = p.id;
    if (editing) editButtons(li, s, p, i, s.players.length);
    else if (play) {
      li.append(el('b', num(p.score)));
      if (p.playing && canActFor(s, p)) { const b = el('button', p.entry ? 'Edit' : 'Add', 'proxy'); b.dataset.enter = p.id; b.setAttribute('aria-label', `Add points for ${p.name}`); li.append(b); }
    }
    return li;
  }));
}

function render() {
  const s = state; if (!s) return;
  if (s.host !== s.me || s.phase === 'over') editing = false;
  document.body.classList.toggle('between', s.phase === 'between' || s.phase === 'over');
  drawPlayers(s);
  if ($('rules').open) drawRules();
  if ($('sheet').open) drawSheet();
  if ($('fix').open) { if (s.rounds[fixing.round] && (s.host === s.me || s.rounds[fixing.round].entries[s.me])) drawFix(); else $('fix').close(); }
  if ($('helper').open) { const p = person(s, helping); if (s.phase === 'play' && p?.playing && canActFor(s, p)) drawHelper(); else $('helper').close(); }
  const more = drawShell(s, { title: s.title, sub: s.phase === 'over' ? '' : `Round ${s.round}`, undo: s.canUndo, sheet: s.rounds.length > 0, rules: !!s.opts });
  $('title').classList.toggle('long', $('title').textContent.length > 20);
  $('openPick').hidden = s.host !== s.me || s.phase !== 'lobby'; $('openPick').textContent = s.opts ? 'Change game' : 'Pick a game'; $('change').hidden = s.host !== s.me;
  if (s.phase === 'lobby') {
    $('openSetup').hidden = s.host !== s.me || !s.opts; $('start').disabled = !s.opts || s.players.length < APP.least;
    if (s.host === s.me && !s.opts && asked !== s.gameId) { asked = s.gameId; openPicker(); }
  }
  if (more) drawGame(s, person(s, s.me));
}
$('undo').onclick = () => act('undo');
$('change').onclick = () => { if (act('again')) openPicker(); };

// ---- Picking a game and its rules ----
function openPicker() {
  $('games').replaceChildren(...Object.entries(Game.GAMES).filter(([k]) => k !== 'other').map(([k, g]) => { const b = button(null, () => choose(k), 'game'); b.append(el('b', g.name), el('small', `${g.low ? 'Lowest' : 'Highest'} wins`)); return b; }));
  openPanel('picker');
}
$('otherGame').onclick = () => choose('other');
function choose(game) { openSetup(state.opts?.game === game ? state.opts : { ...Game.usual(game), name: game === 'other' ? '' : Game.usual(game).name }); }
function openSetup(o) {
  pick = { ...o }; editingEnd = state.phase !== 'lobby';
  $('gameName').value = pick.name; $('limit').value = pick.limit; $('rounds').value = pick.rounds;
  drawSetup(); openPanel('setup');
}
$('openPick').onclick = openPicker;
$('openSetup').onclick = () => openSetup(state.opts);
function drawSetup() {
  const o = pick, base = Game.GAMES[o.game];
  $('setupTitle').textContent = editingEnd ? 'When it ends' : o.game === 'other' ? 'Your game' : base.name;
  $('nameRow').hidden = o.game !== 'other' || editingEnd; $('winRow').hidden = editingEnd;
  const seg = (id, options, value, set) => fill($(id), options.map(([v, text]) => button(text, () => { set(v); drawSetup(); }, '', v === value)));
  seg('winPick', [[true, 'Lowest score'], [false, 'Highest score']], o.low, v => { o.low = v; });
  seg('endPick', [['score', 'At a score'], ['rounds', 'After some rounds'], ['stop', 'When we stop']], o.end, v => { o.end = v; });
  $('limitRow').hidden = o.end !== 'score'; $('roundsRow').hidden = o.end !== 'rounds';
  const n = Number($(o.end === 'rounds' ? 'rounds' : 'limit').value) || 0, wins = `${o.low ? 'Lowest' : 'Highest'} score wins.`;
  $('endText').textContent = o.end === 'score' ? `Finish the round when someone ${o.reset && o.low ? 'passes' : 'hits'} ${goalText({ ...o, limit: n })}. ${wins}` : o.end === 'rounds' ? `Play ${plural(n, 'round')}. ${wins}` : `Tap End the game now after any round. ${wins}`;
  const house = editingEnd ? [] : [
    'double' in base && o.low && ['double', 'Double for going out', "If you go out and don't have the lowest score, yours doubles"],
    'bonus' in base && ['bonus', 'Bonus Rack-O', 'The winner earns 50 to 400 more for a run, like 14, 15, 16'],
    'reset' in base && o.low && o.end === 'score' && ['reset', `Exactly ${n} drops to ${Math.floor(n / 2)}`, 'Once for each player'],
  ].filter(Boolean);
  $('callRow').hidden = editingEnd || !('call' in base) || !o.low;
  seg('callPick', [[10, '10 extra'], [5, '5 extra'], [0, "Don't count it"]], o.call || 0, v => { o.call = v; });
  const hand = ['uno', 'reign'].includes(o.game) && !editingEnd;
  $('houseTitle').hidden = !house.length && !hand;
  $('unoText').hidden = !hand; $('unoText').textContent = o.game === 'reign' ? o.low ? 'Everyone scores the number of cards left in their hand.' : 'Type your cards left, and the app gives out the 3, 2 and 1 points.' : o.low ? 'Everyone keeps the points left in their own hand.' : "Whoever goes out gets the points left in everyone's hands.";
  fill($('house'), house.map(([k, title, about]) => { const b = button(null, () => { o[k] = !o[k]; drawSetup(); }, 'toggle'), t = el('span'); t.append(el('b', title), el('small', about)); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', !!o[k]); b.append(t, el('i')); return b; }));
}
for (const [id, step] of [['limit', 0], ['rounds', 1]]) {
  const box = $(id);
  box.oninput = () => { box.value = box.value.replace(/\D/g, ''); drawSetup(); };
  for (const [side, way] of [['Less', -1], ['More', 1]]) $(id + side).onclick = () => { const by = way * (step || (pick.cash ? 100 : 10)); box.value = Math.max(1, Math.min(id === 'limit' ? 9999 : 99, (Number(box.value) || 0) === 1 && by > 1 ? by : (Number(box.value) || 0) + by)); drawSetup(); };
}
$('setupForm').onsubmit = e => {
  e.preventDefault();
  if (pick.game === 'other' && !editingEnd && !$('gameName').value.trim()) return showError('Name your game first.');
  if (act('setup', { ...pick, name: $('gameName').value, limit: Number($('limit').value), rounds: Number($('rounds').value) })) { $('setup').close(); $('picker').close(); }
};

// ---- Score sheet ----
$('openSheet').onclick = () => { openPanel('sheet'); drawSheet(); };   // open first, so names can be measured
$('openRules').onclick = () => { drawRules(); openPanel('rules'); };
const MARKS = { doubled: '×2', wrong: 'Wrong call', right: 'Good call', reset: 'Reset', collected: 'Out', placed: 'Out' };
function drawSheet() {
  const s = state;
  $('sheetNote').textContent = `${s.opts.cash ? 'Scores are in thousands of dollars. ' : ''}Tap a round to fix a score.`;
  const num = n => `${n}`.replace('-', '−');   // plain thousands, so six columns of money fit
  sheetGrid('', s.players.map(p => ({ name: nameOf(s, p), me: p.id === s.me, total: num(p.score), lead: p.lead })), [
    // Someone who joined late starts with points.
    ...(s.players.some(p => p.start) ? [{ label: 'Start', cells: s.players.map(p => p.start ? { text: num(p.start) } : { text: '·', mark: 'dim' }) }] : []),
    ...s.rounds.map((r, i) => {
      const here = s.players.map(p => r.points[p.id]).filter(n => n != null), top = Math[s.low ? 'min' : 'max'](...here);
      return { label: i + 1, cells: s.players.map(p => { const n = r.points[p.id]; return n == null ? { text: '–', mark: 'dim' } : { text: num(n), sub: MARKS[r.notes[p.id]] || '', mark: n === top && here.some(x => x !== top) ? 'best' : '' }; }) };
    }),
  ]);
  // Tap a round's number to fix it.
  const late = s.players.some(p => p.start) ? 1 : 0;
  $('sheetTable').querySelectorAll('[data-row]').forEach(tr => {
    const i = tr.dataset.row - late; if (i < 0) return;
    if (s.host !== s.me && !s.rounds[i].entries[s.me]) return; const th = tr.firstElementChild, b = button(i + 1, () => openFix(i), 'roundNo'); b.setAttribute('aria-label', `Fix round ${i + 1}`); th.replaceChildren(b); tr.onclick = () => openFix(i); });
}
function openFix(round) { fixing = { round, id: null, d: null }; if (state.host !== state.me) pickFix(state.me); drawFix(); openPanel('fix'); }
function pickFix(id) { const n = state.rounds[fixing.round].entries[id].n; fixing.id = id; fixing.d = { text: `${Math.abs(n)}`, minus: n < 0, fresh: true }; }
function drawFix() {
  const s = state, r = s.rounds[fixing.round], host = s.host === s.me, here = s.players.filter(p => r.entries[p.id]), close = Game.hasCloser(s.opts), out = here.find(p => r.entries[p.id].out);
  $('fixTitle').textContent = `Round ${fixing.round + 1}`;
  const parts = [], d = fixing.d;
  if (host) {
    parts.push(el('p', d ? '' : 'Tap whose points to fix.', 'hint')); if (d) parts.pop();
    const grid = el('div', null, 'who2');
    for (const p of here) { const b = button(null, () => { pickFix(p.id); drawFix(); }, '', p.id === fixing.id); b.append(el('span', nameOf(s, p)), el('b', num(r.entries[p.id].n))); grid.append(b); }
    parts.push(grid);
  }
  if (d) {
    const show = el('div', null, 'stats one'), x = el('div'); x.append(el('span', `${fixing.id === s.me ? 'Your' : `${called(s, fixing.id)}'s`} ${s.opts.places ? 'cards left' : s.opts.hand ? 'points left' : 'points'}`), el('b', shown(d), 'big')); show.append(x);
    const keys = pad(d, drawFix, !s.opts.hand && !s.opts.cash);
    const n = valueOf(d), go = button('Save', () => { if (act('fix', { round: fixing.round, id: fixing.id, n }) || (!room && link?.open)) $('fix').close(); }, 'gold go'); go.disabled = n === null;
    parts.push(show, keys, go);
  }
  if (close && host && !d) {
    parts.push(el('p', closeWords(s.opts)[2], 'ask')); const grid = el('div', null, 'who2');
    for (const p of here) grid.append(button(nameOf(s, p), () => act('fix', { round: fixing.round, closer: p.id }), '', p === out));
    if (!s.opts.hand) grid.append(button('Nobody', () => act('fix', { round: fixing.round, closer: null }), '', !out));
    parts.push(grid);
  }
  fill($('fixForm'), parts);
}

// ---- Rules ----
const SCORING = {
  golf: ['Add up the cards left in front of you, using the card values your group plays with.'],
  skyjo: ['Add up the numbers on your cards.', 'Three of the same number in a column? Discard the column, so it counts for nothing.'],
  crowns: ['Count the cards you couldn\'t use.', 'Number cards are worth their number. Jacks are 11, Queens 12 and Kings 13.', 'Wild cards are 20, and Jokers are 50.'],
  cabo: ['Add up the numbers on your cards.'],
  rummy: ['Add up the cards you laid down, then take away the cards left in your hand.', 'Your score for a round can be below zero.'],
  uno: ['Count the cards left in your hand.', 'Number cards are worth their number.', 'Skip, Reverse and Draw Two are 20 each.', 'Wild cards are 50 each.'],
  flip7: ['Add up your number cards. If you have ×2, double them, then add any plus cards.', 'Seven different numbers earn 15 more.', 'If you bust, type 0.'],
  nertz: ['Get 1 point for each card you played in the middle.', 'Lose 2 for each card left in your Nertz pile.', 'Your score for a round can be below zero.'],
  rack: ['Got Rack-O? Score 75.', 'Everyone else gets 5 for each card in order, starting at the slot marked 5. Stop at the first card that\'s out of order.'],
  reign: ['When someone runs out of cards, everyone else counts the cards still in their hand.', 'The app gives out the points: 3 for going out first, 2 for the fewest cards left, and 1 for the next fewest.', 'Tied for second? You each get 2, and nobody gets 1. Tied for third? You each get 1.'],
  cover: ['When all the cards have been played, add up every card in your stack. Gold and silver count too.', 'Making piles of $100,000 is a quick way to count.', 'Type it without the last three zeros, so $225,000 is 225.'],
  other: ['Type in the points you got this round. Use +/− for points below zero.'],
};
function drawRules() {
  const s = state, o = s.opts, r = ruleWriter(), host = s.host === s.me; if (!o) return;
  const bullets = lines => { const ul = el('ul'); ul.append(...lines.map(t => el('li', t))); r.out.push(ul); };
  r.title(`Scoring ${o.name}`); bullets(SCORING[o.game]);
  if (o.collect) r.para("Whoever goes out gets the points from everyone else's hands.");
  if (o.bonus) r.para('Bonus Rack-O: whoever gets Rack-O earns more for their longest run of numbers in a row. 3 cards earn 50, 4 earn 100, 5 earn 200, and 6 or more earn 400.');
  if (o.double) r.para(`If you end the round and someone ties or beats you, your points double. Scores of zero or less don't.`);
  if (o.call) r.para(`If you call Cabo and have the lowest cards, or tie for it, you score 0. If you don't, add ${o.call} to your cards.`);
  if (o.reset) r.para(`Land on exactly ${o.limit} and you drop to ${Math.floor(o.limit / 2)}. That works once for each player.`);
  r.title('Winning'); r.para(`${endsLine(o)} ${o.low ? 'Lowest' : 'Highest'} score wins.`);
  r.para('If first place is tied, play another round. The host can also call it a tie.');
  if (host && ['play', 'between'].includes(s.phase)) r.out.push(button('Change when it ends', () => { $('rules').close(); openSetup(s.opts); }, 'link'));
  fill($('rulesBody'), r.out);
}

boot();
