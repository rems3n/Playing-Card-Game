// Auction 45s to 120. This simulator operates exclusively on hypothetical deals.
// The game engine remains the authority for the active game and all legal actions.
import { nets, models, actions } from "./weights.js";
type Play = { i: number; c: number };
export interface Position {
  i: number;
  n: number;
  m: number;
  active: number[];
  hand: number[];
  dead: number[];
  owner: number;
  bid: number;
  bids: (number | null)[];
  dealer: number;
  scores: number[];
  t: number;
  min: number;
  points: number[];
  high: number;
  highSeat: number;
  trick: Play[];
  history: Play[];
  winning: number;
  top: number;
  phase: string;
}
type Simulation = Omit<Position, "dead"> & {
  dead: number[][];
  h: number[][];
  turn: number;
  delta: number[];
  winner: number;
};
type Child = { c: number; n: number; sum: number; prior: number };
type Tree = Map<string, { visits: number; children: Child[] }>;
type Random = () => number;
// Card numbers are suit * 13 + rank - 2. Clubs, diamonds, hearts, spades.
const seq = (n: number) => Array.from({ length: n }, (_, i) => i),
  deck = seq(52),
  suits = seq(4);
const suit = (c: number) => Math.floor(c / 13),
  rank = (c: number) => (c % 13) + 2,
  card = (s: number, r: number) => s * 13 + r - 2;
const rng = (s: number) => () => {
  s |= 0;
  s = (s + 0x6d2b79f5) | 0;
  let a = Math.imul(s ^ (s >>> 15), 1 | s);
  a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a;
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
};
function shuffle(d: number[], r: Random) {
  for (let i = d.length - 1; i > 0; i--) {
    let j = Math.floor(r() * (i + 1)),
      a = d[i];
    d[i] = d[j];
    d[j] = a;
  }
  return d;
}
const eff = suits.map((t) => deck.map((c) => (c === 38 ? t : suit(c))));
export const pow = suits.map((t) =>
  deck.map((c) => {
    const r = rank(c),
      s = suit(c),
      black = s === 0 || s === 3;
    if (eff[t][c] === t)
      return r === 5
        ? 35
        : r === 11
          ? 34
          : c === 38
            ? 33
            : r === 14
              ? 32
              : r === 13
                ? 31
                : r === 12
                  ? 30
                  : 18 + (black ? 12 - r : r);
    return r === 13
      ? 16
      : r === 12
        ? 15
        : r === 11
          ? 14
          : r === 14
            ? black
              ? 13
              : 1
            : black
              ? 12 - r
              : r;
  }),
);
export const tr = (c: number, t: number) => eff[t][c] === t;
export function beats(c: number, b: number, t: number) {
  return (eff[t][c] === t || eff[t][c] === eff[t][b]) && pow[t][c] > pow[t][b];
}
function legal(h: number[], t: number, led: number | undefined) {
  if (led == null || h.length === 1) return h;
  const e = eff[t],
    p = pow[t],
    l = e[led];
  if (l === t) {
    if (h.some((c) => e[c] === t && (p[c] < 33 || p[c] <= p[led])))
      return h.filter((c) => e[c] === t);
  } else if (h.some((c) => e[c] === l))
    return h.filter((c) => e[c] === l || e[c] === t);
  return h;
}
const next = (g: Simulation, i: number) =>
  g.active.find((x) => x > i) ?? g.active[0];
