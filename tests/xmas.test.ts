// クリスマス限定「鹿ソリ 大滑走」(設計書 43章): 3面が遊べること・雑な走りでは失敗すること・氷・期間・開く順番
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drive, none, DT } from './cartbot.ts';
import { XMAS_LEVELS, XMAS_STAGE, xmasLabel, xmasOpen } from '../src/cart/xmas.ts';
import { cartById } from '../src/cart/levels.ts';
import { Track } from '../src/cart/track.ts';
import { BAL, CartRun } from '../src/cart/sim.ts';
import { ALL_PLAYABLE_SLOTS, pageOf } from '../src/game/levels.ts';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: k => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); },
  clear: () => mem.clear(), key: i => [...mem.keys()][i] ?? null, get length() { return mem.size; },
} as Storage;

test('xmas: 3面とも、上手な走りなら ハート3つで クリアできる(途中の小屋からも)', () => {
  assert.deepEqual(XMAS_LEVELS.map(l => l.id), ['xmas-1', 'xmas-2', 'xmas-3']);
  for (const lv of XMAS_LEVELS) {
    assert.equal(lv.track.look, 'xmas');
    assert.equal(cartById(lv.id), lv, '同じページ(/cart/)で 開ける');
    const r = drive(lv);
    assert.equal(r.phase, 'cleared', `${lv.id}: ${r.reason} at ${Math.round(r.s)}`);
    assert.equal(r.lives, 3, lv.id);
    // 1分〜1分半ほど
    assert.ok(r.t > 60 && r.t < 95, `${lv.id}: ${r.t}`);
    for (const cp of lv.track.checkpoints ?? []) assert.equal(drive(lv, { from: cp.s }).phase, 'cleared', `${lv.id} from ${cp.s}`);
  }
});

test('xmas: 雑な走りでは 失敗する(傾けない・ダッシュしない。X-1・X-2 は ブレーキなしも)', () => {
  for (const lv of XMAS_LEVELS) {
    assert.equal(drive(lv, { lean: false }).phase, 'failed', `${lv.id} lean`);
    assert.equal(drive(lv, { dash: false }).phase, 'failed', `${lv.id} dash`);
  }
  for (const lv of XMAS_LEVELS.slice(0, 2)) assert.equal(drive(lv, { brake: false }).phase, 'failed', `${lv.id} brake`);
  // X-3 の 雲の切れ目(26m)は、ジャンプ台に 乗るだけでも 届く(子ども向けに やさしく)
  assert.equal(drive(XMAS_LEVELS[2], { rampJump: false }).phase, 'cleared', 'X-3 は 乗るだけでも 届く(切れ目 26m)');
});

test('xmas: X-2 の なだれは、止まらずに すべれば ふりきれ、ダッシュしないと 追いつかれる', () => {
  const lv = XMAS_LEVELS[1];
  assert.equal(drive(lv).phase, 'cleared');
  const r = drive(lv, { dash: false });
  assert.equal(r.reason, 'caught');
  assert.equal(r.caughtBy, 'avalanche');
});

test('xmas: 氷の上は ブレーキが ほとんど きかず、そり板の抵抗も小さい', () => {
  const mk = (ice: boolean) => new Track({ segments: [{ len: 400, slope: 0, ice }], gaps: [], obstacles: [], coins: [] });
  const stopDist = (ice: boolean) => {
    const run = new CartRun(mk(ice)); run.start(); run.v = 20;
    // 鹿が引く分(おそいとき)が混ざらないよう、速いうちの 減り方を見る
    const s0 = run.s; for (let i = 0; i < 1 / DT; i++) run.step(DT, { ...none(), brake: true });
    return { dv: 20 - run.v, ds: run.s - s0 };
  };
  const snow = stopDist(false), ice = stopDist(true);
  assert.ok(ice.dv < snow.dv * 0.45, `ice ${ice.dv} snow ${snow.dv}`);
  assert.ok(BAL.iceBrake < 0.5 && BAL.iceRoll < 1);
  // 坂のない氷では、雪より 速さが落ちにくい
  const coast = (ice: boolean) => { const run = new CartRun(mk(ice)); run.start(); run.v = 20; for (let i = 0; i < 3 / DT; i++) run.step(DT, none()); return run.v; };
  assert.ok(coast(true) > coast(false));
});

test('xmas: プレミアムは ジャンプ台の上で ジャンプしたときだけ届く(X-2・X-3)', () => {
  for (const lv of XMAS_LEVELS.slice(1)) {
    const prem = lv.track.coins.find(c => c.kind === 'premium')!;
    // 空中では 傾けない(まっすぐ とぶ)
    const straight = (run: CartRun, input: { left: boolean; right: boolean }) => { if (run.air && Math.abs(run.s - prem.s) < 40) { input.left = false; input.right = false; } };
    assert.equal(drive(lv, { extra: straight }).premium, true, `${lv.id} boost`);
    assert.equal(drive(lv, { rampJump: false, extra: straight }).premium, false, `${lv.id} no boost`);
  }
});

test('xmas: 空のレーンは 下に地面が無く、切れ目に落ちたら 失敗', () => {
  const tr = new Track(XMAS_LEVELS[2].track);
  assert.ok(tr.inSky(500) && !tr.inSky(100));
  assert.ok(tr.terrain(500).depth > 100);
  const run = new CartRun(tr); run.restore(570, 0, 0, 0, false, []); run.start();
  for (let i = 0; i < 6 / DT && run.phase === 'running'; i++) run.step(DT, none());
  assert.equal(run.reason, 'fall');
});

test('xmas: 12月だけ遊べる。番号は X-1〜X-3、面えらびは stage 20(ワールド 1〜8 の数には入らない)', () => {
  assert.equal(xmasOpen(new Date(2026, 11, 1)), true);
  assert.equal(xmasOpen(new Date(2026, 11, 31, 23, 59)), true);
  assert.equal(xmasOpen(new Date(2026, 10, 30)), false);
  assert.equal(xmasOpen(new Date(2027, 0, 1)), false);
  assert.equal(xmasLabel('xmas-2'), 'X-2');
  const slots = ALL_PLAYABLE_SLOTS.filter(s => s.stage === XMAS_STAGE);
  assert.deepEqual(slots.map(s => s.id), ['xmas-1', 'xmas-2', 'xmas-3']);
  assert.equal(pageOf('xmas-1'), '/cart/?level=xmas-1');
});

test('xmas: X-1 は はじめから、X-2・X-3 は 前の面を クリアすると開く', async () => {
  const { Progress } = await import('../src/progress.ts');
  mem.clear();
  const p = new Progress(); p.unlockAll = false;
  assert.equal(p.isUnlocked('xmas-1'), true);
  assert.equal(p.isUnlocked('xmas-2'), false);
  p.clear('xmas-1', 70);
  assert.equal(p.isUnlocked('xmas-2'), true);
  assert.equal(p.isUnlocked('xmas-3'), false);
  assert.equal(p.clearedCount(XMAS_STAGE), 1);
  assert.equal(p.clearedCount(8), 0, 'WORLD 8 の数には入らない');
});
// ワールドえらびの カード(12月だけ)は home.ts が package.json を読むため node のテストでは確かめられない。画面で確かめる
