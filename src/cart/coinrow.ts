// コインの並べ方(WORLD 8 とクリスマスの面で使う)
import type { Coin } from './track.ts';

export type C = Omit<Coin, 'id'>;
/** 線路にそって、step おきにコインを並べる。 */
export const line = (from: number, to: number, step = 9, side: -1 | 0 | 1 = 0, h = 0.9): C[] => {
  const out: C[] = [];
  for (let s = from; s <= to; s += step) out.push({ s, side, h });
  return out;
};
/** ジャンプの道すじにそって、山なりに並べる(跳ばないと取れない)。 */
export const arc = (from: number, to: number, n: number, peak = 2.6, kind?: 'gold'): C[] =>
  Array.from({ length: n }, (_, i) => {
    const k = (i + 0.5) / n;
    return { s: from + (to - from) * k, side: 0 as const, h: 0.9 + peak * 4 * k * (1 - k) * 0.75 + 0.6, kind: kind && i === Math.floor(n / 2) ? kind : undefined };
  });

/** 空中のコインを、[s, 高さ, 種類] で並べる(飛ぶ道すじに合わせるとき)。 */
export const air = (pts: [number, number, ('gold' | 'premium')?][], side: -1 | 0 | 1 = 0): C[] =>
  pts.map(([s, h, kind]) => ({ s, side, h, kind }));
