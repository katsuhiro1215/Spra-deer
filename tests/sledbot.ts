// ソリの面を自動で走るボット(テスト用)
import { BAL, Course, SledRun, type Input, type SledLevel } from '../src/sled/sim.ts';

export const DT = 1 / 120;
export type Policy = {
  /** 障害物をよける(false: 何もしない) */
  dodge: boolean;
  /** 投げる(false: 投げない)。aim = 狙う距離(m)。ぴったりは BAL.center */
  throwAt: number | null;
  /** 投げる距離の ずれ(m。±)。ふつうの人は 1〜3 */
  jitter?: number;
  /** 先を見る秒数(人が反応できる早さ。短いほど 遅い) */
  lookT?: number;
};
export const GOOD: Policy = { dodge: true, throwAt: BAL.center, jitter: 0 };
export const SLOPPY: Policy = { dodge: false, throwAt: null };

/** 1回 走る。maxT 秒で打ち切り */
export function drive(level: SledLevel, policy: Policy = GOOD, maxT = 400): SledRun {
  const course = new Course(level);
  const run = new SledRun(course);
  run.start();
  const input: Input = { left: false, right: false, jump: false, throw: false };
  let cooldown = 0;
  let seed = 7;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  let steps = 0;
  while (run.phase === 'running' && run.t < maxT) {
    input.left = input.right = input.jump = input.throw = false;
    cooldown = Math.max(0, cooldown - DT);
    if (policy.dodge) {
      // 先の列を見て、あいているレーンへ。丸太・割れ目は ジャンプ
      const look = run.v * (policy.lookT ?? 1.5) + 6;
      const row = course.rows.find(r => r.s + BAL.rowHalf > run.s && r.s - run.s < look);
      if (row) {
        if (row.kind === 'log' || row.kind === 'crack') {
          if (!run.air && row.s - run.s < run.v * 0.42 && row.s - run.s > run.v * 0.2) input.jump = true;
        } else {
          const free = [0, 1, 2].filter(x => !row.lanes.includes(x));
          const range = course.lanesAt(run.s);
          const ok = free.filter(x => x >= range.lo && x <= range.hi);
          const want = ok.length ? ok.reduce((a, b) => (Math.abs(a - run.lane) <= Math.abs(b - run.lane) ? a : b)) : run.lane;
          if (want < run.lane) input.left = steps % 2 === 0;
          else if (want > run.lane) input.right = steps % 2 === 0;
        }
      }
    }
    if (policy.throwAt !== null) {
      const h = course.houses.find(x => x.s > run.s && !run.thrown.has(x.id) && x.s - run.s <= BAL.throwFar);
      if (h && cooldown <= 0) {
        const d = h.s - run.s;
        const aim = policy.throwAt + (policy.jitter ? (rnd() * 2 - 1) * policy.jitter : 0);
        if (d <= aim) { input.throw = true; cooldown = 0.2; }
      }
    }
    run.step(DT, input);
    steps++;
  }
  return run;
}
