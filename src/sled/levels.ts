// クリスマス限定「鹿ソリ 大滑走」の3つの面(設計書 43章)。
import type { SledLevel } from './sim.ts';

/** 面のデータのまとまりの番号(ワールド一覧の 1〜8 には出さない。面えらびの URL は /#world-20) */
export const XMAS_STAGE = 20;

/** 遊べる期間: 12月だけ(1日〜31日。端末の時計で決める) */
export const xmasOpen = (now: Date): boolean => now.getMonth() === 11;

/** 画面に出す面の番号(xmas-1 → X-1) */
export const xmasLabel = (id: string): string => id.replace(/^xmas-/, 'X-');

export const SLED_LEVELS: SledLevel[] = [
  {
    id: 'xmas-1', title: '雪の森の 配達', summary: '夜の 雪の森で、はじめての 配達',
    intro: 'サンタの 配達だ！ 家の 前で 🎁 を 投げ入れよう',
    goalName: 'クリスマスの広場',
    length: 1500, kmh0: 35, kmhMax: 60, rampLen: 1500, narrow: 200, ice: [],
    houseGap: [2.6, 3.6], twinRate: 0, rowGap: [2.4, 1.8], seed: 1224, end: 'goal', starAt: [0.6, 0.9], premium: true,
  },
  {
    id: 'xmas-2', title: '氷の村の 配達', summary: 'つるつるの 氷の道。どんどん 速くなる',
    intro: '氷の道は 加速が 強い！ 家が 両がわに 続くよ',
    goalName: '氷の村の広場',
    length: 2200, kmh0: 45, kmhMax: 90, rampLen: 2200, narrow: 100, ice: [[900, 1500], [1800, 2200]],
    houseGap: [2.0, 3.0], twinRate: 0.3, rowGap: [2.0, 1.5], seed: 1225, end: 'goal', starAt: [0.6, 0.9], premium: true,
  },
  {
    id: 'xmas-3', title: '止まらない 夜', summary: 'どこまでも 加速する、サンタの 大配達',
    intro: 'ぶつかっても 止まらない。どこまで 行ける？',
    goalName: 'サンタの家',
    length: 6000, kmh0: 50, kmhMax: 140, rampLen: 3000, narrow: 100, ice: [[2500, 3500], [4200, 5200]],
    houseGap: [1.6, 2.4], twinRate: 0.4, rowGap: [1.8, 1.1], seed: 1226, end: 'far', starAt: [2000, 4000], premium: false,
  },
];

export const sledById = (id: string): SledLevel | undefined => SLED_LEVELS.find(l => l.id === id);
