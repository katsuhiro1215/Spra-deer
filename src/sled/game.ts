// クリスマス限定「鹿ソリ 大滑走」(設計書 43章)の組み立て: 入力・画面の表示(HUD)・音・ループ・記録。
import { Progress } from '../progress.ts';
import { Wallet, clearRewards, waitText, STAMINA_MAX, STAMINA_FAIL } from '../wallet.ts';
import { storageScope } from '../account/store.ts';
import { CART_BGM, RunnerAudio } from '../runner/audio.ts';
import { BAL, Course, KMH, SledRun, type Input, type SledEvent, type SledLevel } from './sim.ts';
import { SLED_LEVELS, xmasLabel } from './levels.ts';
import { SledView } from './view.ts';

const STEP = 1 / 120;
const BEST_KEY = 'spra-deer:sled-best:v1';
/** この面の いちばんよい得点(この端末に残す。ランキングは なし) */
const loadBest = (id: string): number => {
  try { const o = JSON.parse(localStorage.getItem(storageScope() + BEST_KEY) || '{}'); return Number.isFinite(o?.[id]) ? o[id] : 0; } catch { return 0; }
};
const saveBest = (id: string, score: number): void => {
  try {
    const key = storageScope() + BEST_KEY, o = JSON.parse(localStorage.getItem(key) || '{}') ?? {};
    o[id] = score; localStorage.setItem(key, JSON.stringify(o));
  } catch { /* 保存できなくても遊べる */ }
};
const fmt = (n: number) => Math.round(n).toLocaleString('ja-JP');

type Snapshot = { s: number; name: string; giftPts: number; gifts: number; perfects: number; silver: number; gold: number; premium: boolean; collected: Set<number>; thrown: [number, 'ok' | 'perfect' | 'miss'][] };

