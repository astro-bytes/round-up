const VERSION = '10, Dec 26, 2026';   // set when publishing
// Rules and scoring. This runs on the host's phone, which is the only copy of the game that counts.
const Game = (() => {
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', LEAST = 2, MAX_PLAYERS = 12, BIGGEST = 9999;
// Each game's usual setup. `closer` is what the person who ends the round did, for games where that changes the score.
const GAMES = {
  golf: { name: 'Golf', low: true, end: 'score', limit: 100, rounds: 9, double: false },
  skyjo: { name: 'Skyjo', low: true, end: 'score', limit: 100, rounds: 5, double: true },
  crowns: { name: 'Five Crowns', low: true, end: 'rounds', limit: 100, rounds: 11 },
  cabo: { name: 'Cabo', low: true, end: 'score', limit: 100, rounds: 4, call: 10, reset: true },
  rummy: { name: 'Rummy 500', low: false, end: 'score', limit: 500, rounds: 5 },
  uno: { name: 'Uno', low: false, end: 'score', limit: 500, rounds: 5 },
  flip7: { name: 'Flip 7', low: false, end: 'score', limit: 200, rounds: 5 },
  nertz: { name: 'Nertz', low: false, end: 'score', limit: 100, rounds: 5 },
  rack: { name: 'Rack-O', low: false, end: 'score', limit: 500, rounds: 5, bonus: false },
  reign: { name: 'Reign of Dragoness', low: false, end: 'rounds', limit: 15, rounds: 5 },
  cover: { name: 'Cover Your Assets', low: false, end: 'score', limit: 1000, rounds: 3, cash: true },   // points are thousands of dollars
  other: { name: '', low: true, end: 'score', limit: 100, rounds: 5, double: false },
};

class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const sum = list => list.reduce((a, b) => a + b, 0);
const tidy = (text, max) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, max);

// Keeps only the rules that make sense together.
function cleanRules(o) {
  const base = GAMES[o.game], low = o.low === true, end = ['score', 'rounds', 'stop'].includes(o.end) ? o.end : base.end;
  return {
    game: o.game, name: o.game === 'other' ? tidy(o.name, 18) || 'Our game' : base.name, low, end, limit: o.limit, rounds: o.rounds,
    double: 'double' in base && low && o.double === true,
    call: 'call' in base && low && [5, 10].includes(o.call) ? o.call : 0,
    reset: 'reset' in base && low && end === 'score' && o.reset === true,
    bonus: 'bonus' in base && o.bonus === true,   // Bonus Rack-O: extra for a run
    cash: base.cash === true,
    collect: o.game === 'uno' && !low, places: o.game === 'reign' && !low, hand: !low && ['uno', 'reign'].includes(o.game),   // whoever goes out gets the points left in everyone's hands
  };
}
const usual = game => cleanRules({ game, ...GAMES[game] });
const hasCloser = o => !!(o.double || o.call || o.hand);

// Someone who joins late starts level with last place, so joining late is never an advantage.
const lateStart = room => room.rounds.length ? Math[room.opts.low ? 'max' : 'min'](...room.players.map(p => scoreOf(room, p))) : 0;
function join(room, rawName, noPhone = false) {
  const name = tidy(rawName, 16);
  need(name, 'Enter your name first.');
  const same = room.players.find(p => p.name.toLowerCase() === name.toLowerCase());
  // Someone whose phone lost its place, or who was playing without one, can get in by typing the same name.
  if (same && !noPhone && (same.noPhone || !same.online) && same.id !== room.host) { same.noPhone = false; same.token = newId(); return same; }
  need(!same || !noPhone, `${same?.name} is already in the game. They can get back in on their own phone.`);
  need(!same, `${same?.name} is already playing. If that's you, close your other tab and try again. If not, pick another name.`);
  need(room.players.length < MAX_PLAYERS, `This game is full. It takes up to ${MAX_PLAYERS} players.`);
  need(room.phase !== 'over', 'This game is over. Join the next one.');
  // Someone who joins during a round plays from the next one.
  const player = { id: newId(), token: newId(), name, online: true, noPhone, from: room.rounds.length + (room.phase === 'play' ? 1 : 0), start: room.phase === 'lobby' ? 0 : lateStart(room) };
  room.players.push(player);
  return player;
}
function create(name) {
  const code = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => LETTERS[n % LETTERS.length]).join('');
  const room = { code, phase: 'lobby', opts: null, rounds: [], pending: {}, players: [], host: null, peerToken: newId(), gameId: newId() };
  room.host = join(room, name).id;
  return room;
}