function put(g: Simulation, c: number) {
  const i = g.turn,
    h = g.h[i],
    t = g.t;
  h.splice(h.indexOf(c), 1);
  if (!g.trick.length || beats(c, g.top, t)) {
    g.top = c;
    g.winning = i;
  }
  if (tr(c, t) && (g.high < 0 || pow[t][c] > pow[t][g.high])) {
    g.high = c;
    g.highSeat = i;
  }
  const a = { i, c };
  g.history.push(a);
  g.trick.push(a);
  if (g.trick.length === g.active.length) {
    g.points[g.winning % g.m] += 5;
    g.trick = [];
    g.turn = g.winning;
    if (!h.length) score(g);
  } else g.turn = next(g, i);
}
function score(g: Simulation) {
  if (g.highSeat >= 0) g.points[g.highSeat % g.m] += 5;
  const x = g.owner % g.m;
  g.delta = g.points.slice();
  if (g.points[x] < g.bid) g.delta[x] = -g.bid;
  g.scores = g.scores.map((v, j) => v + g.delta[j]);
  const sides = g.active.filter((i) => i < g.m),
    mx = Math.max(...sides.map((i) => g.scores[i]));
  g.phase = "round";
  if (mx >= 120) {
    const tied =
      g.scores[x] >= 120 && g.delta[x] >= 0
        ? [x]
        : sides.filter((i) => g.scores[i] === mx);
    if (tied.length === 1) {
      g.winner = tied[0];
      g.phase = "over";
    }
  }
}
// Strict seat projection. No stock, deal seed, partner hand or opponents' discards.
function view(g: Simulation, i = g.turn): Position {
  return {
    i,
    n: g.n,
    m: g.m,
    active: g.active,
    hand: g.h[i],
    dead: g.dead[i],
    owner: g.owner,
    bid: g.bid,
    bids: g.bids,
    dealer: g.dealer,
    scores: g.scores,
    t: g.t,
    min: g.min,
    points: g.points,
    high: g.high,
    highSeat: g.highSeat,
    trick: g.trick,
    history: g.history,
    winning: g.winning,
    top: g.top,
    phase: g.phase,
  };
}
function keep(v: Position, l: number) {
  const { hand: h, t, min } = v,
    p = pow[t],
    a = h.slice().sort((a, b) => p[b] - p[a]);
  let count = a.filter(
    (c) =>
      tr(c, t) ||
      rank(c) === 13 ||
      (l === 0 && rank(c) >= 11) ||
      (l === 1 && rank(c) === 12),
  ).length;
  if (l >= 3) count = a.filter((c) => tr(c, t)).length;
  if (l === 2 && count >= 3 && a.filter((c) => tr(c, t)).length >= 2)
    count = a.filter((c) => tr(c, t)).length;
  return a.slice(0, Math.min(5, Math.max(min, count)));
}
function chooseSimple(v: Position, l: number, a: number[]) {
  const { i, t, hand: h, trick, history, top, winning, m } = v,
    p = pow[t];
  if (a.length === 1) return a[0];
  let low = a[0],
    hi = low,
    plain = -1,
    weak = -1,
    win = -1;
  for (const c of a) {
    if (p[c] < p[low]) low = c;
    if (p[c] > p[hi]) hi = c;
    if (!tr(c, t) && (plain < 0 || p[c] > p[plain])) plain = c;
    if (tr(c, t) && (weak < 0 || p[c] < p[weak])) weak = c;
    if (trick.length && beats(c, top, t) && (win < 0 || p[c] < p[win])) win = c;
  }
  if (!trick.length) {
    if (weak < 0 || p[hi] === 35) return hi;
    if (l === 0) return hi;
    const boss =
      l >= 2 &&
      deck.every(
        (c) =>
          p[c] <= p[hi] || history.some((x) => x.c === c) || v.dead.includes(c),
      );
    if (boss) return hi;
    if (l === 1) return plain >= 0 && p[plain] >= 15 ? plain : hi;
    if (l >= 3 && weak !== hi && p[weak] < 33 && p[hi] >= 32) return weak;
    return plain >= 0 ? plain : weak;
  }
  if (winning % m === i % m || win < 0) return low;
  if (trick.length === v.active.length - 1) return win;
  if (l === 0) return hi;
  if (
    l >= 3 &&
    tr(win, t) &&
    !tr(top, t) &&
    p[win] >= 33 &&
    plain >= 0 &&
    trick.length === 1 &&
    v.points[i % m] + 5 < v.bid &&
    h.length >= 4 &&
    weak === hi
  )
    return low;
  return win;
}
function features(h: number[], t: number, l: number) {
  let nt = 0,
    top = 0,
    five = 0,
    jack = 0,
    ace = 0,
    k = 0,
    q = 0,
    mid = 0,
    num = 0,
    high = 0;
  for (const c of h) {
    const w = pow[t][c];
    if (tr(c, t)) {
      nt++;
      if (w >= 33) top++;
      if (w === 35) five++;
      else if (w === 34) jack++;
      else if (w === 33) ace++;
      else if (w >= 30) mid++;
      else num += (w - 20) / 8;
      if (w === 32) high++;
    } else if (rank(c) === 13) k++;
    else if (rank(c) === 12) q++;
  }
  if (l === 0) return [1, nt, k + q];
  if (l === 1) return [1, nt, top, k];
  if (l === 2) return [1, nt, five, jack, ace, k, mid];
  const a = [
    1,
    nt,
    five,
    jack,
    ace,
    k,
    mid,
    num,
    high,
    +(t === 2),
    nt * nt,
    top * nt,
  ];
  if (l === 4)
    a.push(
      five * jack,
      five * ace,
      ace * jack,
      k * nt,
      +(nt === 0),
      q,
      +(nt >= 4),
    );
  return a;
}
// Estimate raw points and probability of making each contract.
function prediction(v: Position, t: number, l: number) {
  const n = v.active.length;
  const model = models[l][n],
    x = features(v.hand, t, l),
    y = [0, 0, 0, 0, 0];
  for (let j = 0; j < x.length; j++)
    for (let k = 0; k < 5; k++) y[k] += model.weights[j][k] * x[j];
  for (let k = 1; k < 5; k++)
    y[k] = Math.max(0, Math.min(k === 1 ? 1 : y[k - 1], y[k]));
  return y;
}
function call(v: Position, l: number) {
  let best = -1,
    bestScore = -1e3,
    y: number[] = [];
  for (let t = 0; t < 4; t++) {
    let p = prediction(v, t, l),
      sc =
        p[0] +
        (l === 0 && v.hand.includes(card(t, 5)) ? 2.4 : 0) +
        (v.phase === "trump" && l >= 2 ? p[v.bid / 5 - 2] * 6 : 0);
    if (sc > bestScore) {
      best = t;
      bestScore = sc;
      y = p;
    }
  }
  return { t: best, y };
}
const thresholds = [0.74, 0.82, 0.79, 0.75, 0.7];
function auction(v: Position, l: number) {
  if (v.bid === 0 && v.dealer === v.i) return 15;
  if (v.bid === 30) return -1;
  let { y, t } = call(v, l),
    us = v.i % v.m,
    partner = v.owner >= 0 && v.owner % v.m === us;
  let base = thresholds[l];
  const opposition = Math.max(
    ...v.active.filter((i) => i % v.m !== us).map((i) => v.scores[i % v.m]),
  );
  if (l >= 3) {
    if (opposition >= 105) base -= 0.07;
    if (v.scores[us] >= 105) base -= 0.04;
    if (v.active.length > 4 || v.n === 3) base -= 0.08;
  }
  if (l >= 2 && partner) return -1;
  for (let b = 30; b > v.bid && b >= 15; b -= 5) {
    if (b === 30 && y[4] < 0.97) continue;
    let need =
      base + (b > 15 ? (l >= 2 ? 0.055 : 0) : 0) + (b > 20 ? 0.035 : 0);
    if (l >= 3 && v.bid < 15 && b > 15 && v.scores[us] >= 100) continue;
    if (y[b / 5 - 2] >= Math.min(0.985, need)) return b;
  }
  return -1;
}
function actionX(v: Position, c: number, l: number) {
  const { t, i, m, hand: h, top, winning, trick, history } = v,
    w = pow[t][c],
    lead = !trick.length,
    at = +tr(c, t),
    wins = +(!lead && beats(c, top, t)),
    boss = +(w === 35),
    king = +(w === 16),
    val = at ? (w - 20) / 15 : w / 16;
  const x = [at, val, boss, wins];
  if (l === 0) return x;
  x.push(king, +(w >= 33), wins * at, at * val);
  return x;
}
// Use a conservative safety layer even for the easiest bot.
function candidates(v: Position, all: number[]) {
  if (all.length <= 1 || !v.trick.length) return all;
  let a = all.filter((c) => beats(c, v.top, v.t)),
    losers = all.filter((c) => !beats(c, v.top, v.t));
  const last = v.trick.length === v.active.length - 1,
    p = pow[v.t],
    friend = v.i % v.m === v.winning % v.m;
  const cheapest = (h: number[]) => h.reduce((x, y) => (p[x] <= p[y] ? x : y));
  if (friend && (last || p[v.top] === 35))
    return [cheapest(losers.length ? losers : all)];
  if (!a.length) return [cheapest(all)];
  if (!friend && last) return [cheapest(a)];
  if (friend && p[v.top] >= 33) return [cheapest(all)];
  if (friend)
    return [...new Set([cheapest(all), ...a.filter((c) => p[c] >= 33)])];
  return [...a, ...(losers.length ? [cheapest(losers)] : [])];
}
function copyHand(v: Position, h: number[][]): Simulation {
  return {
    ...v,
    h,
    turn: v.i,
    delta: [],
    winner: -1,
    trick: v.trick.slice(),
    history: v.history.slice(),
    points: v.points.slice(),
    dead: seq(v.n).map((): number[] => []),
  };
}
// Beginner and Novice use the two frozen linear card policies.
function decision(v: Position, l: number) {
  const a = legal(v.hand, v.t, v.trick[0]?.c),
    b = candidates(v, a);
  if (b.length === 1) return b[0];
  const w = actions[l][+!!v.trick.length],
    base = chooseSimple(v, l, a);
  const ratings = b.map((c) =>
    actionX(v, c, l).reduce((s, x, j) => s + x * w[j], c === base ? 0.32 : 0),
  );
  return b[ratings.indexOf(Math.max(...ratings))];
}
// Encodings are seat views only. No stock, random generator, or undealt hand.
const cap = (x: number, a = 0, b = 1) => Math.max(a, Math.min(x, b)),
  mate = (v: Position, j: number) => j >= 0 && j % v.m === v.i % v.m;
