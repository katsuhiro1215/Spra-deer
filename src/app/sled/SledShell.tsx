'use client';

import { useEffect, useRef, useState } from 'react';
import { Loading } from '../Loading';
import '../run/run.css';
import '../cart/cart.css';
import './sled.css';

// クリスマス限定「鹿ソリ 大滑走」(設計書 43章)の画面の土台。見た目の共通部分は、3D走り(run.css)・トロッコ(cart.css)と同じものを使う
export function SledShell() {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    // three.js はブラウザ側でだけ読み込む。面は /sled/?level=xmas-1 のように指定する(無ければ xmas-1)
    Promise.all([import('../../sled/game.ts'), import('../../sled/levels.ts')]).then(([game, levels]) => {
      if (cancelled || !ref.current) return;
      const level = levels.sledById(new URLSearchParams(window.location.search).get('level') ?? 'xmas-1') ?? levels.SLED_LEVELS[0];
      // クリスマス限定は 12月だけ(設計書 43章)
      if (!levels.xmasOpen(new Date())) { location.replace('/#worlds'); return; }
      stop = game.startSled(ref.current, level);
      setReady(true);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  return (
    <>
      <Loading done={ready} />
      <div className="ks-root ct-root sl-root" ref={ref}>
        <div className="ks-frame">
          <div className="ks-stage" data-ks="stage" />

          <div className="ks-hud">
            <div className="ks-hud-top">
              <div className="ks-chip">
                <span className="ks-coin-icon" />
                <b data-ks="coins">0</b>
                <span className="ks-coin-icon gold" />
                <b data-ks="gold">0</b>
                <span className="ks-prem" data-ks="prem" hidden>
                  ◆
                </span>
              </div>
              <div className="ks-chip ks-level">
                <small data-ks="lv-id" />
                <span data-ks="lv-title" />
              </div>
              <div className="ks-chip ks-hearts" data-ks="hearts">♥♥♥</div>
            </div>
            <div className="ks-progress">
              <div className="ks-progress-bar">
                <div className="ks-progress-fill" data-ks="fill" />
                <span className="ks-progress-mark" data-ks="mark" />
              </div>
              <span className="ks-progress-goal" data-ks="lv-goal" />
            </div>
            <div className="ct-speed">
              <b data-ks="speed">0</b>
              <small>km/h</small>
            </div>
            <div className="sl-score">
              <b data-ks="score">0</b>
              <small>てん</small>
              <span data-ks="gifts">🎁 0 / 0</span>
              <i data-ks="combo" hidden />
            </div>
            <div className="ct-alert" data-ks="alert" />
            <div className="ks-toast ct-toast" data-ks="toast" />
            <div className="sl-pop" data-ks="pop" aria-live="polite" />
          </div>

          <div className="sl-controls">
            <div className="sl-lane">
              <button type="button" className="sl-btn sl-arrow" data-ks="left" aria-label="左のレーンへ">
                ◀
              </button>
              <button type="button" className="sl-btn sl-arrow" data-ks="right" aria-label="右のレーンへ">
                ▶
              </button>
            </div>
            <div className="sl-act">
              <button type="button" className="sl-btn sl-jump" data-ks="jump" aria-label="ジャンプ">
                ジャンプ
              </button>
              <button type="button" className="sl-btn sl-throw" data-ks="throw" aria-label="プレゼントを投げる">
                <span>🎁</span>
                <b>投げる</b>
              </button>
            </div>
          </div>

          <div className="ks-overlay on" data-ks="start">
            <div className="ks-card">
              <p className="ks-badge">🎄 クリスマス限定 鹿ソリ 大滑走</p>
              <h1 data-ks="s-title" />
              <p className="ks-lead" data-ks="s-lead" />
              <p className="ks-prem-note" data-ks="s-prem" />
              <ul className="ks-how">
                <li>
                  <b>◀ ▶</b> レーンを かえて、じゃまものを よける(← →)
                </li>
                <li>
                  <b>ジャンプ</b> 丸太・氷の割れ目を こえる(スペース)
                </li>
                <li>
                  <b>🎁 投げる</b> 家の すこし 手前で 煙突へ！ 光ったら いま(↑ / Z)
                </li>
              </ul>
              <p className="ks-stamina" data-ks="s-stamina" />
              <button type="button" className="ks-sound" data-ks="snd-s" aria-pressed="true">
                ♪ 音 ON
              </button>
              <button type="button" className="ks-btn" data-ks="go">
                はじめる
              </button>
              <a className="ks-link" href="/#world-20">
                ← 面えらびへ
              </a>
            </div>
          </div>

          <div className="ks-overlay" data-ks="result">
            <div className="ks-card">
              <h2 data-ks="r-title" />
              <p className="ct-tip" data-ks="r-tip" />
              <p className="ks-stars" data-ks="r-stars" />
              <p className="ks-reward" data-ks="r-reward" />
              <dl className="ks-stats">
                <div><dt>走った きょり</dt><dd data-ks="r-dist" /></div>
                <div><dt>プレゼント</dt><dd data-ks="r-gifts" /></div>
                <div><dt>さいこう速度</dt><dd data-ks="r-max" /></div>
                <div><dt>てんすう</dt><dd className="sl-total" data-ks="r-score" /></div>
                <div><dt>ベスト</dt><dd data-ks="r-best" /></div>
              </dl>
              <a className="ks-btn ks-btn-next" data-ks="next" href="/sled/" hidden>
                次の面へ
              </a>
              <button type="button" className="ks-btn" data-ks="cont" hidden>
                途中から つづける
              </button>
              <p className="ks-stamina" data-ks="r-stamina" />
              <button type="button" className="ks-sound" data-ks="snd-r" aria-pressed="true">
                ♪ 音 ON
              </button>
              <button type="button" className="ks-btn ks-btn-sub" data-ks="retry">
                もういちど
              </button>
              <a className="ks-link" href="/#world-20">
                ← 面えらびへ
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
