// クリスマス限定「鹿ソリ 大滑走」(設計書 43章)の、走りのルールとコース作り。描画なし(テストからも使う)。
// 3つのレーン(左・中・右)を まっすぐ走る。速さは走った距離で上がりつづけ、障害物をよけて、家へプレゼントを投げ入れる。

/** レーンの間隔(m)。レーン番号は 0=左・1=まん中・2=右 */
export const LANE_W = 2.6;
/** 家の、道のまん中からの距離(m) */
export const HOUSE_X = 7.6;

export type ObstacleKind = 'snowman' | 'pile' | 'log' | 'crack';
/** 障害物の1列。lanes = ふさいでいるレーン(丸太・氷の割れ目は 3レーン全部 = ジャンプでこえる) */
export type Row = { id: number; s: number; kind: ObstacleKind; lanes: number[] };
export type House = { id: number; s: number; side: -1 | 1 };
export type CoinKind = 'silver' | 'gold' | 'premium';
export type Coin = { id: number; s: number; lane: number; kind: CoinKind };

/** 面の設定 */
export type SledLevel = {
  id: string; title: string; summary: string; intro: string; goalName: string;
  /** ゴールまでの長さ(m)。ゴールの先へ行っても 続く面(X-3 の 6000m)も ゴールは ここ */
  length: number;
  /** はじめの速さと、上限の速さ(km/h)。上限に着くまでに走る距離(m) */
  kmh0: number; kmhMax: number; rampLen: number;
  /** はじめの 何m かは 1レーンだけ(まっすぐ) */
  narrow: number;
  /** 氷の区間(加速が強い)[from, to] */
  ice: [number, number][];
  /** 家の間隔(秒)の 最小と最大。両がわに 続けて並べる割合 */
  houseGap: [number, number]; twinRate: number;
  /** 障害物の列の間隔(秒): はじめの値 と 上限の速さのときの値 */
  rowGap: [number, number];
  seed: number;
  /** 終わり: 'goal' = ゴールに着いたらクリア / 'far' = ゴールは とても遠い(ハートが0で、そこまでの得点) */
  end: 'goal' | 'far';
  /** ★の条件。goal: 家に入れた割合(★2・★3) / far: 走った距離(★1・★2。★3 はゴール) */
  starAt: [number, number];
  /** プレミアムコインを置くか(X-1・X-2) */
  premium: boolean;
};

export const BAL = {
  accel: 5, iceAccel: 1.5, // 速さが目標に追いつく加速(m/s²)と、氷での倍率
  hitSlow: 0.7, hitSafe: 1.2, // ぶつかったときの速さの割合と、そのあとの無敵(秒)
  laneTime: 0.15, // 1レーン動くのにかかる秒
  jumpV: 8, airG: 16, // ジャンプ(ちょうど 1秒とぶ。いちばん高いところ 2m)
  clear: { snowman: 1.0, log: 0.6, crack: 0.6, pile: 99 } as Record<ObstacleKind, number>, // こえるのに要る高さ
  rowHalf: 1.0, // 障害物の奥行き(m)の半分
  hitX: 1.5, // 横がこれより近いと ぶつかる(m)
  coinX: 1.3, coinS: 1.3, // コインを取れる近さ
  throwFar: 26, // この距離より遠い家は 狙えない
  center: 13, // 投げる ちょうどよい距離(m)
  win: { wide: 7, base: 5, narrow: 3.5, perfect: 1.5 }, // 入る範囲の半分の幅(家と同じがわの端 / まん中 / 反対がわの端)と、ぴったりの幅
  giftPts: 100, perfectPts: 150, clearBonus: 500,
  jumpGapT: 1.2, rowMinT: 0.9, // 列と列の間の、最小の秒(ジャンプの列のあとは 長く)
} as const;