function typeX(v: Position) {
  const n = v.active.length,
    team = v.active.some((j) => v.i !== j && mate(v, j));
  return [+(n === 4 && team), +team, (n - 4) / 3];
}
function holding(h: number[], t: number) {
  const p = pow[t];
  let a = 0,
    b = 0,
    d = 0,
    e = 0,
    f = 0,
    k = 0,
    m = 0,
    u = 0,
    w = 0;
  for (const c of h) {
    if (tr(c, t)) {
      a++;
      if (p[c] === 35) b = 1;
      else if (p[c] === 34) d = 1;
      else if (p[c] === 33) e = 1;
      else if (p[c] === 32) f = 1;
      else if (p[c] >= 30) m++;
      else u += (p[c] - 20) / 8;
    } else if (p[c] === 16) k++;
    else if (rank(c) === 5 || rank(c) === 11) w++;
  }
  return [a / 3, b, d, e, f, m / 2, u / 2, k / 2, +(t === 2), w / 2];
}
function scoreX(v: Position) {
  const ours = v.scores[v.i % v.m],
    theirs = Math.max(
      ...v.active.filter((i) => !mate(v, i)).map((i) => v.scores[i % v.m]),
    );
  return [
    cap((ours - 85) / 30),
    cap((theirs - 85) / 30),
    cap((ours - theirs) / 60, -1, 1),
    +(ours >= 105),
    +(theirs >= 105),
  ];
}
function bidX(v: Position, t: number, b: number) {
  const left = v.active.filter((j) => v.bids[j] === null && j !== v.i);
  const rel = v.active.indexOf(v.i),
    n = v.active.length;
  return [
    ...typeX(v),
    ...holding(v.hand, t),
    ...scoreX(v),
    (b - 15) / 10,
    +(v.bid > 0),
    +(v.bid >= 20),
    +mate(v, v.owner),
    +(left.length === 0),
    left.length / 4,
    +left.some((j) => mate(v, j)),
    +(v.bid > 0 && v.active[(rel + n - 1) % n] === v.owner),
    +v.bids.some((a, i) => (a ?? 0) > 0 && mate(v, i)),
  ];
}
function trumpX(v: Position, t: number) {
  return [
    ...typeX(v),
    ...holding(v.hand, t),
    v.bid / 30,
    +v.bids.some((b, i) => (b ?? 0) > 0 && i !== v.i && !mate(v, i)),
  ];
}
function sortKeep(v: Position) {
  return v.hand.slice().sort((x, y) => pow[v.t][y] - pow[v.t][x]);
}
function keepChoices(v: Position) {
  const h = sortKeep(v),
    t = v.t,
    k = Math.max(v.min, Math.min(5, h.filter((c) => tr(c, t)).length));
  const a = [h.slice(0, k)];
  if (k < 5 && pow[t][h[k]] >= 14) a.push(h.slice(0, k + 1));
  if (k > v.min && pow[t][h[k - 1]] <= 26) a.push(h.slice(0, k - 1));
  return a;
}
function keepX(v: Position, h: number[], a: number[]) {
  const t = v.t,
    p = pow[t],
    x = h.length > a.length ? h[h.length - 1] : a[a.length - 1];
  return [
    ...typeX(v),
    ...holding(v.hand, t),
    +mate(v, v.owner),
    +(v.i === v.owner),
    v.bid / 30,
    h.length - a.length,
    a.length / 5,
    p[x] / 35,
    +(p[x] === 16),
    +(p[x] === 15),
    +tr(x, t),
  ];
}
function moveX(v: Position, c: number) {
  let {
      hand: h,
      i,
      m,
      t,
      active,
      points,
      trick,
      history,
      top,
      owner,
      bid,
      winning,
    } = v,
    p = pow[t],
    lead = !trick.length,
    price = p[c],
    isT = tr(c, t),
    us = i % m;
  const won = !lead && beats(c, top, t),
    ally = !lead && mate(v, winning);
  let n = 0,
    higher = 0,
    used = 0,
    thrown = 0,
    other = 0,
    same = 0;
  for (let x of h) {
    if (tr(x, t)) {
      n++;
      if (p[x] > price) higher++;
    }
    if (suit(x) === suit(c)) same++;
  }
  for (let a of history)
    if (tr(a.c, t)) {
      thrown++;
      if (p[a.c] > price) used++;
      if (!mate(v, a.i)) other++;
    }
  const missing = isT ? 35 - price - higher - used : 0;
  return [
    ...typeX(v),
    h.length / 5,
    n / 4,
    +lead,
    +(trick.length === 1),
    (active.length - trick.length - 1) / 5,
    +ally,
    +won,
    +isT,
    price / 35,
    +(price === 35),
    +(price === 34),
    +(price === 33),
    +(price === 16),
    +(price === 15),
    +(!lead && tr(top, t)),
    lead ? 0 : p[top] / 35,
    higher / 3,
    +!!(isT && missing <= 0),
    +(isT && missing === 1),
    thrown / 8,
    other / 5,
    +mate(v, owner),
    +(owner === i),
    bid / 30,
    points[us] / 25,
    +(n === h.length),
    +(same === 1),
    +(n === 1),
    +(!lead && tr(trick[0].c, t)),
    +(isT && price >= 33),
    +(won && isT),
    +(won && ally),
    +(h.length === 2),
    +(!lead && trick.length === active.length - 2),
  ];
}
function net(name: "bid" | "move" | "draw" | "suit", x: number[]) {
  const { a, b, c, d } = nets[name];
  let y = d;
  for (let i = 0; i < b.length; i++) {
    let v = b[i],
      w = a[i];
    for (let j = 0; j < x.length; j++) v += w[j] * x[j];
    y += Math.max(0, v) * c[i];
  }
  return y;
}
function betterSuit(v: Position) {
  let order = suits
    .map((t) => [t, net("suit", trumpX(v, t))])
    .sort((a, b) => b[1] - a[1]);
  return order[0][0];
}
function drawBrain(v: Position) {
  const a = keepChoices(v);
  let best = 0,
    b = 0;
  for (let j = 1; j < a.length; j++) {
    const y = net("draw", keepX(v, a[j], a[0]));
    if (y > best + 0.025) {
      b = j;
      best = y;
    }
  }
  return a[b];
}
function estimateBid(v: Position, t: number) {
  let a = [[-1, 0]];
  for (let b of [15, 20, 25, 30])
    if (b > v.bid) a.push([b, net("bid", bidX(v, t, b))]);
  return a;
}
function category(c: number, t: number) {
  return tr(c, t) ? Math.min(4, 35 - pow[t][c]) : pow[t][c] >= 15 ? 5 : 6;
}
function roleKey(v: Position, j: number) {
  const count = v.history.filter((a) => a.i === j && tr(a.c, v.t)).length;
  const pos = v.history.filter((a) => a.i === j).length;
  return [
    v.n === 4 ? 4 : v.n >= 5 ? 6 : 2,
    v.owner === j ? (v.bid >= 20 ? 3 : 2) : (v.bids[j] ?? 0) > 0 ? 1 : 0,
    pos,
    Math.min(2, count),
  ].join("/");
}
// Conditional deal sampler. The only hard exclusions come from my own cards
// and the legal implications of public history. Bids and draw patterns are soft evidence.
function learnedSampler(v: Position, random: Random) {
  const { active, t, history, i, hand, dead, n } = v,
    e = eff[t],
    p = pow[t],
    seen = new Set([...hand, ...dead]),
    counts = seq(n).fill(5);
  const allow = seq(n).map(() => new Uint8Array(52).fill(1));
  for (let k = 0; k < history.length; k++) {
    let { i: j, c } = history[k],
      led = history[k - (k % active.length)].c;
    seen.add(c);
    counts[j]--;
    if (e[c] === e[led] || e[c] === t) continue;
    for (let x of deck)
      if (e[x] === e[led] && (e[led] !== t || p[x] < 33 || p[x] <= p[led]))
        allow[j][x] = 0;
  }
  const seats = active.filter((j) => j !== i),
    pool = deck.filter((x) => !seen.has(x)),
    weights: number[][] = [];
  const room: number[] = [];
  for (const j of seats) {
    const a = nets.prior[roleKey(v, j)] || [1, 1, 1, 1, 1, 1, 1];
    weights[j] = deck.map((c) => (allow[j][c] ? a[category(c, t)] : 0));
    room[j] = pool.reduce((x, c) => x + allow[j][c], 0);
  }
  return () => {
    for (let trial = 0; trial < 8; trial++) {
      let a = pool.slice(),
        h = seq(n).map((): number[] => []);
      h[i] = hand;
      shuffle(seats, random).sort((j, k) => room[j] - room[k]);
      let ok = true;
      for (const j of seats) {
        let w = weights[j],
          total = 0;
        for (let c of a) total += w[c];
        for (let k = 0; k < counts[j]; k++) {
          if (total < 1e-7) {
            ok = false;
            break;
          }
          let r = random() * total,
            z = 0;
          while (z < a.length && (r -= w[a[z]]) >= 0) z++;
          if (z >= a.length) {
            ok = false;
            break;
          }
          let c = a[z];
          total -= w[c];
          h[j].push(c);
          a[z] = a[a.length - 1];
          a.pop();
        }
        if (!ok) break;
      }
      if (ok) return h;
    }
    return null;
  };
}
function utility(g: Simulation, us: number) {
  const delta =
    g.delta[us] -
    Math.max(
      ...g.active.filter((i) => i % g.m !== us).map((i) => g.delta[i % g.m]),
    );
  if (g.phase === "over") return (g.winner === us ? 75 : -75) + delta * 0.03;
  let diff =
    g.scores[us] -
    Math.max(
      ...g.active.filter((i) => i % g.m !== us).map((i) => g.scores[i % g.m]),
    );
  return 45 * Math.tanh(diff / 48) + 0.14 * delta;
}
// Minimax on each hypothesized two-team ending. Never feed the true deal to this solver.
function solveTail(
  g: Simulation,
  us: number,
  alpha: number,
  beta: number,
): number {
  while (g.phase === "play") {
    const i = g.turn,
      h = g.h[i],
      a = legal(h, g.t, g.trick[0]?.c);
    if (a.length === 1) {
      put(g, a[0]);
      continue;
    }
    const max = i % g.m === us;
    let best = max ? -Infinity : Infinity;
    for (const c of a) {
      let s = {
        ...g,
        h: g.h.map((x) => x.slice()),
        points: g.points.slice(),
        trick: g.trick.slice(),
        history: [],
      };
      put(s, c);
      const score = solveTail(s, us, alpha, beta);
      if (max) {
        best = Math.max(best, score);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, score);
        beta = Math.min(beta, best);
      }
      if (beta <= alpha) break;
    }
    return best;
  }
  return utility(g, us);
}
// Single-observer tree. Each shared child is keyed by public plays since
// the root. Different private opponent cards cannot become part of a node key.
function branchValue(
  v: Position,
  h: number[][],
  c: number,
  tree: Tree,
  style: number,
  exact: boolean,
) {
  const s = copyHand(
      v,
      h.map((a) => a.slice()),
    ),
    path = [],
    us = v.i % v.m;
  s.dead[v.i] = v.dead;
  let key = String(c),
    val;
  put(s, c);
  while (s.phase === "play") {
    let w = view(s),
      a = legal(w.hand, s.t, w.trick[0]?.c);
    if (
      exact &&
      s.m === 2 &&
      s.n <= 4 &&
      s.history.length >= 3 * s.active.length
    ) {
      val = solveTail(s, us, -Infinity, Infinity);
      break;
    }
    let x;
    if (a.length === 1) x = a[0];
    else if (w.i === v.i) {
      let node = tree.get(key);
      if (!node) {
        let base = chooseSimple(w, 3, a);
        node = {
          visits: 0,
          children: candidates(w, a).map((u) => ({
            c: u,
            n: 0,
            sum: 0,
            prior: +(u === base),
          })),
        };
        tree.set(key, node);
      }
      let pick = node.children[0],
        score = -Infinity;
      for (const child of node.children) {
        let b = child.n
          ? child.sum / child.n +
            14 * Math.sqrt(Math.log(1 + node.visits) / child.n)
          : 1000 + child.prior;
        if (b > score) {
          pick = child;
          score = b;
        }
      }
      node.visits++;
      path.push(pick);
      x = pick.c;
    } else x = chooseSimple(w, style, a);
    key += "," + x;
    put(s, x);
  }
  if (val === undefined) val = utility(s, us);
  for (let child of path) {
    child.n++;
    child.sum += val;
  }
  return val;
}
function treeCard(v: Position, l: number) {
  const a = legal(v.hand, v.t, v.trick[0]?.c),
    choices = candidates(v, a);
  if (choices.length === 1) {
    return choices[0];
  }
  const master = l === 9,
    early = v.hand.length >= 4;
  const limit = master ? (early ? 24 : 40) : l === 8 ? (early ? 4 : 10) : 0;
  const r = rng(
    [...v.hand]
      .sort((a, b) => a - b)
      .concat(v.history.map((x) => x.c))
      .reduce((a, b) => (Math.imul(a, 59) + b) | 0, 199 + v.i),
  );
  const prior = choices.map((c) => net("move", moveX(v, c))),
    sums = choices.map(() => 0),
    tree: Tree = new Map();
  const sample = limit ? learnedSampler(v, r) : null;
  let count = 0;
  for (let step = 0; step < limit; step++) {
    let h = sample!();
    if (!h) continue;
    for (let j = 0; j < choices.length; j++)
      sums[j] += branchValue(
        v,
        h,
        choices[j],
        tree,
        step % 4 === 0 ? 1 : step % 4 === 1 ? 2 : 3,
        master && v.hand.length <= 2,
      );
    count++;
  }
  let ratings = prior.map((p, k) =>
    count ? sums[k] / count + (master ? 6 : 17) * p : 40 * p,
  );
  return choices[ratings.indexOf(Math.max(...ratings))];
}
function v2bid(v: Position) {
  if (v.bid === 30) return -1;
  if (!v.bid && v.i === v.dealer) return 15;
  const t = betterSuit(v),
    a = estimateBid(v, t),
    same = mate(v, v.owner),
    y = prediction(v, t, 4);
  let best = 0,
    b = -1;
  for (let [k, x] of a) {
    if (k < 0) continue;
    {
      if (same && y[k / 5 - 2] < 0.9) continue;
      if (k === 30 && y[4] < 0.78) continue;
      if (k === 25 && y[3] < 0.53) continue;
      if (k === 20 && y[2] < 0.42) continue;
      if (v.bid === 0 && k >= 20 && v.scores[v.i % v.m] >= 105) continue;
    }
    if (x > best) {
      best = x;
      b = k;
    }
  }
  return b;
}
// V2 level indices run from 5 (Beginner) to 9 (Master).
export function bidAI(v: Position, l: number) {
  if (l <= 6) {
    if (mate(v, v.owner)) return -1;
    if (l === 6 && !v.bid && call(v, 1).y[1] >= 0.79 && auction(v, 1) === -1)
      return 15;
    return auction(v, l - 5);
  }
  if (l === 7) {
    let b = auction(v, 2);
    if (!v.bid && v.i !== v.dealer && b === 15 && call(v, 2).y[1] < 0.835)
      return -1;
    return b;
  }
  if (l === 8) return auction(v, 4);
  return v2bid(v);
}
export function trumpAI(v: Position, l: number) {
  if (l === 5) return call(v, 0).t;
  if (l === 6) {
    let a = call(v, 1).t,
      t = betterSuit(v);
    return v.hand.includes(card(t, 5)) ? t : a;
  }
  return betterSuit(v);
}
export function keepAI(v: Position, l: number) {
  if (!v.hand.length) return [];
  return l <= 7 ? keep(v, l - 5) : drawBrain(v);
}
export function playAI(v: Position, l: number) {
  if (l < 7) return decision(v, l - 5);
  return treeCard(v, l);
}
