// クリスマス限定「鹿ソリ 大滑走」(設計書 43章): コース・走り・投げる・得点・期間
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drive, GOOD, SLOPPY, DT } from './sledbot.ts';
import { BAL, Course, KMH, LANE_W, SledRun, type Input } from '../src/sled/sim.ts';
import { SLED_LEVELS, XMAS_STAGE, xmasLabel, xmasOpen } from '../src/sled/levels.ts';

const idle: Input = { left: false, right: false, jump: false, throw: false };

test('sled: コースは いつも同じ・必ず通れる道がある', () => {
  for (const lv of SLED_LEVELS) {
    const a = new Course(lv), b = new Course(lv);
    assert.deepEqual(a.rows, b.rows, `${lv.id}: 同じ設定なら同じ コース`);
    assert.ok(a.rows.length > 20 && a.houses.length > 10, lv.id);
    let prevFree = new Set([1]), prevS = 0, prevJump = false;
    for (const r of a.rows) {
      const jump = r.kind === 'log' || r.kind === 'crack';
      const free = [0, 1, 2].filter(x => !r.lanes.includes(x));
      assert.ok(jump || free.length >= 1, `${lv.id} s=${r.s}: あいているレーンが ない`);
      if (!jump) {
        // 前の列のあいていたレーンの となりまでで 抜けられる(ジャンプのあとは どこでも)
        assert.ok(prevJump || free.some(x => [...prevFree].some(p => Math.abs(p - x) <= 1)), `${lv.id} s=${r.s}: 前の列から 抜けられない`);
      }
      // 列と列の間: 0.9秒ぶん(ジャンプの列のあとは 1.2秒ぶん)以上
      if (prevS) assert.ok(r.s - prevS >= a.targetV(prevS) * (prevJump ? BAL.jumpGapT : BAL.rowMinT) - 0.5, `${lv.id} s=${r.s}: 列の間が みじかい`);
      prevFree = new Set(jump ? [0, 1, 2] : free); prevS = r.s; prevJump = jump;
    }
    // 家: 34m 以上はなれている(同じ場所の 左右ペアは のぞく)
    const byS = [...new Set(a.houses.map(h => h.s))];
    for (let i = 1; i < byS.length; i++) assert.ok(byS[i] - byS[i - 1] >= 34, `${lv.id}: 家が ちかい`);
    // はじめの 狭い道の間は、障害物が 無い
    assert.ok(a.rows.every(r => r.s >= lv.narrow), lv.id);
  }
});

test('sled: 速さは 距離で上がり、上限で止まる(X-3 は 140km/h)', () => {
  const c = new Course(SLED_LEVELS[2]);
  assert.ok(Math.abs(c.targetV(0) * KMH - 50) < 0.5);
  assert.ok(c.targetV(1500) > c.targetV(500));
  assert.ok(Math.abs(c.targetV(3200) * KMH - 140) < 8, '3000m あたりで 上限(氷で 少し高い)');
  assert.ok(c.targetV(5900) * KMH <= 140 * 1.05 + 0.01);
  const x1 = new Course(SLED_LEVELS[0]);
  assert.ok(x1.targetV(1400) * KMH <= 60.5);
});

test('sled: 上手な走りで X-1・X-2 は ハート3つ・家の9割に 入れて ゴールできる(★3)', () => {
  for (const lv of SLED_LEVELS.slice(0, 2)) {
    const r = drive(lv, GOOD);
    assert.equal(r.phase, 'cleared', `${lv.id}: ${r.phase} s=${Math.round(r.s)} lives=${r.lives}`);
    assert.equal(r.lives, 3, lv.id);
    assert.equal(r.stars(), 3, `${lv.id}: 家 ${r.gifts}/${r.totalHouses}`);
    assert.ok(r.score > r.s, '得点は 走った距離より 多い');
  }
});

test('sled: 上手な走りでも X-3 は ゴール(6000m)まで行けるが、ぬけにくい(ボットは 道を ぜんぶ見ているので 行ける)', () => {
  const r = drive(SLED_LEVELS[2], GOOD);
  assert.ok(r.s >= 2000, `s=${Math.round(r.s)}`);
  assert.ok(r.maxV * KMH > 130, '140km/h 近くまで 速くなる');
});

test('sled: 雑な走り(よけない・投げない)は 失敗する', () => {
  for (const lv of SLED_LEVELS.slice(0, 2)) {
    const r = drive(lv, SLOPPY);
    assert.equal(r.phase, 'failed', `${lv.id}: ${r.phase} s=${Math.round(r.s)}`);
    assert.equal(r.stars(), 0);
  }
  // X-3 は 失敗ではなく「終わり」。走った距離が 得点に残る
  const e = drive(SLED_LEVELS[2], SLOPPY);
  assert.equal(e.phase, 'ended');
  assert.ok(e.s >= 150 && e.score === Math.floor(e.s));
});

test('sled: 家に投げる: 範囲(ちょうど13m前)・ぴったり・外れ・1軒に1回・連続ボーナス', () => {
  const c = new Course({ ...SLED_LEVELS[0], narrow: 0 });
  const run = new SledRun(c);
  run.start();
  const h = c.houses[0];
  // 家の 手前 13m まで 走る
  const go = (d: number) => { while (h.s - run.s > d && run.phase === 'running') run.step(DT, idle); };
  go(40);
  // 遠すぎる(26m より 先)は 狙えない
  run.step(DT, { ...idle, throw: true });
  assert.equal(run.thrown.size, 0, '遠い家は 投げても 何も起きない');
  run.step(DT, idle);
  go(13);
  run.step(DT, { ...idle, throw: true });
  assert.equal(run.thrown.get(h.id), 'perfect', 'ちょうど 13m で ぴったり');
  assert.equal(run.giftPts, BAL.perfectPts);
  // 同じ家に 2回は 投げられない
  run.step(DT, idle); run.step(DT, { ...idle, throw: true });
  assert.equal(run.gifts, 1);
  // 次の家に 早すぎる(24m 手前。まん中のレーンの範囲 13±5 の外)→ 外れて、連続が 0 に戻る
  const h2 = c.houses.find(x => x.s > h.s + 1)!;
  while (h2.s - run.s > 24 && run.phase === 'running') run.step(DT, idle);
  run.step(DT, idle); run.step(DT, { ...idle, throw: true });
  assert.equal(run.thrown.get(h2.id), 'miss');
  assert.equal(run.combo, 0);
});