export const KMH = 3.6;

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** コース(面の設定から作る。同じ設定なら いつも同じ) */
export class Course {
  level: SledLevel;
  rows: Row[] = [];
  houses: House[] = [];
  coins: Coin[] = [];
  /** 全体の長さ(ゴールの先まで) */
  end: number;
  constructor(level: SledLevel) {
    this.level = level;
    this.end = level.length;
    const rnd = mulberry(level.seed);
    let id = 1;
    // ---- 障害物の列 ----
    // 通れる道が かならず 1つ あるように作る: 列の「あいているレーン」が、前の列の あいているレーンから 1つとなりまで
    let s = Math.max(120, level.narrow + 40), prevFree = new Set([1]), prevJump = false;
    const premiumAt = level.premium ? Math.round(level.length * 0.6) : -1;
    let premiumDone = false;
    while (s < this.end - 80) {
      const v = this.targetV(s);
      const k = Math.min(1, v / (level.kmhMax / KMH));
      const gapT = level.rowGap[0] + (level.rowGap[1] - level.rowGap[0]) * k;
      const free = this.pickRow(rnd, s, prevFree, prevJump);
      const jump = free.kind === 'log' || free.kind === 'crack';
      const lanes = jump ? [0, 1, 2] : [0, 1, 2].filter(l => !free.free.includes(l));
      if (lanes.length) this.rows.push({ id: id++, s: Math.round(s), kind: free.kind, lanes });
      // その列の手前に コイン(あいている道しるべ)
      const coinLane = jump ? 1 : free.free[Math.floor(rnd() * free.free.length)];
      const cs = Math.round(s) - 18;
      if (cs > level.narrow + 30) {
        const gold = this.rows.length % 4 === 0;
        for (let i = 0; i < (gold ? 3 : 4); i++) this.coins.push({ id: id++, s: cs + i * 2.6, lane: coinLane, kind: gold ? 'gold' : 'silver' });
      }
      // プレミアム: 6割のあたりで、列の すぐ手前の、とりにくい端のレーンに 1枚
      if (!premiumDone && premiumAt > 0 && s >= premiumAt) {
        premiumDone = true;
        const lane = free.free.includes(0) ? 2 : 0;
        // その列の あいている道から いちばん遠い端(つまり、ふさがれていることが多い)。取るには 道を かえる
        this.coins.push({ id: id++, s: Math.round(s) - 8, lane, kind: 'premium' });
      }
      prevFree = new Set(free.free); prevJump = jump;
      s += v * Math.max(gapT, jump ? BAL.jumpGapT : BAL.rowMinT) + 2 * BAL.rowHalf;
    }
    // ---- 家 ----
    // 家は はじめの まっすぐな道から(投げる練習)
    let hs = 80, last = -99;
    while (hs < this.end - 30) {
      const v = this.targetV(hs);
      const gapT = level.houseGap[0] + (level.houseGap[1] - level.houseGap[0]) * rnd();
      const sideA: -1 | 1 = rnd() < 0.5 ? -1 : 1;
      const at = Math.max(hs, last + 34);
      this.houses.push({ id: id++, s: Math.round(at), side: sideA });
      if (rnd() < level.twinRate) this.houses.push({ id: id++, s: Math.round(at), side: (-sideA) as -1 | 1 });
      last = at;
      hs = at + Math.max(34, v * gapT);
    }
    this.rows.sort((a, b) => a.s - b.s);
    this.houses.sort((a, b) => a.s - b.s || a.side - b.side);
    this.coins.sort((a, b) => a.s - b.s);
  }

  /** 距離 s のときの、目標の速さ(m/s)。距離にそって上がり、上限で頭打ち。氷の所は 少し高い */
  targetV(s: number): number {
    const l = this.level, v0 = l.kmh0 / KMH, v1 = l.kmhMax / KMH;
    const base = v0 + (v1 - v0) * Math.min(1, Math.max(0, s) / l.rampLen);
    return this.iceAt(s) ? Math.min(v1 * 1.05, base * 1.06) : base;
  }
  iceAt(s: number): boolean { return this.level.ice.some(([a, b]) => s >= a && s < b); }
  /** 道の幅(使えるレーン)。はじめの narrow m は まん中だけ → 広がる(40mかけて) */
  lanesAt(s: number): { lo: number; hi: number } {
    const n = this.level.narrow;
    return s < n ? { lo: 1, hi: 1 } : { lo: 0, hi: 2 };
  }