const inRound = room => room.players.filter(p => p.from <= room.rounds.length);
const scoreOf = (room, p) => p.start + sum(room.rounds.map(r => r.points[p.id] || 0));
const everyoneSent = room => { const now = inRound(room); return now.length > 0 && now.every(p => room.pending[p.id]); };
const closerOf = entries => Object.keys(entries).find(id => entries[id].out) || null;

// What each person scores for a round, and why it isn't just what they typed.
function pointsFor(o, entries) {
  const ids = Object.keys(entries), out = closerOf(entries), points = {}, notes = {};
  for (const id of ids) points[id] = o.hand ? 0 : entries[id].n;
  if (out && o.collect) { points[out] = sum(ids.map(id => id === out ? 0 : entries[id].n)); notes[out] = 'collected'; }
  // Reign of Dragoness: 3 for going out, then 2 for the fewest cards left and 1 for the next fewest.
  // Everyone tied for second gets 2, and then nobody gets 1.
  if (out && o.places) {
    const left = ids.filter(id => id !== out), counts = [...new Set(left.map(id => entries[id].n))].sort((a, b) => a - b), at = n => left.filter(id => entries[id].n === n), second = at(counts[0]);
    points[out] = 3; notes[out] = 'placed';
    for (const id of second) points[id] = 2;
    if (second.length === 1) for (const id of at(counts[1])) points[id] = 1;
  }
  const mine = out && entries[out].n, others = ids.filter(id => id !== out).map(id => entries[id].n);
  // Skyjo: a tie counts as not being lowest, and only a score above zero doubles.
  if (out && o.double && mine > 0 && others.some(n => n <= mine)) { points[out] = mine * 2; notes[out] = 'doubled'; }
  // Cabo: a tie for lowest is a good call.
  if (out && o.call) { if (others.some(n => n < mine)) { points[out] = mine + o.call; notes[out] = 'wrong'; } else { points[out] = 0; notes[out] = 'right'; } }
  return { points, notes };
}
// Works out every round again from what people typed, so a fix in an old round carries through.
function recount(room) {
  const o = room.opts, total = Object.fromEntries(room.players.map(p => [p.id, p.start])), used = {};
  for (const r of room.rounds) {
    Object.assign(r, pointsFor(o, r.entries));
    for (const id in r.points) {
      total[id] = (total[id] || 0) + r.points[id];
      if (o.reset && total[id] === o.limit && !used[id]) { const drop = o.limit - Math.floor(o.limit / 2); used[id] = true; r.points[id] -= drop; total[id] -= drop; r.notes[id] = 'reset'; }
    }
  }
}
const best = room => { const all = room.players.map(p => scoreOf(room, p)); return Math[room.opts.low ? 'min' : 'max'](...all); };
const leaders = room => { const top = best(room); return room.players.filter(p => scoreOf(room, p) === top).map(p => p.id); };
function reachedEnd(room) {
  const o = room.opts;
  if (!room.rounds.length || o.end === 'stop') return false;
  if (o.end === 'rounds') return room.rounds.length >= o.rounds;
  // With Cabo's reset, landing on the limit isn't over it.
  return room.players.some(p => { const n = scoreOf(room, p); return o.reset ? n > o.limit : n >= o.limit; });
}
// Between rounds: is the game over? A tie for first plays on, unless the host ends it.
function settle(room) { room.phase = room.stopped || (reachedEnd(room) && leaders(room).length === 1) ? 'over' : 'between'; }
function finishRound(room) {
  if (room.phase !== 'play' || !everyoneSent(room)) return;
  if (hasCloser(room.opts) && !closerOf(room.pending) && !room.nobody) return;   // someone still has to say who ended it
  room.rounds.push({ entries: room.pending }); room.pending = {}; room.nobody = false;
  recount(room); settle(room);
}