export function startSled(root: HTMLElement, level: SledLevel): () => void {
  const q = <T extends HTMLElement>(k: string) => root.querySelector<T>(`[data-ks="${k}"]`)!;
  const wallet = new Wallet();
  const progress = new Progress();
  const course = new Course(level);
  // プレミアムコインは1つの面に1枚だけ。もう取った面には出さない(設計書 25-3)
  const premiumTaken = wallet.hasPremium(level.id);
  if (premiumTaken) course.coins = course.coins.filter(c => c.kind !== 'premium');
  const silverTotal = course.coins.filter(c => c.kind === 'silver').length;
  const view = new SledView(q('stage'), course);
  const idx = SLED_LEVELS.findIndex(l => l.id === level.id);
  const nextLevel = SLED_LEVELS[idx + 1] as SledLevel | undefined;
  const far = level.end === 'far';
  // チェックポイント(ゴールのある面。道のまん中あたり)
  const cpAt = far ? 0 : Math.round(level.length / 2);
  let saved: Snapshot | null = null;
  let charged = false, recorded = false, continued = false;
  let run = new SledRun(course);
  view.collected = run.collected;
  const input: Input = { left: false, right: false, jump: false, throw: false };

  q('lv-id').textContent = `面 ${xmasLabel(level.id)}`;
  q('lv-title').textContent = level.title;
  q('lv-goal').textContent = level.goalName;
  q('s-title').textContent = level.title;
  q('s-lead').textContent = level.summary;
  q('s-prem').textContent = !level.premium ? '' : premiumTaken ? '◆ この面の プレミアムコインは 取ったよ' : '◆ この面には プレミアムコインが 1まい かくれている';

  // ---- 音 ----
  const audio = new RunnerAudio();
  let ac: AudioContext | null = null;
  const tone = (f0: number, f1: number, dur: number, type: OscillatorType = 'sine', vol = 0.09, delay = 0) => {
    if (!ac) return;
    const t0 = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audio.out ?? ac.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  };
  const noiseBuf = (sec: number) => {
    const len = Math.floor(ac!.sampleRate * sec), buf = ac!.createBuffer(1, len, ac!.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  };
  const thud = (dur: number, vol: number, freq: number, delay = 0) => {
    if (!ac) return;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t0 = ac.currentTime + delay;
    src.buffer = noiseBuf(dur);
    f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(audio.out ?? ac.destination);
    src.start(t0);
  };
  /** ひゅっ(投げる・レーンを かえる) */
  const whoosh = (dur: number, vol: number, f0: number, f1: number) => {
    if (!ac) return;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t0 = ac.currentTime;
    src.buffer = noiseBuf(dur);
    f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(audio.out ?? ac.destination);
    src.start(t0);
  };
  /** そり鈴(シャン シャン) */
  const jingle = (vol: number) => {
    if (!ac) return;
    for (const [delay, f] of [[0, 2637], [0.07, 3136]] as const) {
      const t0 = ac.currentTime + delay;
      for (const [k, v] of [[1, 1], [1.5, 0.45], [2.76, 0.25]] as const) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'triangle'; o.frequency.value = f * k * (0.99 + Math.random() * 0.02);
        g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol * v, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
        o.connect(g).connect(audio.out ?? ac.destination); o.start(t0); o.stop(t0 + 0.25);
      }
    }
  };
  // 走っている間ずっと鳴る音: 風(速さに合わせて大きく)
  let wind: { gain: GainNode; filter: BiquadFilterNode; src: AudioBufferSourceNode } | null = null;
  const startWind = () => {
    if (!ac || wind) return;
    const src = ac.createBufferSource(), filter = ac.createBiquadFilter(), gain = ac.createGain();
    src.buffer = noiseBuf(2); src.loop = true;
    filter.type = 'bandpass'; filter.frequency.value = 700; filter.Q.value = 0.6; gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(audio.out ?? ac.destination); src.start();
    wind = { gain, filter, src };
  };
  const sound = (e: SledEvent) => {
    switch (e.kind) {
      case 'coin': tone(1180, 1760, 0.13, 'triangle', 0.07); break;
      case 'gold': audio.sfx('gold'); break;
      case 'premium': audio.sfx('premium'); break;
      case 'jump': audio.sfx('jump'); break;
      case 'land': thud(0.16, 0.25, 300); break;
      case 'lane': whoosh(0.14, 0.12, 900, 2200); break;
      case 'throw': whoosh(0.3, 0.18, 600, 2600); break;
      // 入った: きらりん(続けるほど 高く)。ぴったりは もう一段
      case 'deliver': tone(1318 + Math.min(6, e.value ?? 1) * 80, 1976, 0.25, 'triangle', 0.09, 0.45); tone(1976, 2637, 0.3, 'sine', 0.06, 0.52); break;
      case 'perfect': tone(1568, 2349, 0.25, 'triangle', 0.1, 0.45); tone(2093, 3136, 0.3, 'triangle', 0.08, 0.52); tone(3136, 3951, 0.35, 'sine', 0.06, 0.6); break;
      case 'miss': thud(0.18, 0.3, 500, 0.45); tone(300, 160, 0.2, 'square', 0.04, 0.45); break;
      case 'hit': audio.sfx('hit'); thud(0.4, 0.35, 500); break;
      case 'clear': audio.stopMusic(); audio.jingle('clear'); break;
      case 'fail': audio.stopMusic(); audio.jingle('fail'); break;
      case 'end': audio.stopMusic(); audio.jingle(run.stars() > 0 ? 'clear' : 'fail'); break;
    }
  };

  // ---- 画面の表示 ----
  const elCoins = q('coins'), elGold = q('gold'), elPrem = q('prem'), elHearts = q('hearts'), elFill = q('fill'), elMark = q('mark');
  const elSpeed = q('speed'), elScore = q('score'), elGifts = q('gifts'), elCombo = q('combo'), elAlert = q('alert'), elToast = q('toast'), elPop = q('pop');
  const elStart = q('start'), elResult = q('result');
  const elLeft = q('left'), elRight = q('right'), elJump = q('jump'), elThrow = q('throw');
  let toastTimer = 0;
  const toast = (msg: string, ms = 2400) => {
    elToast.textContent = msg; elToast.classList.add('on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => elToast.classList.remove('on'), ms);
  };
  const pop = (msg: string, miss = false) => {
    elPop.textContent = msg; elPop.classList.toggle('miss', miss);
    elPop.classList.remove('on'); void elPop.offsetWidth; elPop.classList.add('on');
  };
  /** 先を見て、今やることを大きく出す(ジャンプ・レーン) */
  const alertText = (): [string, string] => {
    if (run.phase !== 'running') return ['', ''];
    const s = run.s, v = run.v;
    const row = course.rows.find(r => r.s + BAL.rowHalf > s && r.s - s < v * 1.1 + 6 && !run.hitIds.has(r.id));
    if (!row) return ['', ''];
    if (row.kind === 'log' || row.kind === 'crack') return [row.s - s < v * 0.7 ? 'ジャンプ！' : (row.kind === 'log' ? '丸太！ ジャンプで こえよう' : '氷の割れ目！ ジャンプ'), 'jump'];
    const free = [0, 1, 2].filter(x => !row.lanes.includes(x));
    if (free.includes(run.lane)) return ['', ''];
    const near = free.reduce((a, b) => (Math.abs(a - run.lane) <= Math.abs(b - run.lane) ? a : b));
    return [near < run.lane ? '◀ 左へ！' : '右へ！ ▶', row.s - s < v * 0.7 ? 'red' : 'yellow'];
  };
  const paintHud = () => {
    elCoins.textContent = String(run.silver);
    elGold.textContent = String(run.gold);
    elPrem.hidden = !run.premium;
    elHearts.textContent = '♥'.repeat(Math.max(0, run.lives)) + '♡'.repeat(Math.max(0, 3 - run.lives));
    const p = `${(run.progress * 100).toFixed(1)}%`;
    elFill.style.width = p; elMark.style.left = p;
    const kmh = Math.round(run.v * KMH);
    elSpeed.textContent = String(run.phase === 'ready' ? 0 : kmh);
    elSpeed.parentElement!.classList.toggle('fast', kmh >= 95);
    elScore.textContent = fmt(run.score);
    elGifts.textContent = `🎁 ${run.gifts} / ${run.housesPassed}`;
    elCombo.hidden = run.combo < 2;
    if (run.combo >= 2) elCombo.textContent = `つづけて ${run.combo}！ ×${Math.min(2, 1 + 0.1 * (run.combo - 1)).toFixed(1)}`;
    const [msg, tn] = alertText();
    if (elAlert.textContent !== msg) elAlert.textContent = msg;
    elAlert.dataset.tone = tn;
    elAlert.classList.toggle('on', msg !== '');
    elThrow.classList.toggle('ready', run.phase === 'running' && run.throwReady);
  };
  const paintStamina = () => {
    const st = wallet.stamina;
    const txt = `体力 ${st} / ${STAMINA_MAX}` + (st < STAMINA_FAIL ? `(回復まで ${waitText(wallet.waitToPlay)})` : '');
    for (const k of ['s-stamina', 'r-stamina']) { const e = q(k); e.textContent = txt; e.classList.toggle('low', st < STAMINA_FAIL); }
  };
  let resultTimer = 0;
  const showResult = () => {
    const stars = run.stars();
    // ゴールした、または 遠い面で ★1 以上(2000m まで)行けたら クリア。そうでなければ 失敗(体力が減る)
    const cleared = stars > 0;
    let newBest = false;
    const score = run.score, prevBest = loadBest(level.id);
    if (!recorded) {
      recorded = true;
      if (score > prevBest) { saveBest(level.id, score); newBest = prevBest > 0; }
      if (cleared) {
        progress.clear(level.id, run.t, false, stars);
        const got = clearRewards(wallet, level.id, { silver: run.silver, gold: run.gold, star3: stars === 3 });
        const prem = run.premium && wallet.takePremium(level.id);
        q('r-reward').textContent = `+${got.silver} シルバー` + (got.gold ? `　+${got.gold} ゴールド` : '') + (prem ? '　+1 プレミアム！' : '');
        q('r-reward').classList.remove('lose');
      }
    }
    if (!cleared && !charged) {
      charged = true; wallet.fail(); progress.fail(level.id); // 失敗: 体力が2減る(設計書 25-2)
      q('r-reward').textContent = `体力 −${STAMINA_FAIL}`;
      q('r-reward').classList.add('lose');
    }
    paintStamina();
    const goal = run.phase === 'cleared';
    q('r-title').textContent = goal ? `${level.goalName}に とうちゃく！` : far ? (cleared ? 'ここまで 走りぬいた！' : 'ざんねん…') : 'ざんねん… ハートが なくなった';
    q('r-tip').textContent = cleared ? (goal ? (run.hits === 0 ? 'ぶつからずに ゴール！ ボーナス +500' : '') : '') : level.end === 'goal' ? '丸太や氷の割れ目は ジャンプ。山は ◀ ▶ で よけよう' : `★は 2000m から。あと ${Math.max(0, 2000 - Math.floor(run.s))}m！`;
    q('r-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
    q('r-dist').textContent = `${fmt(run.s)} m`;
    q('r-gifts').textContent = `${run.gifts} / ${far ? run.housesPassed : run.totalHouses}` + (run.perfects ? `（ぴったり ${run.perfects}）` : '');
    q('r-max').textContent = `${Math.round(run.maxV * KMH)} km/h`;
    q('r-score').textContent = `${fmt(score)} てん${newBest ? '（ベスト！）' : ''}`;
    q('r-best').textContent = `${fmt(Math.max(score, prevBest))} てん`;
    const cont = q<HTMLButtonElement>('cont');
    cont.hidden = cleared || !saved;
    if (saved) cont.textContent = `${saved.name}から つづける`;
    const next = q<HTMLAnchorElement>('next');
    next.hidden = !cleared || !nextLevel;
    if (nextLevel) { next.href = `/sled/?level=${nextLevel.id}`; next.textContent = `次の面へ（${xmasLabel(nextLevel.id)}）▶`; }
    elResult.classList.toggle('fail', !cleared);
    elResult.classList.add('on');
  };

  const begin = (from: Snapshot | null = null) => {
    if (!wallet.canPlay()) {
      paintStamina();
      toast(`体力が たりません(回復まで ${waitText(wallet.waitToPlay)})`, 3000);
      return;
    }
    charged = false; recorded = false; continued = !!from;
    q('r-reward').textContent = '';
    audio.ensure(); ac = audio.ctx;
    startWind();
    audio.stopMusic(0); audio.startMusic(CART_BGM);
    window.clearTimeout(resultTimer);
    run = new SledRun(course);
    if (from) run.restore(from.s, from);
    else { saved = null; hinted = new Set(); }
    view.collected = run.collected;
    nextJingle = run.s + 8;
    releaseAll();
    if (!from) progress.attempt(level.id);
    elStart.classList.remove('on'); elResult.classList.remove('on');
    paintHud();
    run.start();
    toast(from ? `${from.name}から 再スタート！` : level.intro, 3200);
  };

  const paintSound = () => {
    for (const k of ['snd-s', 'snd-r']) {
      const b = q<HTMLButtonElement>(k);
      b.textContent = audio.enabled ? '♪ 音 ON' : '♪ 音 OFF';
      b.setAttribute('aria-pressed', String(audio.enabled));
    }
  };
  const toggleSound = () => { audio.setEnabled(!audio.enabled); paintSound(); };
  q('snd-s').addEventListener('click', toggleSound);
  q('snd-r').addEventListener('click', toggleSound);
  paintSound();
  q('go').addEventListener('click', () => begin());
  q('retry').addEventListener('click', () => begin());
  q('cont').addEventListener('click', () => begin(saved));

  // ---- 入力 ----
  const keyMap: Record<string, keyof Input> = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    Space: 'jump', KeyW: 'jump',
    ArrowUp: 'throw', KeyZ: 'throw', KeyX: 'throw', ArrowDown: 'throw', KeyS: 'throw', Enter: 'throw',
  };
  const btnEl: Record<keyof Input, HTMLElement> = { left: elLeft, right: elRight, jump: elJump, throw: elThrow };
  const setHold = (k: keyof Input, on: boolean) => { input[k] = on; btnEl[k].classList.toggle('down', on); };
  const releaseAll = () => { for (const k of Object.keys(input) as (keyof Input)[]) setHold(k, false); };
  const capture = (el: HTMLElement, ev: PointerEvent) => { try { el.setPointerCapture(ev.pointerId); } catch { /* そのまま */ } };
  for (const k of Object.keys(btnEl) as (keyof Input)[]) {
    const el = btnEl[k];
    el.addEventListener('pointerdown', ev => { ev.preventDefault(); capture(el, ev); setHold(k, true); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, () => setHold(k, false));
  }
  const kd = (ev: KeyboardEvent) => { const k = keyMap[ev.code]; if (k) { ev.preventDefault(); setHold(k, true); } };
  const ku = (ev: KeyboardEvent) => { const k = keyMap[ev.code]; if (k) setHold(k, false); };
  window.addEventListener('keydown', kd);
  window.addEventListener('keyup', ku);
  const onHidden = () => { releaseAll(); if (document.hidden) audio.suspend(); else audio.resume(); };
  window.addEventListener('blur', onHidden);
  document.addEventListener('visibilitychange', onHidden);
  const noMenu = (e: Event) => e.preventDefault();
  root.addEventListener('contextmenu', noMenu);

  /** はじめて出あうものに、一言(種類ごとに1回)。 */
  let hinted = new Set<string>();
  const hint = (key: string, msg: string, ms = 3000) => { if (!hinted.has(key)) { hinted.add(key); toast(msg, ms); } };
  const hints = () => {
    const s = run.s, look = run.v * 2 + 20;
    if (s > level.narrow - 60 && s < level.narrow) hint('open', 'もうすぐ 道が ひろがる！ ◀ ▶ で レーンを かえよう', 3600);
    const h = course.houses.find(x => x.s > s && x.s - s < look && !run.thrown.has(x.id));
    if (h) hint('house', '家だ！ 煙突が 光ったら 🎁 を 投げよう', 3600);
    const o = course.rows.find(x => x.s > s && x.s - s < look + 20);
    if (o?.kind === 'snowman') hint('snowman', '雪だるま！ ◀ ▶ で よけるか、ジャンプ', 3200);
    else if (o?.kind === 'pile') hint('pile', 'プレゼントの山は 高くて こえられない！ よけよう', 3400);
    else if (o?.kind === 'log') hint('log', '丸太は ジャンプで こえよう', 3000);
    else if (o?.kind === 'crack') hint('crack', '氷の割れ目！ ジャンプで こえよう', 3000);
    if (course.iceAt(s + 20)) hint('ice', '氷の道だ！ どんどん 速くなるよ', 3200);
  };

  // ---- ループ ----
  let raf = 0, last = performance.now(), acc = 0, prevPhase = run.phase, nextJingle = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now; acc += dt;
    while (acc >= STEP) { run.step(STEP, input); acc -= STEP; }
    for (const e of run.drainEvents()) {
      sound(e);
      switch (e.kind) {
        case 'hit': view.bump(0.55); toast(run.lives > 0 ? 'ぶつかった！ 速さが 落ちた' : 'ぶつかった…', 1600); break;
        case 'deliver': view.throwGift(run, e.id!, true, false); pop(`入った！ +${Math.round(BAL.giftPts * Math.min(2, 1 + 0.1 * ((e.value ?? 1) - 1)))}`); break;
        case 'perfect': view.throwGift(run, e.id!, true, true); pop(`ぴったり！ +${Math.round(BAL.perfectPts * Math.min(2, 1 + 0.1 * ((e.value ?? 1) - 1)))}`); break;
        case 'miss': view.throwGift(run, e.id!, false, false); pop(run.combo === 0 ? 'おしい！ 外れた' : '外れた', true); break;
        case 'gold': toast('ゴールドコイン！', 1300); break;
        case 'premium': view.bump(0.15); toast('◆ プレミアムコイン！！ ゴールまで もちかえろう', 2800); break;
        case 'clear': toast(`${level.goalName}に とうちゃく！`, 4000); break;
        case 'coin': elCoins.classList.remove('ks-pop'); void elCoins.offsetWidth; elCoins.classList.add('ks-pop'); break;
      }
    }
    const running = run.phase === 'running';
    if (running) {
      hints();
      // チェックポイント(ゴールのある面)
      if (cpAt > 0 && run.s >= cpAt && (!saved || saved.s < cpAt) && !run.air) {
        saved = { s: cpAt, name: '半分の ところ', giftPts: run.giftPts, gifts: run.gifts, perfects: run.perfects, silver: run.silver, gold: run.gold, premium: run.premium, collected: new Set(run.collected), thrown: [...run.thrown] };
        audio.sfx('checkpoint');
        toast('チェックポイント！ ここから やり直せるよ', 2400);
      }
      // 鈴(走った距離で鳴らす。速いほど 間が みじかい)
      if (run.s >= nextJingle) { nextJingle = run.s + 9; jingle(0.03 + Math.min(1, run.v / 39) * 0.03); }
    }
    if (wind) {
      const moving = (running || run.phase === 'cleared') && run.v > 0.5, k = Math.min(1, run.v / 39);
      wind.gain.gain.setTargetAtTime(moving ? k * k * 0.22 + 0.02 : 0, ac!.currentTime, 0.06);
      wind.filter.frequency.setTargetAtTime(500 + k * 1700, ac!.currentTime, 0.1);
    }
    if (run.phase !== prevPhase) {
      prevPhase = run.phase;
      if (run.phase === 'cleared' || run.phase === 'failed' || run.phase === 'ended') resultTimer = window.setTimeout(showResult, run.phase === 'cleared' ? 2800 : 1500);
    }
    paintHud();
    view.render(run, dt);
  };
  paintHud();
  paintStamina();
  raf = requestAnimationFrame(frame);

  // 動作確認用(開発中の自動テストから状態を読む)
  (window as unknown as { __sled?: unknown }).__sled = { get run() { return run; }, course, input, level, view, audio };

  return () => {
    // 走っている途中でページを離れたら、失敗と同じく体力が減る(設計書 25-2)
    if (run.phase === 'running' && !charged) { charged = true; wallet.fail(); progress.quit(level.id); }
    void continued;
    cancelAnimationFrame(raf);
    window.clearTimeout(toastTimer); window.clearTimeout(resultTimer);
    window.removeEventListener('keydown', kd);
    window.removeEventListener('keyup', ku);
    window.removeEventListener('blur', onHidden);
    document.removeEventListener('visibilitychange', onHidden);
    root.removeEventListener('contextmenu', noMenu);
    delete (window as unknown as { __sled?: unknown }).__sled;
    if (wind) { try { wind.src.stop(); } catch { /* 止まっていたら何もしない */ } }
    audio.close();
    view.dispose();
  };
}