  /** 1つの列を決める。前の列のあいているレーンから 1つとなりまでで 抜けられるようにする */
  private pickRow(rnd: () => number, s: number, prevFree: Set<number>, prevJump: boolean): { kind: ObstacleKind; free: number[] } {
    const l = this.level, k = Math.min(1, this.targetV(s) / (l.kmhMax / KMH));
    const r = rnd();
    // 難しさ: はじめは 雪だるま。あとから 山・丸太・氷の割れ目・全面
    const jumpRate = 0.18 + 0.1 * k;
    if (r < jumpRate) return { kind: this.iceAt(s) && rnd() < 0.5 ? 'crack' : 'log', free: [0, 1, 2] };
    // 前の列の あいていた所から とどくレーン(となりまで。ジャンプの列のあとは どこでも)
    const reach = prevJump ? [0, 1, 2] : [0, 1, 2].filter(x => [...prevFree].some(p => Math.abs(p - x) <= 1));
    const heavy = rnd() < 0.35 + 0.3 * k;
    // あいているレーンの数: 1つ(いちばん むずかしい)か 2つ
    const nFree = rnd() < 0.3 + 0.4 * (1 - k) ? 2 : 1;
    const first = reach[Math.floor(rnd() * reach.length)];
    const free = [first];
    if (nFree === 2) {
      const others = [0, 1, 2].filter(x => x !== first && Math.abs(x - first) === 1);
      free.push(others[Math.floor(rnd() * others.length)]);
    }
    return { kind: heavy ? 'pile' : 'snowman', free: free.sort() };
  }
}

export type SledEventKind = 'jump' | 'land' | 'hit' | 'lane' | 'coin' | 'gold' | 'premium' | 'throw' | 'deliver' | 'perfect' | 'miss' | 'clear' | 'fail' | 'end';
export type SledEvent = { kind: SledEventKind; id?: number; value?: number };
export type Input = { left: boolean; right: boolean; jump: boolean; throw: boolean };
export type Phase = 'ready' | 'running' | 'cleared' | 'failed' | 'ended';

/** 走り。1回の遊び */
export class SledRun {
  course: Course;
  phase: Phase = 'ready';
  /** 走った距離(m)・速さ(m/s)・時間(秒) */
  s = 0; v: number; t = 0;
  /** レーン(0〜2)の目標と、横の位置(m。まん中が 0) */
  lane = 1; laneX = 0;
  /** ジャンプ: 高さと上向きの速さ */
  height = 0; vy = 0; air = false;
  lives = 3; safeT = 0;
  silver = 0; gold = 0; premium = false;
  collected = new Set<number>();
  hitIds = new Set<number>();
  /** 家: 投げた家(入った・外した) */
  thrown = new Map<number, 'ok' | 'perfect' | 'miss'>();
  gifts = 0; perfects = 0; combo = 0; bestCombo = 0;
  giftPts = 0;
  maxV = 0; hits = 0;
  private events: SledEvent[] = [];
  private held = { left: false, right: false, jump: false, throw: false };
  private nextRow = 0; private nextCoin = 0;
  private jumpBuf = 0;
  /** 投げられる家が、いま 入る範囲に あるか(画面の合図用)と、いま 狙える家の番号(なければ -1) */
  throwReady = false; aimId = -1;

  constructor(course: Course) {
    this.course = course;
    this.v = course.level.kmh0 / KMH;
  }
  start(): void { if (this.phase === 'ready') this.phase = 'running'; }
  drainEvents(): SledEvent[] { const e = this.events; this.events = []; return e; }
  get progress(): number { return Math.max(0, Math.min(1, this.s / this.course.level.length)); }
  /** 得点 = 走った距離 + 入れたプレゼント(続けて入れたボーナス込み) + ぶつからずにゴール */
  get score(): number {
    const clean = this.phase === 'cleared' && this.hits === 0 ? BAL.clearBonus : 0;
    return Math.floor(this.s) + this.giftPts + clean;
  }
  get housesPassed(): number { return this.course.houses.filter(h => h.s < this.s).length; }
  get totalHouses(): number { return this.course.houses.length; }
  /** ★(ゴール、または 終わったとき) */
  stars(): number {
    const l = this.course.level;
    if (l.end === 'goal') {
      if (this.phase !== 'cleared') return 0;
      const r = this.gifts / Math.max(1, this.totalHouses);
      return r >= l.starAt[1] ? 3 : r >= l.starAt[0] ? 2 : 1;
    }
    if (this.phase === 'cleared') return 3;
    return this.s >= l.starAt[1] ? 2 : this.s >= l.starAt[0] ? 1 : 0;
  }