const hostOnly = (room, me) => need(room.host === me.id, 'Only the host can do that.');
// Players act for themselves. The host also acts for people without a phone, or whose phone has dropped off.
function actingFor(room, me, id) {
  if (!id || id === me.id) return me;
  hostOnly(room, me);
  const p = room.players.find(x => x.id === id && (x.noPhone || !x.online));
  need(p, 'They can do that on their own phone.');
  return p;
}
// Your last score can be taken back until someone sends one for the next round.
function canUndo(room, p) {
  if (room.phase === 'lobby') return false;
  if (room.phase === 'play' && room.pending[p.id]) return true;
  if (room.phase === 'over' && p.id !== room.host) return false;
  return !Object.keys(room.pending).length && (!!room.rounds.at(-1)?.entries[p.id] || (room.phase === 'over' && !!room.stopped));
}
const goodNumber = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
function checkEnding(body) {
  need(body.end !== 'score' || goodNumber(body.limit, 1, BIGGEST), `Pick an end score from 1 to ${BIGGEST}.`);
  need(body.end !== 'rounds' || goodNumber(body.rounds, 1, 99), 'Pick 1 to 99 rounds.');
}
const ending = (body, was) => ({ end: body.end, limit: goodNumber(body.limit, 1, BIGGEST) ? body.limit : was.limit, rounds: goodNumber(body.rounds, 1, 99) ? body.rounds : was.rounds });
function goodScore(room, n) {
  need(goodNumber(n, -BIGGEST, BIGGEST), 'Type the points first.');
  need(!room.opts.hand || n >= 0, "What's left in your hand can't be below zero.");
}

