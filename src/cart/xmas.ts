// クリスマス限定「鹿ソリ 大滑走」(設計書 43章)。WORLD 8 のトロッコの仕組みで、夜の雪山を鹿のソリで すべる。
// 走りのルールは WORLD 8 と同じ(look: 'xmas' は見た目だけ)。足したのは 区間の ice(氷)と 地形 sky(空のレーン)。
import { air, arc, line } from './coinrow.ts';
import type { CartLevel } from './levels.ts';

/** 面のデータのまとまりの番号(ワールド一覧の 1〜8 には出さない。面えらびの URL は /#world-20) */
export const XMAS_STAGE = 20;

/** 遊べる期間: 12月だけ(1日〜31日。端末の時計で決める) */
export const xmasOpen = (now: Date): boolean => now.getMonth() === 11;

/** 画面に出す面の番号(xmas-1 → X-1) */
export const xmasLabel = (id: string): string => id.replace(/^xmas-/, 'X-');

/**
 * X-1 雪の森の ソリ道(約1450m)。練習の面: WORLD 8 の 8-1 と同じ流れ(下り・カーブ・小さな谷・ふんばり坂・大きな谷)。
 * 岩 → 雪だるま、倒木 → 雪の丸太、枝 → 雪の もみの枝(見た目だけ)。
 * プレミアム: 最後の丸太を、ダッシュの大ジャンプで こえた先の 高い所。
 */
const XMAS_1: CartLevel = {
  id: 'xmas-1', title: '雪の森の ソリ道', summary: '夜の 雪の森を、鹿のソリで',
  intro: 'メリークリスマス！ 鹿のソリで 出発だ！',
  goalName: 'クリスマスの広場',
  notes: [
    { s: 420, text: '雪の谷だ！ しまもようの所で ジャンプ' },
    { s: 1020, text: '大きな 星の谷！ 手前で ダッシュして ジャンプ' },
  ],
  track: {
    look: 'xmas',
    // 区間: 雪の谷 410-480(切れ目 442-449) / 急カーブ 780-850 / ふんばり坂 850-970 / 星の谷 1050-1130(切れ目 1080-1098) / ゴール 1450
    segments: [
      { len: 90, slope: -1.5, terrain: 'forest', name: 'しゅっぱつの森' },
      { len: 160, slope: -6, terrain: 'hillL', name: '雪の下り坂' },
      { len: 100, slope: -2.5, turn: 55, terrain: 'hillL', name: 'ツリーのカーブ' },
      { len: 60, slope: -1.5, terrain: 'forest' },
      { len: 70, slope: -1, terrain: 'canyon', name: '小さな雪の谷' },
      { len: 120, slope: -2, terrain: 'forest', name: '雪だるまの森' },
      { len: 180, slope: -7.5, terrain: 'hillR', name: 'ソリの大滑走' },
      { len: 70, slope: -2, turn: -80, terrain: 'cut', name: '雪かべの急カーブ' },
      { len: 120, slope: 4, terrain: 'forest', name: '鹿の ふんばりどころ' },
      { len: 80, slope: -5, terrain: 'hillR' },
      { len: 80, slope: -1, terrain: 'canyon', name: '星の谷' },
      { len: 100, slope: -3, turn: 60, terrain: 'hillR', name: '電飾のカーブ' },
      { len: 220, slope: -6.5, terrain: 'ridge', name: 'クリスマスの広場へ' },
    ],
    gaps: [{ from: 442, to: 449 }, { from: 1080, to: 1098 }],
    obstacles: [
      { s: 520, kind: 'rock' },
      { s: 560, kind: 'branch', side: 1 },
      { s: 700, kind: 'log' },
      { s: 1170, kind: 'branch', side: -1 },
      { s: 1290, kind: 'rock' },
      { s: 1340, kind: 'branch', side: 1 },
      { s: 1400, kind: 'log' },
    ],
    coins: [
      ...line(30, 84), ...line(110, 240, 10),
      ...line(265, 340, 10, 1), // 右カーブの内がわ
      ...line(365, 430, 10), ...arc(438, 453, 3), ...line(462, 505, 9),
      ...arc(514, 526, 3, 2), ...line(550, 568, 9, -1),
      ...line(590, 690, 10), ...arc(694, 706, 3, 2, 'gold'), ...line(715, 770, 9),
      ...line(795, 840, 9, -1), // 急カーブの内がわ
      ...line(870, 960, 10), ...line(985, 1070, 10),
      ...arc(1076, 1102, 5, 3, 'gold'),
      ...line(1110, 1160, 10), ...line(1166, 1174, 8, 1), ...line(1185, 1225, 10, 1),
      ...line(1245, 1280, 9), ...arc(1284, 1296, 3, 2), ...line(1305, 1330, 10), ...line(1336, 1344, 8, -1),
      ...line(1355, 1390, 9),
      // プレミアム: 最後の丸太を、ダッシュの大ジャンプで こえた先の 高い所
      { s: 1413, side: 0, h: 3.6, kind: 'premium' },
      ...line(1425, 1445, 8),
    ],
    checkpoints: [{ s: 500, name: '雪の小屋' }, { s: 975, name: '星見の小屋' }],
  },
};

