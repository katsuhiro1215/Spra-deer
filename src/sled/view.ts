// クリスマス限定「鹿ソリ 大滑走」(設計書 43章)の描画(three.js)。夜の雪の道・3レーン・家・障害物・ソリ・鹿・Spra。
// 走りのルールは sim.ts。ここは、その結果を絵にするだけ。まっすぐな道なので、道は z のマイナス方向(距離 s のところが z = -s)。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { readBuddy, runFramePath } from '../friends.ts';
import { HOUSE_X, LANE_W, type Course, type House, type SledRun } from './sim.ts';

const ASSET = '/assets';
const ROAD_W = LANE_W * 3 + 1.4; // 道の幅(3レーン + 両がわの肩)
const FOG = 0x2a3f78, SKY_TOP = 0x07123a, SKY_HORIZON = 0x2b4384;
const WALLS = [0xd9534f, 0x4f8fd9, 0xe5b84a, 0x58b068];
const BULBS = [0xff4d4d, 0xffd23a, 0x4db8ff, 0x7dff8a, 0xff8ad8, 0xffffff];
/** 木の数と、手前から奥までの長さ(m) */
const TREES = 130, TREE_SPAN = 340;
const SNOW = 260, SNOW_SPAN = 70;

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
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const mod = (a: number, n: number) => ((a % n) + n) % n;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function softDot(): THREE.CanvasTexture {
  return canvasTex(64, 64, g => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.5)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  });
}
function starTex(): THREE.CanvasTexture {
  return canvasTex(128, 128, g => {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,240,170,0.95)'); grd.addColorStop(0.4, 'rgba(255,220,110,0.35)'); grd.addColorStop(1, 'rgba(255,220,110,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#fff3b0'; g.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 14 : 30, a = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.closePath(); g.fill();
  });
}
function loadTex(url: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** 形に色をつける(まとめて1つの形にするため、色は頂点に持たせる) */
function tint(geo: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.getAttribute('position').count, c = new THREE.Color(color), arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

type HouseObj = { g: THREE.Group; ring: THREE.Sprite; win: THREE.MeshBasicMaterial; done: boolean; house: House };
type Gift = { m: THREE.Mesh; t: number; from: THREE.Vector3; to: THREE.Vector3; ok: boolean; perfect: boolean; houseId: number; live: boolean };

export class SledView {
  private host: HTMLElement;
  private course: Course;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.3, 700);
  private ro: ResizeObserver;
  private disposables: { dispose(): void }[] = [];
  private ground!: THREE.Mesh;
  private stars!: THREE.Points;
  private moon!: THREE.Sprite;
  private sled = new THREE.Group();
  private sledBody = new THREE.Group();
  private spra!: THREE.Mesh; private deer!: THREE.Mesh;
  private deerTex: THREE.Texture[] = [];
  private shadow!: THREE.Mesh;
  private lamp = new THREE.PointLight(0xffc46b, 9, 16, 1.6);
  private houses = new Map<number, HouseObj>();
  private treeMesh!: THREE.InstancedMesh;
  private treeData: { x: number; p: number; k: number }[] = [];
  private snow!: THREE.Points; private snowData: { x: number; y: number; p: number; ph: number }[] = [];
  private coinMeshes: Record<'silver' | 'gold' | 'premium', THREE.InstancedMesh> = {} as never;
  private coinsBy: Record<'silver' | 'gold' | 'premium', { id: number; s: number; lane: number }[]> = { silver: [], gold: [], premium: [] };
  private gifts: Gift[] = [];
  private burst!: THREE.Points; private burstData: { life: number; v: THREE.Vector3 }[] = [];
  private spray!: THREE.Points; private sprayData: { life: number; v: THREE.Vector3 }[] = [];
  private obstacleObj: { s: number; g: THREE.Object3D }[] = [];
  private shake = 0;
  private time = 0;
  /** 画面に出している走った距離(終わったあとは、すこし すべってから止まる) */
  private shownS = 0; private coastV = 0;
  private tmp = new THREE.Object3D();
  private aspect = 1;

  constructor(host: HTMLElement, course: Course) {
    this.host = host; this.course = course;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.domElement.className = 'ks-canvas';
    host.appendChild(this.renderer.domElement);
    this.scene.fog = new THREE.Fog(FOG, 70, 380);
    this.buildSky();
    this.scene.add(new THREE.HemisphereLight(0xa8bff0, 0x3a4664, 1.35));
    const moonLight = new THREE.DirectionalLight(0xb4c8ff, 1.5); moonLight.position.set(-30, 60, 20); this.scene.add(moonLight);
    this.buildRoad();
    this.buildHouses();
    this.buildObstacles();
    this.buildCoins();
    this.buildTrees();
    this.buildGoal();
    this.buildSled();
    this.buildEffects();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }

  private mat<T extends THREE.Material>(m: T): T { this.disposables.push(m); return m; }
  private geo<T extends THREE.BufferGeometry>(g: T): T { this.disposables.push(g); return g; }

  // ---- 夜空 ----
  private buildSky(): void {
    const bg = canvasTex(4, 256, g => {
      const grd = g.createLinearGradient(0, 0, 0, 256);
      grd.addColorStop(0, '#' + SKY_TOP.toString(16).padStart(6, '0')); grd.addColorStop(0.65, '#' + SKY_HORIZON.toString(16).padStart(6, '0')); grd.addColorStop(1, '#' + FOG.toString(16));
      g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
    });
    this.scene.background = bg; this.disposables.push(bg);
    const rnd = mulberry(5), n = 600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, e = 0.12 + rnd() * 1.2, r = 600;
      pos[i * 3] = Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const sg = this.geo(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, this.mat(new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.9, depthWrite: false })));
    this.stars.frustumCulled = false; this.scene.add(this.stars);
    const moonTex = canvasTex(128, 128, g => {
      const grd = g.createRadialGradient(64, 64, 10, 64, 64, 64);
      grd.addColorStop(0, 'rgba(235,242,255,0.55)'); grd.addColorStop(1, 'rgba(235,242,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#eef3ff'; g.beginPath(); g.arc(64, 64, 24, 0, Math.PI * 2); g.fill();
    });
    this.disposables.push(moonTex);
    this.moon = new THREE.Sprite(this.mat(new THREE.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false, toneMapped: false })));
    this.moon.scale.setScalar(150); this.scene.add(this.moon);
  }

  // ---- 道 ----
  private buildRoad(): void {
    const c = this.course, L = c.end + 400, mid = -(c.end - 200) / 2 + 0;
    const snow = this.mat(new THREE.MeshLambertMaterial({ color: 0xdfe8f5 }));
    this.ground = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(500, 700).rotateX(-Math.PI / 2)), snow);
    this.ground.position.y = -0.12; this.scene.add(this.ground);
    // 道(雪のしいた 道)
    const road = this.mat(new THREE.MeshLambertMaterial({ color: 0xeaf1fb }));
    const rd = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(ROAD_W, L).rotateX(-Math.PI / 2)), road);
    rd.position.set(0, 0, mid); this.scene.add(rd);
    // レーンの境の線(点線)
    const dash = canvasTex(8, 64, g => { g.clearRect(0, 0, 8, 64); g.fillStyle = 'rgba(120,150,200,0.85)'; g.fillRect(2, 8, 4, 28); }, true);
    dash.repeat.set(1, L / 8); this.disposables.push(dash);
    const dashMat = this.mat(new THREE.MeshBasicMaterial({ map: dash, transparent: true, fog: true }));
    for (const x of [-LANE_W / 2, LANE_W / 2]) {
      const m = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(0.22, L).rotateX(-Math.PI / 2)), dashMat);
      m.position.set(x, 0.012, mid); this.scene.add(m);
    }
    // 道のはしの 雪の土手
    const bank = this.mat(new THREE.MeshLambertMaterial({ color: 0xf4f8ff }));
    for (const side of [-1, 1]) {
      const b = new THREE.Mesh(this.geo(new THREE.BoxGeometry(1, 0.7, L)), bank);
      b.position.set(side * (ROAD_W / 2 + 0.5), 0.2, mid); this.scene.add(b);
    }
    // 氷の区間(青く光る)
    const ice = this.mat(new THREE.MeshStandardMaterial({ color: 0x9fd4ff, emissive: 0x2a6fb0, emissiveIntensity: 0.7, roughness: 0.12, metalness: 0.15 }));
    for (const [a, b] of c.level.ice) {
      const m = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(ROAD_W - 1, b - a).rotateX(-Math.PI / 2)), ice);
      m.position.set(0, 0.02, -(a + b) / 2); this.scene.add(m);
    }
    // はじめの 1レーンだけの道: 左右のレーンを 雪の山でふさぐ。終わりに 門
    const n = c.level.narrow;
    if (n > 0) {
      for (const side of [-1, 1]) {
        const w = this.geo(new THREE.BoxGeometry(LANE_W * 1.2 + 0.2, 1.1, n + 40));
        const m = new THREE.Mesh(w, bank); m.position.set(side * (LANE_W * 1.15 + 0.35), 0.5, -(n - 40) / 2 + 0); this.scene.add(m);
      }
      this.gate(n, 0xffd23a, true);
    }
  }
  /** 横木のついた 門(道がひろがる所・ゴール) */
  private gate(s: number, color: number, star: boolean): void {
    const post = this.mat(new THREE.MeshLambertMaterial({ color: 0x5a3d2b }));
    const beam = this.mat(new THREE.MeshLambertMaterial({ color: 0xc81e2a }));
    const glow = this.mat(new THREE.MeshBasicMaterial({ color: color, toneMapped: false }));
    const g = new THREE.Group();
    for (const side of [-1, 1]) { const p = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.5, 6, 0.5)), post); p.position.set(side * (ROAD_W / 2 + 0.3), 3, 0); g.add(p); }
    const b = new THREE.Mesh(this.geo(new THREE.BoxGeometry(ROAD_W + 1.6, 0.8, 0.5)), beam); b.position.y = 6; g.add(b);
    for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.16, 8, 6)), glow); l.position.set(-ROAD_W / 2 + (i * ROAD_W) / 8, 5.5, 0.1); g.add(l); }
    if (star) { const sp = new THREE.Sprite(this.mat(new THREE.SpriteMaterial({ map: starTex(), color: 0xffe066, transparent: true, depthWrite: false, toneMapped: false, fog: false }))); sp.position.y = 7.6; sp.scale.setScalar(3); g.add(sp); }
    g.position.z = -s; this.scene.add(g);
  }

  // ---- 家 ----
  private buildHouses(): void {
    const box = this.geo(new THREE.BoxGeometry(1, 1, 1));
    const roofGeo = this.geo(new THREE.ConeGeometry(4.3, 2.4, 4).rotateY(Math.PI / 4));
    const capGeo = this.geo(new THREE.ConeGeometry(3.7, 2.0, 4).rotateY(Math.PI / 4));
    const roofMat = this.mat(new THREE.MeshLambertMaterial({ color: 0x7a4636 }));
    const capMat = this.mat(new THREE.MeshLambertMaterial({ color: 0xf4f8ff }));
    const brick = this.mat(new THREE.MeshLambertMaterial({ color: 0x9a5a48 }));
    const door = this.mat(new THREE.MeshLambertMaterial({ color: 0x5a3d2b }));
    const wallMats = WALLS.map(c => this.mat(new THREE.MeshLambertMaterial({ color: c })));
    const ringTex = canvasTex(128, 128, g => {
      const grd = g.createRadialGradient(64, 64, 20, 64, 64, 62);
      grd.addColorStop(0, 'rgba(255,215,90,0)'); grd.addColorStop(0.6, 'rgba(255,215,90,0.9)'); grd.addColorStop(1, 'rgba(255,215,90,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    });
    this.disposables.push(ringTex);
    for (const h of this.course.houses) {
      const g = new THREE.Group();
      const wall = new THREE.Mesh(box, wallMats[h.id % WALLS.length]); wall.scale.set(4.0, 3.0, 4.0); wall.position.y = 1.5; g.add(wall);
      const roof = new THREE.Mesh(roofGeo, roofMat); roof.position.y = 3.0 + 1.2; g.add(roof);
      const cap = new THREE.Mesh(capGeo, capMat); cap.position.y = 3.0 + 1.45; g.add(cap);
      const chim = new THREE.Mesh(box, brick); chim.scale.set(0.9, 1.7, 0.9); chim.position.set(1.0, 4.3, 0); g.add(chim);
      const chimTop = new THREE.Mesh(box, capMat); chimTop.scale.set(1.0, 0.18, 1.0); chimTop.position.set(1.0, 5.2, 0); g.add(chimTop);
      const win = this.mat(new THREE.MeshBasicMaterial({ color: 0xcf9a3a, toneMapped: false }));
      for (const z of [-1.3, 1.3]) { const w = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(1.1, 1.1)), win); w.position.set(2.02, 1.8, z); w.rotation.y = Math.PI / 2; g.add(w); }
      const dr = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(1, 1.9)), door); dr.position.set(2.02, 0.95, 0); dr.rotation.y = Math.PI / 2; g.add(dr);
      const ring = new THREE.Sprite(this.mat(new THREE.SpriteMaterial({ map: ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })));
      ring.position.set(1.0, 6.4, 0); ring.scale.setScalar(2.4); g.add(ring);
      g.position.set(h.side * HOUSE_X, 0, -h.s);
      g.rotation.y = h.side === -1 ? 0 : Math.PI; // 窓とドアを 道へ向ける
      this.scene.add(g);
      this.houses.set(h.id, { g, ring, win, done: false, house: h });
    }
  }

  // ---- 障害物 ----
  private buildObstacles(): void {
    const white = this.mat(new THREE.MeshLambertMaterial({ color: 0xf6f9ff }));
    const orange = this.mat(new THREE.MeshLambertMaterial({ color: 0xff8a2a }));
    const dark = this.mat(new THREE.MeshLambertMaterial({ color: 0x23304a }));
    const red = this.mat(new THREE.MeshLambertMaterial({ color: 0xc81e2a }));
    const green = this.mat(new THREE.MeshLambertMaterial({ color: 0x2f8f4a }));
    const gold = this.mat(new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.3, metalness: 0.7 }));
    const bark = this.mat(new THREE.MeshLambertMaterial({ color: 0xa6764a, emissive: 0x2a1a0c }));
    const iceBlue = this.mat(new THREE.MeshBasicMaterial({ color: 0x6fd0ff, toneMapped: false }));
    const abyss = this.mat(new THREE.MeshBasicMaterial({ color: 0x0a1230 }));
    const sph = (r: number) => this.geo(new THREE.SphereGeometry(r, 14, 10));
    const box = this.geo(new THREE.BoxGeometry(1, 1, 1));
    const stripeTex = canvasTex(64, 64, g => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#d8242f'; g.fillRect(0, i * 8, 64, 8); } }, true);
    this.disposables.push(stripeTex);
    const stripe = this.mat(new THREE.MeshBasicMaterial({ map: stripeTex, fog: true }));
    for (const r of this.course.rows) {
      const g = new THREE.Group();
      if (r.kind === 'snowman') {
        for (const ln of r.lanes) {
          const sm = new THREE.Group();
          const b1 = new THREE.Mesh(sph(0.95), white); b1.position.y = 0.95;
          const b2 = new THREE.Mesh(sph(0.68), white); b2.position.y = 2.25;
          const b3 = new THREE.Mesh(sph(0.46), white); b3.position.y = 3.2;
          const nose = new THREE.Mesh(this.geo(new THREE.ConeGeometry(0.1, 0.55, 8).rotateX(Math.PI / 2)), orange); nose.position.set(0, 3.2, 0.5);
          const hat = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.34, 0.34, 0.5, 10)), dark); hat.position.y = 3.8;
          sm.add(b1, b2, b3, nose, hat); sm.position.set((ln - 1) * LANE_W, 0, 0); g.add(sm);
        }
      } else if (r.kind === 'pile') {
        for (const ln of r.lanes) {
          const p = new THREE.Group();
          for (const [mt, w, h, d, x, y, z, ry] of [[red, 2.1, 1.3, 1.9, -0.1, 0.65, 0, 0.1], [green, 1.5, 1.1, 1.5, 0.3, 1.85, 0.1, -0.25], [gold, 1.0, 0.8, 1.0, -0.2, 2.8, 0, 0.5]] as const) {
            const b = new THREE.Mesh(box, mt); b.scale.set(w, h, d); b.position.set(x, y, z); b.rotation.y = ry; p.add(b);
            const rib = new THREE.Mesh(box, white); rib.scale.set(w * 0.16, h * 1.02, d * 1.04); rib.position.set(x, y, z); rib.rotation.y = ry; p.add(rib);
          }
          p.position.set((ln - 1) * LANE_W, 0, 0); g.add(p);
        }
      } else if (r.kind === 'log') {
        const log = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.5, 0.5, ROAD_W - 0.4, 14).rotateZ(Math.PI / 2)), bark); log.position.y = 0.5; g.add(log);
        const cap = new THREE.Mesh(box, white); cap.scale.set(ROAD_W - 0.8, 0.22, 0.7); cap.position.y = 1.0; g.add(cap);
      } else {
        const hole = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(ROAD_W - 1.4, 2.1).rotateX(-Math.PI / 2)), abyss); hole.position.y = 0.04; g.add(hole);
        for (const dz of [-1.1, 1.1]) { const e = new THREE.Mesh(box, iceBlue); e.scale.set(ROAD_W - 1.4, 0.08, 0.1); e.position.set(0, 0.06, dz); g.add(e); }
      }
      // ジャンプで こえる列の 手前に、赤白の しま
      if (r.kind === 'log' || r.kind === 'crack') {
        const st = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(ROAD_W - 1, 3).rotateX(-Math.PI / 2)), stripe); st.position.set(0, 0.03, 6); g.add(st);
      }
      g.position.z = -r.s; this.scene.add(g);
      this.obstacleObj.push({ s: r.s, g });
    }
  }

  // ---- コイン ----
  private buildCoins(): void {
    const mats = {
      silver: this.mat(new THREE.MeshStandardMaterial({ color: 0xdfe6ee, emissive: 0x7a8aa0, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.8 })),
      gold: this.mat(new THREE.MeshStandardMaterial({ color: 0xffc83a, emissive: 0xb07a00, emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.8 })),
      premium: this.mat(new THREE.MeshStandardMaterial({ color: 0xc56bff, emissive: 0x7a2fd0, emissiveIntensity: 1.0, roughness: 0.25, metalness: 0.6 })),
    };
    const geos = { silver: this.geo(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 16).rotateX(Math.PI / 2)), gold: this.geo(new THREE.CylinderGeometry(0.6, 0.6, 0.14, 16).rotateX(Math.PI / 2)), premium: this.geo(new THREE.OctahedronGeometry(0.75)) };
    for (const k of this.course.coins) this.coinsBy[k.kind].push({ id: k.id, s: k.s, lane: k.lane });
    for (const kind of ['silver', 'gold', 'premium'] as const) {
      const m = new THREE.InstancedMesh(geos[kind], mats[kind], Math.max(1, this.coinsBy[kind].length));
      m.count = 0; m.frustumCulled = false; this.scene.add(m); this.coinMeshes[kind] = m;
    }
  }

  // ---- 木・雪 ----
  private buildTrees(): void {
    const rnd = mulberry(77);
    // 木1本: 三段の もみの木 + 雪 + 電飾の玉(まとめて 1つの形)
    const parts: THREE.BufferGeometry[] = [];
    const layers: [number, number, number][] = [[2.3, 2.6, 1.6], [1.8, 2.4, 3.0], [1.3, 2.2, 4.3]];
    parts.push(tint(new THREE.CylinderGeometry(0.3, 0.4, 1.2, 8).translate(0, 0.6, 0), 0x5a3d2b));
    for (const [r, h, y] of layers) {
      parts.push(tint(new THREE.ConeGeometry(r, h, 9).translate(0, y, 0), 0x1f4a34));
      parts.push(tint(new THREE.ConeGeometry(r * 0.78, h * 0.6, 9).translate(0, y + h * 0.3, 0), 0xe8f0fa));
    }
    for (let i = 0; i < 11; i++) {
      const a = rnd() * Math.PI * 2, li = Math.floor(rnd() * 3), [r, , y] = layers[li], rr = r * (0.55 + rnd() * 0.3);
      parts.push(tint(new THREE.SphereGeometry(0.13, 6, 5).translate(Math.cos(a) * rr, y - 0.5 + rnd() * 0.5, Math.sin(a) * rr), BULBS[i % BULBS.length]));
    }
    const treeGeo = this.geo(mergeGeometries(parts)!);
    parts.forEach(p => p.dispose());
    this.treeMesh = new THREE.InstancedMesh(treeGeo, this.mat(new THREE.MeshLambertMaterial({ vertexColors: true })), TREES);
    this.treeMesh.frustumCulled = false; this.scene.add(this.treeMesh);
    for (let i = 0; i < TREES; i++) {
      const side = i % 2 ? 1 : -1;
      this.treeData.push({ x: side * (ROAD_W / 2 + 3.5 + rnd() * 26) * (rnd() < 0.25 ? 1 : 1), p: rnd() * TREE_SPAN, k: 1.4 + rnd() * 1.8 });
    }
    // 雪(降る)
    const sp = new Float32Array(SNOW * 3);
    for (let i = 0; i < SNOW; i++) this.snowData.push({ x: (rnd() - 0.5) * 36, y: rnd() * 12, p: rnd() * SNOW_SPAN, ph: rnd() * 6.28 });
    const sg = this.geo(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const dot = softDot(); this.disposables.push(dot);
    this.snow = new THREE.Points(sg, this.mat(new THREE.PointsMaterial({ size: 0.32, map: dot, color: 0xf4f8ff, transparent: true, depthWrite: false, opacity: 0.9 })));
    this.snow.frustumCulled = false; this.scene.add(this.snow);
  }

  // ---- ゴール ----
  private buildGoal(): void {
    const c = this.course, s = c.level.length;
    this.gate(s, 0xff4d4d, false);
    // ゴールの先: 星のついた 大きなツリー
    const tree = new THREE.Group();
    const green = this.mat(new THREE.MeshLambertMaterial({ color: 0x1f6a44 })), snow = this.mat(new THREE.MeshLambertMaterial({ color: 0xeaf2fb }));
    for (const [r, h, y] of [[7, 8, 4], [5.6, 7.5, 9], [4, 7, 14], [2.6, 6, 18.5]] as const) {
      const a = new THREE.Mesh(this.geo(new THREE.ConeGeometry(r, h, 12)), green); a.position.y = y; tree.add(a);
      const b = new THREE.Mesh(this.geo(new THREE.ConeGeometry(r * 0.75, h * 0.55, 12)), snow); b.position.y = y + h * 0.28; tree.add(b);
    }
    const bulbs = BULBS.map(col => this.mat(new THREE.MeshBasicMaterial({ color: col, toneMapped: false })));
    const rnd = mulberry(9);
    for (let i = 0; i < 70; i++) {
      const y = 2 + rnd() * 19, r = (1 - y / 22) * 6.4 + 0.2, a = rnd() * Math.PI * 2;
      const l = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.22, 6, 5)), bulbs[i % bulbs.length]); l.position.set(Math.cos(a) * r, y, Math.sin(a) * r); tree.add(l);
    }
    const star = new THREE.Sprite(this.mat(new THREE.SpriteMaterial({ map: starTex(), color: 0xffe066, transparent: true, depthWrite: false, toneMapped: false, fog: false })));
    star.position.y = 23.5; star.scale.setScalar(9); tree.add(star);
    tree.position.set(0, 0, -(s + 38)); this.scene.add(tree);
  }

  // ---- ソリ・鹿・Spra ----
  private buildSled(): void {
    const red = this.mat(new THREE.MeshStandardMaterial({ color: 0xc81e2a, roughness: 0.42, metalness: 0.1 }));
    const gold = this.mat(new THREE.MeshStandardMaterial({ color: 0xf2c14e, roughness: 0.3, metalness: 0.85 }));
    const wood = this.mat(new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.8 }));
    const box = this.geo(new THREE.BoxGeometry(1, 1, 1));
    const Y = 0.16, body = this.sledBody;
    const part = (mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, rx = 0) => {
      const m = new THREE.Mesh(box, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.rotation.x = rx; body.add(m); return m;
    };
    for (const side of [-1, 1]) {
      part(gold, 0.07, 0.06, 2.1, side * 0.56, Y + 0.05, 0.1);
      part(gold, 0.07, 0.06, 0.5, side * 0.56, Y + 0.22, -1.1, 0.75);
      part(gold, 0.07, 0.06, 0.3, side * 0.56, Y + 0.46, -1.3, 1.6);
      for (const z of [-0.6, 0.15, 0.85]) part(gold, 0.05, 0.3, 0.05, side * 0.52, Y + 0.2, z);
      part(wood, 0.08, 0.08, 3.1, side * 0.56, Y + 0.78, -2.45, -0.03); // ながえ
    }
    part(red, 1.2, 0.34, 1.8, 0, Y + 0.5, 0.05);
    part(wood, 1.08, 0.04, 1.6, 0, Y + 0.68, 0.1);
    part(red, 1.2, 0.6, 0.14, 0, Y + 0.82, -0.86, -0.45);
    part(red, 1.2, 0.36, 0.3, 0, Y + 1.12, -1.02, -1.1);
    part(red, 1.2, 0.72, 0.14, 0, Y + 0.95, 0.92, 0.18);
    for (const side of [-1, 1]) { part(red, 0.1, 0.5, 1.8, side * 0.6, Y + 0.8, 0.05); part(gold, 0.13, 0.06, 1.86, side * 0.62, Y + 1.06, 0.05); }
    part(gold, 1.26, 0.06, 0.16, 0, Y + 1.32, 0.98, 0.18);
    part(wood, 1.2, 0.08, 0.08, 0, Y + 0.82, -3.95);
    // プレゼントの袋(うしろ)
    const sack = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.55, 12, 10)), this.mat(new THREE.MeshLambertMaterial({ color: 0xb8322f })));
    sack.scale.set(1, 0.85, 1); sack.position.set(0.1, Y + 1.0, 0.55); body.add(sack);
    // Spra(後ろ姿)と 鹿(後ろ姿で駆ける4コマ)
    const plane = this.geo(new THREE.PlaneGeometry(1, 1));
    const spraTex = loadTex(`${ASSET}/spru-walk/up_0.png`);
    const spraMat = this.mat(new THREE.MeshBasicMaterial({ map: spraTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, toneMapped: false }));
    this.spra = new THREE.Mesh(plane, spraMat); this.spra.scale.set(0.78, 1.56, 1); this.spra.position.set(0, Y + 1.15, -0.1); body.add(this.spra);
    const buddy = readBuddy();
    for (let i = 0; i < 4; i++) this.deerTex.push(loadTex(runFramePath(buddy, i)));
    const deerMat = this.mat(new THREE.MeshBasicMaterial({ map: this.deerTex[0], transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, toneMapped: false }));
    this.deer = new THREE.Mesh(plane, deerMat); this.deer.scale.set(1.75, 2.5, 1); this.deer.position.set(0, 1.35, -3.6); body.add(this.deer);
    this.disposables.push(spraTex, ...this.deerTex);
    // ランタン(あかり)
    const glass = new THREE.Mesh(box, this.mat(new THREE.MeshBasicMaterial({ color: 0xffe2a0, toneMapped: false }))); glass.scale.set(0.2, 0.26, 0.2); glass.position.set(0.74, Y + 1.7, 0.9); body.add(glass);
    this.lamp.position.set(0.7, 2.6, -1.5); this.sled.add(this.lamp);
    this.sled.add(body); this.scene.add(this.sled);
    // 足もとの影
    const dot = softDot(); this.disposables.push(dot);
    this.shadow = new THREE.Mesh(plane, this.mat(new THREE.MeshBasicMaterial({ map: dot, color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false })));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.scale.set(2.6, 4.2, 1); this.shadow.position.y = 0.05; this.scene.add(this.shadow);
  }

  // ---- 投げたプレゼント・きらきら・雪けむり ----
  private buildEffects(): void {
    const colors = [0xd8242f, 0x2f8f4a, 0xf2c14e, 0x4f8fd9];
    const box = this.geo(new THREE.BoxGeometry(0.7, 0.55, 0.7));
    const ribbon = this.mat(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const haloTex = softDot(); this.disposables.push(haloTex);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(box, this.mat(new THREE.MeshLambertMaterial({ color: colors[i % colors.length] })));
      const r = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.14, 0.58, 0.72)), ribbon); m.add(r);
      const halo = new THREE.Sprite(this.mat(new THREE.SpriteMaterial({ map: haloTex, color: 0xffd86a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false })));
      halo.scale.setScalar(2.4); m.add(halo);
      m.scale.setScalar(1.5);
      m.visible = false; this.scene.add(m);
      this.gifts.push({ m, t: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), ok: false, perfect: false, houseId: 0, live: false });
    }
    const dot = softDot(); this.disposables.push(dot);
    const bn = 70, bg = this.geo(new THREE.BufferGeometry()); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bn * 3).fill(-9999), 3));
    this.burst = new THREE.Points(bg, this.mat(new THREE.PointsMaterial({ size: 0.7, map: dot, color: 0xffd86a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    this.burst.frustumCulled = false; this.scene.add(this.burst);
    for (let i = 0; i < bn; i++) this.burstData.push({ life: 0, v: new THREE.Vector3() });
    const pn = 40, pg = this.geo(new THREE.BufferGeometry()); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pn * 3).fill(-9999), 3));
    this.spray = new THREE.Points(pg, this.mat(new THREE.PointsMaterial({ size: 0.5, map: dot, color: 0xf4f8ff, transparent: true, depthWrite: false, opacity: 0.8 })));
    this.spray.frustumCulled = false; this.scene.add(this.spray);
    for (let i = 0; i < pn; i++) this.sprayData.push({ life: 0, v: new THREE.Vector3() });
  }

  /** 家へ投げた(ok=入った)。side は 家のがわ */
  throwGift(run: SledRun, houseId: number, ok: boolean, perfect: boolean): void {
    const g = this.gifts.find(x => !x.live); const h = this.houses.get(houseId);
    if (!g || !h) return;
    g.live = true; g.t = 0; g.ok = ok; g.perfect = perfect; g.houseId = houseId; g.m.visible = true;
    g.from.set(run.laneX, 1.9, -run.s - 0.5);
    const side = h.house.side;
    if (ok) g.to.set(side * (HOUSE_X - 1.0), 4.6, -h.house.s);
    else g.to.set(side * (HOUSE_X - 3.8), 0.3, -h.house.s + (Math.random() < 0.5 ? 3 : -3));
  }
  /** ぶつかった(画面のゆれ) */
  bump(a: number): void { this.shake = Math.max(this.shake, a); }

  private emit(pool: { life: number; v: THREE.Vector3 }[], pts: THREE.Points, n: number, at: THREE.Vector3, speed: number, life: number, up = 1): void {
    const pos = (pts.geometry.getAttribute('position') as THREE.BufferAttribute);
    let k = 0;
    for (let i = 0; i < pool.length && k < n; i++) {
      if (pool[i].life > 0) continue;
      pool[i].life = life * (0.6 + Math.random() * 0.4);
      pool[i].v.set((Math.random() - 0.5) * speed, (0.4 + Math.random()) * speed * up, (Math.random() - 0.5) * speed);
      pos.setXYZ(i, at.x, at.y, at.z); k++;
    }
  }
  private stepPool(pool: { life: number; v: THREE.Vector3 }[], pts: THREE.Points, dt: number, grav: number): void {
    const pos = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.life <= 0) continue;
      p.life -= dt; p.v.y -= grav * dt;
      if (p.life <= 0) { pos.setXYZ(i, -9999, -9999, -9999); continue; }
      pos.setXYZ(i, pos.getX(i) + p.v.x * dt, pos.getY(i) + p.v.y * dt, pos.getZ(i) + p.v.z * dt);
    }
    pos.needsUpdate = true;
  }

  private resize(): void {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.aspect = w / h;
    this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix();
  }

  render(run: SledRun, dt: number): void {
    this.time += dt;
    const running = run.phase === 'running' || run.phase === 'ready';
    if (running) { this.shownS = run.s; this.coastV = run.v; }
    else { this.coastV = Math.max(0, this.coastV - (run.phase === 'cleared' ? 6 : 14) * dt); this.shownS += this.coastV * dt; }
    const s = this.shownS, speed = clamp(run.v / 39, 0, 1);
    const portrait = this.aspect < 0.85;
    // ソリ: 横・ジャンプ・かたむき(横へ動くとき)・ぶつかったあとは ちかちか
    const tx = (run.lane - 1) * 2.6, lean = clamp((tx - run.laneX) * 0.07, -0.18, 0.18);
    this.sled.position.set(run.laneX, run.height, -s);
    this.sledBody.rotation.z = -lean; this.sledBody.rotation.x = run.air ? clamp(run.vy * 0.012, -0.1, 0.1) : 0;
    this.sled.visible = run.safeT <= 0 || run.safeT > 2 || Math.floor(this.time * 14) % 2 === 0;
    this.shadow.position.set(run.laneX, 0.05, -s - 1.2); (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.4 / (1 + run.height * 0.6);
    const fr = Math.floor(this.time * (5 + speed * 7)) % 4;
    (this.deer.material as THREE.MeshBasicMaterial).map = this.deerTex[fr];
    this.deer.position.y = 1.35 + Math.abs(Math.sin(this.time * (5 + speed * 7) * 1.5)) * 0.12;
    // カメラ: うしろ上から。速いほど 視野が広く・すこし 引く
    const back = (portrait ? 11.5 : 8) + speed * 1.4, up = (portrait ? 5.6 : 3.9) - speed * 0.5;
    const fov = (portrait ? 80 : 62) + speed * 10;
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sh = this.shake, jx = (Math.random() - 0.5) * sh * 0.5, jy = (Math.random() - 0.5) * sh * 0.4;
    this.camera.position.set(run.laneX * 0.55 + jx, up + run.height * 0.35 + jy, -s + back);
    this.camera.lookAt(run.laneX * 0.4, 1.2 + run.height * 0.2, -s - 15);
    // 空(カメラに ついてくる)と 地面
    this.stars.position.copy(this.camera.position);
    this.moon.position.set(this.camera.position.x - 150, 150, this.camera.position.z - 420);
    this.ground.position.z = -s - 150;
    // 夜の 光(ソリのあかり)
    this.lamp.intensity = 8 + Math.sin(this.time * 9) * 0.6;
    this.updateTrees(s);
    this.updateSnow(s);
    this.updateCoins(s);
    this.updateHouses(run);
    this.updateGifts(dt);
    // 雪けむり(走っている間、ソリのうしろへ)
    if (running && !run.air && Math.random() < 0.6 + speed) {
      this.emit(this.sprayData, this.spray, 1, this.tmp.position.set(run.laneX + (Math.random() - 0.5) * 0.8, 0.25, -s + 1.2), 1.6, 0.7);
    }
    this.stepPool(this.sprayData, this.spray, dt, 2);
    this.stepPool(this.burstData, this.burst, dt, 3);
    this.renderer.render(this.scene, this.camera);
  }

  private updateTrees(s: number): void {
    const m = this.tmp;
    for (let i = 0; i < TREES; i++) {
      const t = this.treeData[i];
      const ahead = mod(t.p - s, TREE_SPAN) - 30; // 手前 30m から 奥 310m
      m.position.set(t.x, 0, -(s + ahead)); m.rotation.set(0, 0, 0); m.scale.setScalar(t.k); m.updateMatrix();
      this.treeMesh.setMatrixAt(i, m.matrix);
    }
    this.treeMesh.instanceMatrix.needsUpdate = true;
  }
  private updateSnow(s: number): void {
    const pos = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute, cx = this.camera.position.x;
    for (let i = 0; i < SNOW; i++) {
      const d = this.snowData[i], ahead = mod(d.p - s, SNOW_SPAN) - 14;
      const fall = mod(d.y - this.time * 1.6, 12);
      pos.setXYZ(i, cx + d.x + Math.sin(this.time * 0.8 + d.ph) * 0.6, fall, -(s + ahead));
    }
    pos.needsUpdate = true;
  }
  private updateCoins(s: number): void {
    const m = this.tmp;
    for (const kind of ['silver', 'gold', 'premium'] as const) {
      const list = this.coinsBy[kind], mesh = this.coinMeshes[kind];
      let n = 0;
      for (const k of list) {
        if (k.s < s - 8 || k.s > s + 220 || this.collected.has(k.id)) continue;
        m.position.set((k.lane - 1) * 2.6, kind === 'premium' ? 1.4 : 1.0 + Math.sin(this.time * 3 + k.s) * 0.1, -k.s);
        m.rotation.set(0, this.time * 3 + k.s, 0); m.scale.setScalar(1); m.updateMatrix();
        mesh.setMatrixAt(n++, m.matrix);
      }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    }
  }
  /** 取ったコイン(game.ts が 毎フレーム 渡す) */
  collected: Set<number> = new Set();

  private updateHouses(run: SledRun): void {
    for (const h of this.houses.values()) {
      const dz = h.house.s - run.s;
      h.g.visible = dz > -60 && dz < 340;
      if (!h.g.visible) continue;
      const aim = h.house.id === run.aimId && !h.done;
      const pulse = 0.75 + Math.sin(this.time * 6) * 0.25;
      h.ring.visible = !h.done && dz < 200;
      h.ring.scale.setScalar(aim ? (run.throwReady ? 4.2 : 3.0) * pulse + 0.4 : 2.4);
      (h.ring.material as THREE.SpriteMaterial).opacity = aim ? 1 : 0.55;
      (h.ring.material as THREE.SpriteMaterial).color.setHex(aim && run.throwReady ? 0xfff2a0 : 0xffc43a);
    }
  }
  private updateGifts(dt: number): void {
    for (const g of this.gifts) {
      if (!g.live) continue;
      g.t += dt / 0.5;
      const k = Math.min(1, g.t), p = g.m.position;
      p.lerpVectors(g.from, g.to, k); p.y += Math.sin(k * Math.PI) * (g.ok ? 1.3 : 1.6);
      g.m.rotation.x += dt * 9; g.m.rotation.z += dt * 6;
      if (g.t >= 1) {
        g.live = false; g.m.visible = false;
        const h = this.houses.get(g.houseId);
        if (h && g.ok) {
          h.done = true; h.win.color.setHex(0xffe9a0); h.ring.visible = false;
          this.emit(this.burstData, this.burst, g.perfect ? 40 : 22, this.tmp.position.copy(g.to), g.perfect ? 9 : 6, 0.9);
        }
      }
    }
  }

  dispose(): void {
    this.ro.disconnect();
    for (const d of this.disposables) d.dispose();
    this.treeMesh.dispose(); for (const m of Object.values(this.coinMeshes)) m.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