const actions = {
  setup(room, me, body) {
    hostOnly(room, me);
    need(Object.hasOwn(GAMES, body.game), 'Pick a game first.');
    checkEnding(body);
    if (room.phase === 'lobby') { room.opts = cleanRules({ ...body, ...ending(body, GAMES[body.game]) }); return; }
    // Once a game is going, only when it ends can change.
    need(room.phase !== 'over', 'This game is over.');
    room.opts = cleanRules({ ...room.opts, ...ending(body, room.opts), reset: room.opts.reset });
    if (room.rounds.length) recount(room);
    if (room.phase === 'between') settle(room);
  },
  start(room, me) {
    hostOnly(room, me);
    need(room.phase === 'lobby', 'The game has already started.');
    need(room.opts, 'Pick a game first.');
    need(room.players.length >= LEAST, 'You need at least two players.');
    room.phase = 'play';
  },
  score(room, me, body) {
    const p = actingFor(room, me, body.id);
    need(room.phase === 'play', "This round can't be changed now.");
    need(inRound(room).includes(p), "You're in from the next round.");
    need(!room.pending[p.id], 'That was already sent. Undo it to change it.');
    const out = hasCloser(room.opts) && body.out === true, n = out && room.opts.hand ? 0 : body.n, other = closerOf(room.pending);
    goodScore(room, n);
    need(!out || !other, `${room.players.find(x => x.id === other)?.name} already said that. Only one person can.`);
    room.pending[p.id] = { n, out };
    if (out) room.nobody = false;
    finishRound(room);
  },
  // When everyone's points are in but nobody said they ended the round.
  closer(room, me, body) {
    need(room.phase === 'play' && everyoneSent(room) && hasCloser(room.opts), 'Wait for everyone first.');
    if (body.id) { need(room.pending[body.id], 'Pick who ended the round.'); need(!room.opts.hand || room.pending[body.id].n === 0, 'They still had cards left. Have them tap Undo.'); room.pending[body.id].out = true; }
    else { need(!room.opts.hand, 'Pick who went out.'); room.nobody = true; }
    finishRound(room);
  },
  next(room) { need(room.phase === 'between', 'The next round has already started.'); room.phase = 'play'; },
  end(room, me) {
    hostOnly(room, me);
    need(room.rounds.length && ['play', 'between'].includes(room.phase), 'Finish a round first.');
    need(!Object.keys(room.pending).length, 'Finish this round first, or undo the scores.');
    room.stopped = true; settle(room);
  },
  undo(room, me, body) {
    const p = room.phase === 'over' ? me : actingFor(room, me, body.id);
    need(canUndo(room, p), Object.keys(room.pending).length ? 'Someone has already sent a score for the next round.' : 'There is nothing to undo.');
    if (room.stopped) { room.stopped = false; settle(room); return; }   // ending early is undone first
    if (!room.pending[p.id]) {
      const last = room.rounds.pop(), here = room.players.map(x => x.id);
      room.pending = Object.fromEntries(Object.entries(last.entries).filter(([id]) => here.includes(id)));
      room.phase = 'play';
    }
    delete room.pending[p.id]; room.nobody = false;
  },
  // Correct a score, or who ended the round, in any finished round.
  fix(room, me, body) {
    const r = room.rounds[body.round];
    need(r, "That round isn't on the sheet.");
    if ('closer' in body) {
      hostOnly(room, me); need(hasCloser(room.opts) && (body.closer ? r.entries[body.closer] : !room.opts.hand), 'Pick who ended the round.');
      for (const id in r.entries) r.entries[id].out = id === body.closer;
      if (room.opts.hand) r.entries[body.closer].n = 0;
    } else {
      if (body.id !== me.id) hostOnly(room, me);
      need(r.entries[body.id], "They weren't in that round."); goodScore(room, body.n);
      need(!room.opts.hand || !r.entries[body.id].out || body.n === 0, 'They went out, so they had nothing left.');
      r.entries[body.id].n = body.n;
    }
    recount(room);
    if (room.phase !== 'play') settle(room);
  },
  add(room, me, body) { hostOnly(room, me); join(room, body.name, true); },
  move(room, me, body) {
    hostOnly(room, me);
    const from = room.players.findIndex(p => p.id === body.id), to = from + (body.up ? -1 : 1);
    need(from >= 0 && to >= 0 && to < room.players.length, "They can't move any further.");
    [room.players[from], room.players[to]] = [room.players[to], room.players[from]];
  },
  remove(room, me, body) {
    hostOnly(room, me);
    need(body.id !== me.id && room.players.some(p => p.id === body.id), "You can't remove that player.");
    room.players = room.players.filter(p => p.id !== body.id);
    delete room.pending[body.id];
    if (room.players.length > 1) finishRound(room);
  },
  again(room, me) {
    hostOnly(room, me);
    need(room.phase === 'over', 'The game is still going.');
    for (const p of room.players) Object.assign(p, { from: 0, start: 0 });
    Object.assign(room, { gameId: newId(), phase: 'lobby', rounds: [], pending: {}, stopped: false, nobody: false });
  },
};
function act(room, me, name, body) {
  need(Object.hasOwn(actions, name), 'Unknown action.');
  actions[name](room, me, body || {});
}

function view(room, me) {
  const o = room.opts, now = inRound(room), lobby = room.phase === 'lobby', over = room.phase === 'over', top = lobby ? [] : leaders(room), last = room.rounds.at(-1);
  const scores = room.players.map(p => scoreOf(room, p)), turn = room.rounds.length + (room.phase === 'play' || lobby ? 1 : 0);
  return {
    gameId: room.gameId, code: room.code, phase: room.phase, opts: o, me: me.id, host: room.host, round: turn, progress: `round ${turn}`, title: o?.name || '', low: !!o?.low,
    canUndo: canUndo(room, me), canEnd: room.rounds.length > 0 && !over && !Object.keys(room.pending).length, tied: room.phase !== 'over' && !lobby && reachedEnd(room) && top.length > 1,
    askCloser: room.phase === 'play' && !!o && hasCloser(o) && everyoneSent(room), rounds: room.rounds,
    players: room.players.map((p, i) => ({
      id: p.id, name: p.name, online: p.online, noPhone: !!p.noPhone, playing: now.includes(p), entry: room.pending[p.id] || null, canUndo: canUndo(room, p), start: p.start, score: scores[i],
      gain: last?.points[p.id] ?? null, note: last?.notes[p.id] || '', place: 1 + scores.filter(n => o?.low ? n < scores[i] : n > scores[i]).length, won: over && top.includes(p.id), lead: room.rounds.length > 0 && top.includes(p.id),
    })),
  };
}

return { create, join, act, view, usual, hasCloser, GAMES, GameError };
})();