/**
 * X-2 氷のレーン(約1650m)。テーマは「止まれない 氷の上で、速さを あやつる」。
 * 氷の区間はブレーキが 30% しか きかない。カーブの前の「氷でない所」で減速し、カーブでは内がわへ傾ける。
 * 後半は なだれが 追ってくる(氷のトンネルへ 逃げこむ)。
 * プレミアム: ジャンプ台から 大きな氷の谷を こえる、高い空中(台の上で ジャンプしたときだけ届く)。
 */
const XMAS_2: CartLevel = {
  id: 'xmas-2', title: '氷のレーン', summary: 'つるつる すべる、氷の道',
  intro: 'この先は 氷のレーン！ ブレーキが ほとんど きかないよ',
  goalName: '雪の村',
  notes: [
    { s: 70, text: '氷の上は ブレーキが きかない！ 雪の所で 先に ゆっくりに しよう' },
    { s: 200, text: '氷のカーブ！ 内がわ(右)へ かたむけて こらえよう' },
    { s: 440, text: 'ずれた道！ 跳んだら 空中で 右へ' },
    { s: 670, text: 'なだれだ！ 止まらずに 氷のトンネルへ にげこもう' },
    { s: 1180, text: 'ジャンプ台！ 台の上で ジャンプすると、もっと遠くへ' },
    { s: 1280, text: '氷の 大カーブ！ かたむけて こらえよう' },
  ],
  track: {
    look: 'xmas',
    // 区間: 氷 80-310・680-880・1300-1400 / ずれた谷 430-500(切れ目 460-468) / なだれ 690〜トンネルの入口 1000
    //       / 氷のトンネル 1000-1120 / ジャンプ台 1215・大きな氷の谷 1200-1300(切れ目 1235-1258) / ゴール 1650
    segments: [
      { len: 80, slope: -1.5, terrain: 'forest', name: '凍った湖のほとり' },
      { len: 150, slope: -8, terrain: 'hillR', ice: true, name: '氷のレーン' },
      { len: 80, slope: -1.5, turn: 95, terrain: 'cut', ice: true, name: 'つるつるカーブ' },
      { len: 120, slope: -4, terrain: 'hillL', name: 'つららの森' },
      { len: 70, slope: -1, terrain: 'canyon', name: 'ずれた氷の谷' },
      { len: 120, slope: -2, terrain: 'forest', name: '雪だるまの道' },
      { len: 60, slope: 5, terrain: 'ridge', name: 'なだれの見はらし' },
      { len: 200, slope: -8, terrain: 'hillL', ice: true, name: 'なだれの斜面' },
      { len: 60, slope: -2, turn: -90, terrain: 'cut', name: 'つららのカーブ' },
      { len: 60, slope: -3, terrain: 'forest' },
      { len: 120, slope: -4, terrain: 'tunnel', name: '氷のトンネル' },
      { len: 80, slope: -1.5, terrain: 'forest' },
      { len: 100, slope: -1, terrain: 'canyon', name: '大きな氷の谷' },
      { len: 100, slope: -2, turn: 70, terrain: 'hillR', ice: true, name: '星空の大カーブ' },
      { len: 250, slope: -5, terrain: 'ridge', name: '雪の村へ' },
    ],
    gaps: [{ from: 460, to: 468, shift: 2.2 }, { from: 1235, to: 1258 }],
    obstacles: [
      { s: 560, kind: 'rock' },
      { s: 590, kind: 'branch', side: -1 },
      { s: 960, kind: 'log' },
      { s: 1160, kind: 'rock' },
      { s: 1195, kind: 'senbei' }, // ジャンプ台の手前: 食べると 鹿が全力で 走る
      { s: 1215, kind: 'ramp' },
      { s: 1500, kind: 'branch', side: 1 },
      { s: 1560, kind: 'log' },
    ],
    chases: [{ from: 690, to: 1000, v: 25, behind: 45, kind: 'avalanche' }],
    coins: [
      ...line(25, 75, 9), ...line(95, 220, 10),
      ...line(240, 300, 9, 1), // 氷のカーブの内がわ
      ...line(320, 425, 10), ...air([[462, 2.4], [468, 2.9]], 1), ...line(478, 545, 9),
      ...arc(554, 566, 3, 2), ...line(585, 595, 5, 1),
      ...line(610, 670, 10), ...line(690, 870, 10),
      ...line(885, 930, 9, -1), ...line(940, 952, 6), ...arc(954, 966, 3, 2, 'gold'),
      ...line(975, 995, 10), ...line(1005, 1115, 11),
      ...line(1130, 1150, 10), ...arc(1154, 1166, 3, 2), ...line(1175, 1208, 8),
      ...air([[1228, 4.2], [1238, 6.2], [1248, 6.6, 'gold'], [1258, 5.0]]),
      // プレミアム: 台の上でジャンプしたときだけ届く高さ
      { s: 1246, side: 0, h: 8.8, kind: 'premium' },
      ...line(1275, 1295, 10), ...line(1310, 1390, 9, 1),
      ...line(1410, 1490, 10), ...line(1495, 1505, 5, -1), ...line(1515, 1550, 9), ...arc(1554, 1566, 3, 2), ...line(1575, 1640, 10),
    ],
    checkpoints: [{ s: 520, name: 'つららの小屋' }, { s: 1130, name: 'トンネルの出口' }],
  },
};