  /** チェックポイントから続ける */
  restore(s: number, snap: { giftPts: number; gifts: number; perfects: number; silver: number; gold: number; premium: boolean; collected: Iterable<number>; thrown: Iterable<[number, 'ok' | 'perfect' | 'miss']> }): void {
    this.s = s; this.giftPts = snap.giftPts; this.gifts = snap.gifts; this.perfects = snap.perfects;
    this.silver = snap.silver; this.gold = snap.gold; this.premium = snap.premium;
    for (const id of snap.collected) this.collected.add(id);
    for (const [id, r] of snap.thrown) this.thrown.set(id, r);
    this.v = Math.max(this.v, this.course.targetV(s) * 0.85);
    this.nextRow = this.course.rows.findIndex(r => r.s > s - 4); if (this.nextRow < 0) this.nextRow = this.course.rows.length;
    this.nextCoin = this.course.coins.findIndex(c => c.s > s - 4); if (this.nextCoin < 0) this.nextCoin = this.course.coins.length;
    this.safeT = 1.5;
  }

  step(dt: number, input: Input): void {
    if (this.phase !== 'running') return;
    const c = this.course, l = c.level;
    this.t += dt;
    this.safeT = Math.max(0, this.safeT - dt);
    // ---- 入力(押した瞬間だけ) ----
    const pl = input.left && !this.held.left, pr = input.right && !this.held.right;
    const pj = input.jump && !this.held.jump, pt = input.throw && !this.held.throw;
    this.held = { ...input };
    const range = c.lanesAt(this.s);
    if (pl && this.lane > range.lo) { this.lane--; this.events.push({ kind: 'lane' }); }
    if (pr && this.lane < range.hi) { this.lane++; this.events.push({ kind: 'lane' }); }
    // 道がせまくなる所へ(はじめの 1レーンだけの道): まん中へ
    this.lane = Math.max(range.lo, Math.min(range.hi, this.lane));
    if (pj) this.jumpBuf = 0.12;
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    // ---- 横 ----
    const tx = (this.lane - 1) * LANE_W, rate = LANE_W / BAL.laneTime;
    this.laneX += Math.max(-rate * dt, Math.min(rate * dt, tx - this.laneX));
    // ---- ジャンプ ----
    if (!this.air && this.jumpBuf > 0) { this.air = true; this.vy = BAL.jumpV; this.jumpBuf = 0; this.events.push({ kind: 'jump' }); }
    if (this.air) {
      this.vy -= BAL.airG * dt; this.height += this.vy * dt;
      if (this.height <= 0) { this.height = 0; this.vy = 0; this.air = false; this.events.push({ kind: 'land' }); }
    }
    // ---- 速さ: 目標に追いつく ----
    const target = c.targetV(this.s), acc = BAL.accel * (c.iceAt(this.s) ? BAL.iceAccel : 1);
    if (this.v < target) this.v = Math.min(target, this.v + acc * dt); else this.v = Math.max(target, this.v - 2 * dt);
    this.maxV = Math.max(this.maxV, this.v);
    const s0 = this.s;
    this.s += this.v * dt;
    // ---- 障害物 ----
    while (this.nextRow < c.rows.length && c.rows[this.nextRow].s + BAL.rowHalf < s0) this.nextRow++;
    for (let i = this.nextRow; i < c.rows.length && c.rows[i].s - BAL.rowHalf <= this.s; i++) {
      const r = c.rows[i];
      if (this.hitIds.has(r.id) || s0 > r.s + BAL.rowHalf) continue;
      if (this.height >= BAL.clear[r.kind]) continue;
      if (!r.lanes.some(ln => Math.abs(this.laneX - (ln - 1) * LANE_W) < BAL.hitX)) continue;
      this.hitIds.add(r.id);
      if (this.safeT > 0) continue;
      this.hit(r);
      if (this.phase !== 'running') return;
    }
    // ---- コイン ----
    while (this.nextCoin < c.coins.length && c.coins[this.nextCoin].s < this.s - 4) this.nextCoin++;
    for (let i = this.nextCoin; i < c.coins.length && c.coins[i].s <= this.s + BAL.coinS; i++) {
      const k = c.coins[i];
      if (this.collected.has(k.id) || Math.abs(k.s - this.s) > BAL.coinS || this.height > 1.8) continue;
      if (Math.abs(this.laneX - (k.lane - 1) * LANE_W) > BAL.coinX) continue;
      this.collected.add(k.id);
      if (k.kind === 'premium') { this.premium = true; this.events.push({ kind: 'premium', id: k.id }); }
      else if (k.kind === 'gold') { this.gold++; this.events.push({ kind: 'gold', id: k.id }); }
      else { this.silver++; this.events.push({ kind: 'coin', id: k.id }); }
    }
    // ---- 家へ投げる ----
    const target_ = this.targetHouse();
    this.throwReady = !!target_ && target_.inWin;
    this.aimId = target_ ? target_.house.id : -1;
    if (pt && target_) this.doThrow(target_.house, target_.d);
    // ---- 終わり ----
    if (l.end === 'goal' && this.s >= l.length) { this.phase = 'cleared'; this.events.push({ kind: 'clear' }); }
    else if (l.end === 'far' && this.s >= l.length) { this.phase = 'cleared'; this.events.push({ kind: 'clear' }); }
  }