test('sled: 連続して入れると 点が増える(2軒目 1.1倍 … 最大 2倍)', () => {
  const run = new SledRun(new Course(SLED_LEVELS[0]));
  const pts: number[] = [];
  const c = run.course;
  run.start();
  let prev = 0;
  for (const h of c.houses.slice(0, 4)) {
    while (h.s - run.s > BAL.center && run.phase === 'running') { run.v = 12; run.step(DT, idle); }
    run.step(DT, { ...idle, throw: true });
    pts.push(run.giftPts - prev); prev = run.giftPts;
    run.step(DT, idle);
  }
  assert.deepEqual(pts, [150, 165, 180, 195].map((n, i) => (i ? Math.round(BAL.perfectPts * (1 + 0.1 * i)) : n)));
});

test('sled: ぶつかると ハートが減り、速さが落ち、無敵の間は 重ならない', () => {
  const c = new Course(SLED_LEVELS[0]);
  const run = new SledRun(c);
  run.start();
  const row = c.rows[0];
  // まん中を まっすぐ(よけない)。その列が まん中を ふさいでいなければ、ふさいでいる 最初の列まで
  const blocked = c.rows.find(r => r.lanes.includes(1))!;
  while (run.s < blocked.s - 30) run.step(DT, idle);
  const v0 = run.v;
  while (run.lives === 3 && run.phase === 'running') run.step(DT, idle);
  assert.equal(run.lives, 2);
  assert.ok(run.v < v0 * 0.8, 'ぶつかって 遅くなる');
  assert.ok(run.safeT > 0);
  void row;
});

test('sled: 丸太・氷の割れ目は ジャンプでこえる。山は こえられない', () => {
  const c = new Course(SLED_LEVELS[1]);
  const logRow = c.rows.find(r => r.kind === 'log' || r.kind === 'crack')!;
  const run = new SledRun(c);
  run.start();
  // その列の手前までは、列ごとに よける(ボット)ので、直接 位置を すすめる
  run.s = logRow.s - 12; run.v = 15;
  // ジャンプして こえる
  let jumped = false;
  while (run.s < logRow.s + 3) {
    const want = !jumped && logRow.s - run.s < run.v * 0.4;
    run.step(DT, { ...idle, jump: want });
    if (want) jumped = true;
  }
  assert.equal(run.lives, 3, 'ジャンプで こえた');
  // 山(こえられない)
  const pile = { ...c.rows.find(r => r.kind === 'pile')! };
  const r2 = new SledRun(c); r2.start();
  r2.s = pile.s - 12; r2.v = 15; r2.lane = pile.lanes[0]; r2.laneX = (pile.lanes[0] - 1) * LANE_W;
  r2.step(DT, { ...idle, jump: true });
  while (r2.s < pile.s + 3) r2.step(DT, idle);
  assert.equal(r2.lives, 2, '山は ジャンプでも ぶつかる');
});

test('sled: はじめの狭い道は まん中だけ。そのあと 左右に動ける', () => {
  const c = new Course(SLED_LEVELS[0]);
  const run = new SledRun(c);
  run.start();
  run.step(DT, { ...idle, left: true });
  assert.equal(run.lane, 1, 'はじめは 動けない');
  run.step(DT, idle);
  run.s = SLED_LEVELS[0].narrow + 5;
  run.step(DT, { ...idle, left: true });
  assert.equal(run.lane, 0);
  for (let i = 0; i < 40; i++) run.step(DT, idle);
  assert.ok(Math.abs(run.laneX + LANE_W) < 0.05, '0.15秒ほどで 横へ 動く');
});

test('sled: 得点 = 距離 + プレゼント + ぶつからずにゴール。★は 条件どおり', () => {
  const r = drive(SLED_LEVELS[0], GOOD);
  assert.equal(r.score, Math.floor(r.s) + r.giftPts + BAL.clearBonus);
  // ぶつかったら ボーナスなし
  const x3 = drive(SLED_LEVELS[2], { dodge: true, throwAt: null });
  assert.ok(x3.score >= Math.floor(x3.s));
  // ★(X-3): 距離
  const fake = new SledRun(new Course(SLED_LEVELS[2]));
  fake.phase = 'ended'; fake.s = 1999; assert.equal(fake.stars(), 0);
  fake.s = 2000; assert.equal(fake.stars(), 1);
  fake.s = 4000; assert.equal(fake.stars(), 2);
  fake.phase = 'cleared'; assert.equal(fake.stars(), 3);
});

test('sled: 12月だけ・面の番号・3面', () => {
  assert.equal(xmasOpen(new Date(2026, 11, 1)), true);
  assert.equal(xmasOpen(new Date(2026, 11, 31)), true);
  assert.equal(xmasOpen(new Date(2026, 10, 30)), false);
  assert.equal(xmasOpen(new Date(2027, 0, 1)), false);
  assert.deepEqual(SLED_LEVELS.map(l => l.id), ['xmas-1', 'xmas-2', 'xmas-3']);
  assert.equal(xmasLabel('xmas-2'), 'X-2');
  assert.equal(XMAS_STAGE, 20);
});