/**
 * X-3 空のレーン(約1750m)。テーマは「空にかかる 光の道」。
 * 雪山の てっぺんから ジャンプ台で、空の道へ とびうつる。下は雲の海(落ちたら おしまい)。
 * ずれた道・しずむ道・風の道・星のぼり(上り坂はダッシュ)・雲の切れ目(ジャンプ台)をこえて、星のツリーの広場へ。
 * 空の上の障害物は プレゼントの山(見た目だけ。岩・倒木と同じく ジャンプで こえる)。
 * プレミアム: 雲の切れ目の ずっと上(台の上でジャンプしたときだけ届く)。
 */
const XMAS_3: CartLevel = {
  id: 'xmas-3', title: '空のレーン', summary: '空に かかる、光の道',
  intro: 'ジャンプ台から 空の道へ！ 落ちないように ね',
  goalName: '星のツリー',
  notes: [
    { s: 240, text: 'ジャンプ台だ！ 台の上で ジャンプして、空の道へ！' },
    { s: 560, text: 'ずれた道！ 跳んだら 空中で 右へ' },
    { s: 845, text: 'しずむ道と、ずれた道！ 続けて ジャンプ' },
    { s: 945, text: '星のぼり！ ダッシュで のぼろう' },
    { s: 1065, text: '風が 左から ふいてくる！ 左へ かたむけて こらえよう' },
    { s: 1255, text: '雲の切れ目！ ジャンプ台で とびこえよう' },
  ],
  track: {
    look: 'xmas',
    // 区間: ジャンプ台 300・切れ目 318-340(空の道へ) / 空 330-1600 / ずれた道 590-600 / しずむ道 870-880・ずれた道 905-915
    //       / 星のぼり 940-1060 / 風の道 1060-1180 / 雲の切れ目 1300-1326(台 1288) / 星のツリーの広場 1600-1750
    segments: [
      { len: 80, slope: -2, terrain: 'ridge', name: '雪山の てっぺん' },
      { len: 180, slope: -8, terrain: 'hillL', name: '空への 助走' },
      { len: 70, slope: -1, terrain: 'ridge', name: '空への ジャンプ台' },
      { len: 150, slope: -2, terrain: 'sky', cloudSea: true, name: '星の道' },
      { len: 80, slope: -2, turn: 60, terrain: 'sky', name: '光のカーブ' },
      { len: 80, slope: -1, terrain: 'sky', name: 'ずれた道' },
      { len: 120, slope: -4, terrain: 'sky', name: '流れ星の坂' },
      { len: 80, slope: -2, turn: -65, terrain: 'sky', name: 'オーロラのカーブ' },
      { len: 100, slope: -1, terrain: 'sky', cloudSea: true, name: 'しずむ道' },
      { len: 120, slope: 3, terrain: 'sky', name: '星のぼり' },
      { len: 120, slope: -5, terrain: 'sky', wind: -8, name: '風の道' },
      { len: 80, slope: -2, turn: 60, terrain: 'sky' },
      { len: 140, slope: -1, terrain: 'sky', cloudSea: true, name: '雲の切れ目' },
      { len: 200, slope: -4, terrain: 'sky', name: 'ツリーへの道' },
      { len: 150, slope: -2, terrain: 'ridge', name: '星のツリーの広場' },
    ],
    gaps: [
      { from: 318, to: 340 },
      { from: 590, to: 600, shift: 2.4 },
      { from: 870, to: 880, drop: 4 }, { from: 905, to: 915, shift: -2.2 },
      { from: 1300, to: 1326 },
    ],
    obstacles: [
      { s: 150, kind: 'rock' },
      { s: 200, kind: 'branch', side: 1 },
      { s: 300, kind: 'ramp' },
      { s: 450, kind: 'rock' },
      { s: 700, kind: 'log' },
      { s: 1000, kind: 'rock' },
      { s: 1288, kind: 'ramp' },
      { s: 1450, kind: 'log' },
      { s: 1520, kind: 'rock' },
    ],
    lanternGates: [400, 1220],
    coins: [
      ...line(25, 75, 9), ...line(90, 140, 10), ...arc(144, 156, 3, 2), ...line(165, 190, 9), ...line(196, 204, 8, -1), ...line(215, 292, 9),
      ...air([[310, 4.0], [320, 5.6], [330, 5.8, 'gold'], [340, 4.6]]),
      ...line(355, 440, 10), ...arc(444, 456, 3, 2), ...line(465, 475, 10),
      ...line(490, 550, 9, 1), ...line(565, 585, 10), ...air([[592, 2.4], [598, 2.9]], 1), ...line(610, 690, 10),
      ...arc(694, 706, 3, 2, 'gold'), ...line(715, 755, 10),
      ...line(770, 830, 9, -1), ...line(845, 865, 10), ...air([[872, 2.0], [878, 1.8]]), ...line(888, 898, 10),
      ...air([[907, 2.4], [913, 2.9]], -1), ...line(925, 990, 10), ...arc(994, 1006, 3, 2), ...line(1015, 1055, 10),
      ...line(1070, 1170, 10, -1), // 風の道: 左へ かたむけて こらえながら
      ...line(1190, 1250, 9, 1), ...line(1262, 1282, 10),
      ...air([[1298, 4.4], [1308, 6.6], [1316, 7.0, 'gold'], [1324, 6.2], [1332, 4.4]]),
      // プレミアム: 雲の切れ目の ずっと上(台の上でジャンプしたときだけ届く)
      { s: 1318, side: 0, h: 8.8, kind: 'premium' },
      ...line(1345, 1440, 10), ...arc(1444, 1456, 3, 2), ...line(1465, 1510, 9), ...arc(1514, 1526, 3, 2), ...line(1535, 1740, 10),
    ],
    checkpoints: [{ s: 470, name: '星の見はらし台' }, { s: 1190, name: '光のあずまや' }],
  },
};

export const XMAS_LEVELS: CartLevel[] = [XMAS_1, XMAS_2, XMAS_3];