  private hit(r: Row): void {
    this.hits++; this.lives--; this.safeT = BAL.hitSafe; this.v *= BAL.hitSlow; this.combo = 0;
    this.events.push({ kind: 'hit', id: r.id });
    if (this.lives <= 0) {
      const far = this.course.level.end === 'far';
      this.phase = far ? 'ended' : 'failed';
      this.events.push({ kind: far ? 'end' : 'fail' });
    }
  }

  /** いま 狙える家(まだ投げていない・前にある・26m 以内)と、レーンごとの 入る範囲 */
  private targetHouse(): { house: House; d: number; inWin: boolean } | null {
    const c = this.course;
    let best: { house: House; d: number } | null = null;
    // 同じ距離の家が 左右に あるときは、いま 寄っている がわの家
    const pref = this.laneX < -0.5 ? -1 : this.laneX > 0.5 ? 1 : 0;
    for (const h of c.houses) {
      if (h.s < this.s) continue;
      const d = h.s - this.s;
      if (d > BAL.throwFar) break;
      if (this.thrown.has(h.id)) continue;
      if (!best || d < best.d - 3 || (Math.abs(d - best.d) <= 3 && h.side === pref && best.house.side !== pref)) best = { house: h, d };
    }
    if (!best) return null;
    const w = this.winOf(best.house);
    return { ...best, inWin: Math.abs(best.d - BAL.center) <= w };
  }
  /** この家に、いまのレーンから投げたときの、入る範囲の半分の幅 */
  winOf(h: House): number {
    const same = (this.laneX < -0.5 && h.side === -1) || (this.laneX > 0.5 && h.side === 1);
    const opp = (this.laneX < -0.5 && h.side === 1) || (this.laneX > 0.5 && h.side === -1);
    return same ? BAL.win.wide : opp ? BAL.win.narrow : BAL.win.base;
  }
  private doThrow(h: House, d: number): void {
    const w = this.winOf(h);
    this.events.push({ kind: 'throw', id: h.id, value: h.side });
    if (Math.abs(d - BAL.center) <= w) {
      const perfect = Math.abs(d - BAL.center) <= BAL.win.perfect;
      this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo);
      const mult = Math.min(2, 1 + 0.1 * (this.combo - 1));
      this.giftPts += Math.round((perfect ? BAL.perfectPts : BAL.giftPts) * mult);
      this.gifts++; if (perfect) this.perfects++;
      this.thrown.set(h.id, perfect ? 'perfect' : 'ok');
      this.events.push({ kind: perfect ? 'perfect' : 'deliver', id: h.id, value: this.combo });
    } else {
      this.combo = 0;
      this.thrown.set(h.id, 'miss');
      this.events.push({ kind: 'miss', id: h.id });
    }
  }
}
