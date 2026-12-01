// Карта саду на PixiJS (WebGL): уся намальована карта саду, яку гравець тягне
// мишкою чи пальцем і наближає коліщатком або щипком.
//
// Карта — це 12 намальованих зон, які скрипт art/build_map.py зібрав в одну
// картинку й порізав на плитки (дві якості: для телефона й великого екрана).
// Він же знайшов на малюнках ділянки й записав їхні місця в map-layout.ts.
//
// Шари світу (знизу вгору):
//   ground  — прев'ю карти, плитки й зарості на ділянках
//   plants  — відновлені рослини
//   fx      — частинки й метелики
//   shadows — тіні від хмар, що пропливають над садом
//   cover   — пухкі хмари над закритими зонами
//   ui      — таблички, підписи, цінники й області дотику

import {
  Application,
  Assets,
  Container,
  Ellipse,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  Texture,
  type FederatedPointerEvent,
} from "pixi.js";
import type { GardenSpot } from "../data/types.ts";
import { MAP } from "./map-layout.ts";
import { Tweens, ease, lerp } from "./tween.ts";

const ZONE_W = MAP.zoneWidth;
const ZONE_H = MAP.zoneHeight;

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

/** Де лежать малюнки карти (frontend/public/garden). */
const asset = (path: string) => `${import.meta.env.BASE_URL}garden/${path}`;

/** Відновлені ділянки, для яких уже є намальований об'єкт (решта — емодзі). */
const PLANT_ART = new Set<string>(MAP.objects);
const OVERGROWN = ["overgrown-1", "overgrown-2"];

const loadObject = (name: string) =>
  Assets.load<Texture>({ src: asset(`objects/${name}.webp`), data: { autoGenerateMipmaps: true } });

/** Зони, з яких хмари вже розійшлися на очах у гравця. */
const REVEALED_KEY = "pygarden-revealed-zones";

function loadRevealed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(REVEALED_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function saveRevealed(ids: Set<string>) {
  try {
    localStorage.setItem(REVEALED_KEY, JSON.stringify([...ids]));
  } catch {
    // Немає сховища (приватний режим) — хмари просто розійдуться ще раз
  }
}

export type ZoneInfo = {
  id: string;
  /** Номер розділу, з 1. */
  number: number;
  name: string;
  emoji: string;
  open: boolean;
  spots: GardenSpot[];
};

export type SceneOptions = {
  zones: ZoneInfo[];
  unlocked: readonly string[];
  balance: number;
  /** З якої зони почати (камера одразу над нею). */
  focusId: string;
  /** Гравець торкнувся зарослої ділянки відкритої зони. */
  onSelect: (spot: GardenSpot) => void;
  /** Гравець торкнувся закритої зони. */
  onLockedZone: (zoneId: string) => void;
  /** Посередині екрана тепер інша зона. */
  onFocus: (zoneId: string) => void;
  /** Ділянку щойно відновили — точка на екрані, куди летять зірочки. */
  onSpend?: (spot: GardenSpot, point: { x: number; y: number }) => void;
};

type ZoneView = {
  info: ZoneInfo;
  x: number;
  y: number;
  plots: Record<string, readonly number[]>;
  cover: CloudCover | null;
  spots: SpotView[];
};

type CloudCover = {
  view: Container;
  veil: Sprite;
  puffs: { sprite: Sprite; x: number; y: number; phase: number; scale: number }[];
  sign: Container;
};

type SpotView = {
  spot: GardenSpot;
  zone: ZoneView;
  baseX: number;
  baseY: number;
  hit: Container;
  bushHolder: Container;
  bushWiggle: Container;
  glow: Graphics;
  badge: Container;
  plantHolder: Container;
  plantSway: Container;
  label: Container;
  unlocked: boolean;
  affordable: boolean;
  busy: boolean;
  phase: number;
};

type Particle = {
  view: Container;
  vx: number;
  vy: number;
  vr: number;
  gravity: number;
  drag: number;
  life: number;
  age: number;
  flip?: number;
  baseScale: number;
  grow?: number;
};

type Butterfly = {
  view: Sprite;
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  phase: number;
};

type Tile = { sprite: Sprite | null; url: string; level: "low" | "high"; seen: number };

/** Однакові «випадкові» числа щоразу — хмари лежать так само. */
function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Пухка хмара, як намальована: спершу суцільний силует із кругів, потім
 * світло зверху й блакитна тінь знизу, і все трохи розмите — без кілець.
 */
function cloudTexture(): Texture {
  const W = 640;
  const H = 400;
  const random = seeded(5);
  // Клуби: великі посередині, менші по краях, нижній край пласкіший
  const puffs: [number, number, number][] = [
    [320, 220, 130], [200, 245, 100], [445, 240, 105], [255, 160, 95], [385, 150, 100],
    [110, 275, 70], [535, 275, 72], [320, 120, 70],
  ];
  for (let i = 0; i < 10; i++) {
    const a = random() * Math.PI;
    puffs.push([320 + Math.cos(a) * 200 * random(), 230 - Math.sin(a) * 90, 40 + random() * 40]);
  }
  const shape = document.createElement("canvas");
  shape.width = W;
  shape.height = H;
  const s = shape.getContext("2d")!;
  s.fillStyle = "#fff";
  for (const [x, y, r] of puffs) {
    s.beginPath();
    s.arc(x, Math.min(y, 300 - r * 0.35), r, 0, Math.PI * 2);
    s.fill();
  }
  // Світло й тінь лише всередині силуету
  s.globalCompositeOperation = "source-atop";
  const light = s.createLinearGradient(0, 40, 0, 340);
  light.addColorStop(0, "#ffffff");
  light.addColorStop(0.6, "#f7f9fd");
  light.addColorStop(0.85, "#e3e9f5");
  light.addColorStop(1, "#cdd7ec");
  s.fillStyle = light;
  s.fillRect(0, 0, W, H);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  g.filter = "blur(9px)";
  g.drawImage(shape, 0, 0);
  return Texture.from(canvas);
}

/** Біла імла з м'якими краями — під хмарами, щоб зону було ледь видно. */
function veilTexture(): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext("2d")!;
  const glow = g.createRadialGradient(128, 128, 30, 128, 128, 128);
  glow.addColorStop(0, "rgba(240, 244, 252, 1)");
  glow.addColorStop(0.65, "rgba(236, 241, 250, 0.9)");
  glow.addColorStop(1, "rgba(236, 241, 250, 0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, 256, 256);
  return Texture.from(canvas);
}

export class GardenScene {
  private app: Application;
  private tweens: Tweens;
  private world = new Container();
  private ground = new Container();
  private tilesLow = new Container();
  private tilesHigh = new Container();
  private overgrowth = new Container();
  private plants = new Container();
  private fx = new Container();
  private cover = new Container();
  private ui = new Container();
  private shadows = new Container();
  private zones: ZoneView[] = [];
  private spots = new Map<string, SpotView>();
  private particles = new Set<Particle>();
  private butterflies: Butterfly[] = [];
  private textures = new Map<string, Texture>();
  private tiles = new Map<string, Tile>();
  private worldW = MAP.width;
  private worldH = MAP.height;
  private time = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragDistance = 0;
  private velocity = { x: 0, y: 0 };
  private lastMove = 0;
  private focusedId = "";
  private revealed = loadRevealed();
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private labelFont = getComputedStyle(document.body).fontFamily;
  private destroyed = false;
  private options: SceneOptions;

  private constructor(app: Application, options: SceneOptions) {
    this.app = app;
    this.options = options;
    this.tweens = new Tweens(app.ticker);
  }

  static async create(host: HTMLElement, options: SceneOptions): Promise<GardenScene> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: 0x4d7a34, // як кущі на краю карти
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    host.appendChild(app.canvas);
    // Чекаємо лише зарості й уже відновлені ділянки, щоб вони не з'являлись порожніми;
    // решту об'єктів відкритих зон довантажує addSpot у фоні
    const ready = options.unlocked.filter((id) => PLANT_ART.has(id));
    await Promise.all([...OVERGROWN, ...ready].map(loadObject));
    const scene = new GardenScene(app, options);
    scene.build();
    return scene;
  }

  // ---------- Побудова ----------

  private build() {
    const { app } = this;
    this.plants.sortableChildren = true;
    this.ground.addChild(this.tilesLow, this.tilesHigh, this.overgrowth);
    this.world.addChild(this.ground, this.plants, this.fx, this.shadows, this.cover, this.ui);
    app.stage.addChild(this.world);
    void this.loadPreview();

    // Перша зона відкрита одразу — хмари над нею не потрібні
    const first = this.options.zones[0];
    if (first) this.revealed.add(first.id);

    this.options.zones.forEach((info, index) => {
      const layout = MAP.zones[index]!;
      this.zones.push({
        info,
        x: layout.x,
        y: layout.y,
        plots: layout.spots as Record<string, readonly number[]>,
        cover: null,
        spots: [],
      });
    });

    const unlocked = new Set(this.options.unlocked);
    for (const zone of this.zones) {
      for (const spot of zone.info.spots) this.addSpot(zone, spot, unlocked.has(spot.id));
      // Хмари: над закритою зоною, а над щойно відкритою — доки гравець її не побачить
      if (!zone.info.open || !this.revealed.has(zone.info.id)) this.addCover(zone);
    }
    this.refreshAffordable(this.options.balance);
    this.drawShadows();
    for (let i = 0; i < this.butterflyCount(); i++) this.addButterfly();

    this.setupInput();
    app.renderer.on("resize", () => {
      this.fit();
      this.checkFocus();
    });
    this.fit(true);
    this.focusZone(this.options.focusId, false);
    this.updateTiles();
    app.ticker.add((ticker) => this.tick(ticker.deltaMS));
  }

  private object(name: string): Sprite {
    return new Sprite(Assets.get<Texture>(asset(`objects/${name}.webp`)));
  }

  private emojiTexture(emoji: string, size: number): Texture {
    const key = `${emoji}@${size}`;
    let texture = this.textures.get(key);
    if (!texture) {
      const text = new Text({ text: emoji, style: { fontFamily: EMOJI_FONT, fontSize: size } });
      // Запас роздільності, щоб при наближенні емодзі не розмивались
      texture = this.app.renderer.generateTexture({ target: text, resolution: 2.5 });
      text.destroy();
      this.textures.set(key, texture);
    }
    return texture;
  }

  private emoji(emoji: string, size: number, anchorY = 0.5): Sprite {
    const sprite = new Sprite(this.emojiTexture(emoji, size));
    sprite.anchor.set(0.5, anchorY);
    return sprite;
  }

  private zoneCenter(zone: ZoneView) {
    return { x: zone.x + ZONE_W / 2, y: zone.y + ZONE_H / 2 };
  }

  // ---------- Малюнок карти ----------

  /** Розмита маленька карта — видно одразу, поки вантажаться чіткі плитки. */
  private async loadPreview() {
    const texture = await Assets.load<Texture>(asset("preview.webp"));
    if (this.destroyed) return;
    const preview = new Sprite(texture);
    preview.setSize(this.worldW, this.worldH);
    this.ground.addChildAt(preview, 0);
  }

  /** Вантажимо лише плитки, які зараз на екрані; на телефоні чи здалеку — менші. */
  private updateTiles() {
    const scale = this.world.scale.x * this.app.renderer.resolution;
    const levels: ("low" | "high")[] = scale > 0.6 ? ["low", "high"] : ["low"];
    const topLeft = this.world.toLocal({ x: 0, y: 0 });
    const bottomRight = this.world.toLocal({ x: this.app.screen.width, y: this.app.screen.height });
    const now = this.time;

    for (const level of levels) {
      const info = MAP.levels[level];
      const size = MAP.tile / info.scale; // скільки карти покриває одна плитка
      const c0 = Math.max(0, Math.floor((topLeft.x - 100) / size));
      const c1 = Math.min(info.columns - 1, Math.floor((bottomRight.x + 100) / size));
      const r0 = Math.max(0, Math.floor((topLeft.y - 100) / size));
      const r1 = Math.min(info.rows - 1, Math.floor((bottomRight.y + 100) / size));
      for (let row = r0; row <= r1; row++) {
        for (let column = c0; column <= c1; column++) {
          const url = asset(`${level}/${column}-${row}.webp`);
          const known = this.tiles.get(url);
          if (known) {
            known.seen = now;
            continue;
          }
          const tile: Tile = { sprite: null, url, level, seen: now };
          this.tiles.set(url, tile);
          void Assets.load<Texture>({ src: url, data: { autoGenerateMipmaps: true } }).then((texture) => {
            if (this.destroyed || this.tiles.get(url) !== tile) return;
            const sprite = new Sprite(texture);
            sprite.position.set(column * size, row * size);
            // Трохи більше за плитку — між сусідніми не просвічує тонка лінія
            sprite.setSize(texture.width / info.scale + 1.5, texture.height / info.scale + 1.5);
            tile.sprite = sprite;
            (level === "low" ? this.tilesLow : this.tilesHigh).addChild(sprite);
          });
        }
      }
    }

    // Чіткі плитки, яких давно не видно, звільняють пам'ять (важливо для телефонів)
    const high = [...this.tiles.values()].filter((t) => t.level === "high" && t.sprite);
    if (high.length > 12) {
      high.sort((a, b) => a.seen - b.seen);
      for (const tile of high.slice(0, high.length - 12)) {
        if (tile.seen === now) break;
        tile.sprite?.destroy();
        this.tiles.delete(tile.url);
        void Assets.unload(tile.url);
      }
    }
  }

  /** Тіні від хмар, що повільно пропливають над садом. */
  private drawShadows() {
    const random = seeded(3);
    for (let i = 0; i < 9; i++) {
      const cloud = new Graphics();
      cloud.ellipse(0, 0, 260, 120).fill({ color: 0x14301a, alpha: 0.06 });
      cloud.ellipse(170, 36, 190, 95).fill({ color: 0x14301a, alpha: 0.05 });
      cloud.ellipse(-150, 30, 170, 85).fill({ color: 0x14301a, alpha: 0.05 });
      cloud.position.set(random() * this.worldW, random() * this.worldH);
      this.shadows.addChild(cloud);
    }
  }

  // ---------- Хмари над закритими зонами ----------

  private addCover(zone: ZoneView) {
    const random = seeded(zone.info.number * 31);
    const view = new Container();
    const pad = 70;

    const veil = new Sprite(this.cachedTexture("veil", veilTexture));
    veil.position.set(zone.x - pad * 2, zone.y - pad * 2);
    veil.setSize(ZONE_W + pad * 4, ZONE_H + pad * 4);
    veil.alpha = 0.8;
    view.addChild(veil);

    // Хмарки сіткою з розкидом: густо, але зону під ними трохи видно
    const puffs: CloudCover["puffs"] = [];
    const texture = this.cachedTexture("cloud", cloudTexture);
    const columns = 4;
    const rows = 3;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const x = zone.x + pad + ((column + 0.5) / columns) * (ZONE_W - 2 * pad) + (random() - 0.5) * 140;
        const y = zone.y + pad + ((row + 0.5) / rows) * (ZONE_H - 2 * pad) + (random() - 0.5) * 100;
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5, 0.6);
        const scale = 0.95 + random() * 0.5;
        sprite.scale.set(scale * (random() < 0.5 ? -1 : 1), scale);
        sprite.position.set(x, y);
        sprite.alpha = 0.9 + random() * 0.1;
        view.addChild(sprite);
        puffs.push({ sprite, x, y, phase: random() * Math.PI * 2, scale });
      }
    }
    // Нижні хмарки поверх верхніх — як на справжньому небі
    view.sortableChildren = true;
    for (const puff of puffs) puff.sprite.zIndex = puff.y;
    veil.zIndex = -1;

    view.eventMode = "static";
    view.cursor = "pointer";
    view.hitArea = new Rectangle(zone.x, zone.y, ZONE_W, ZONE_H);
    view.on("pointertap", () => {
      if (this.dragDistance <= 10 && !zone.info.open) this.options.onLockedZone(zone.info.id);
    });
    this.cover.addChild(view);

    const sign = this.lockSign(zone);
    zone.cover = { view, veil, puffs, sign };
  }

  private cachedTexture(key: string, make: () => Texture) {
    let texture = this.textures.get(key);
    if (!texture) {
      texture = make();
      this.textures.set(key, texture);
    }
    return texture;
  }

  /** Дерев'яна табличка посеред хмар: назва зони й коли вона відкриється. */
  private lockSign(zone: ZoneView): Container {
    const { info } = zone;
    const sign = new Container();
    const board = new Graphics();
    const label = new Text({
      text: info.open ? `${info.emoji} ${info.name}` : `🔒 ${info.name}`,
      style: { fontFamily: this.labelFont, fontSize: 40, fontWeight: "800", fill: 0xfff6e0 },
      resolution: 2,
    });
    label.anchor.set(0.5);
    const w = label.width + 56;
    board.roundRect(-w / 2, -38, w, 76, 16).fill(0x7a5230);
    board.roundRect(-w / 2 + 6, -32, w - 12, 64, 12).fill(0x9a6b3f);
    sign.addChild(board, label);
    if (!info.open) {
      const hint = new Text({
        text: `після розділу ${info.number - 1}`,
        style: { fontFamily: this.labelFont, fontSize: 26, fontWeight: "700", fill: 0x1e2a23 },
        resolution: 2,
      });
      hint.anchor.set(0.5);
      hint.y = 66;
      const pill = new Graphics()
        .roundRect(-hint.width / 2 - 16, 46, hint.width + 32, 42, 21)
        .fill({ color: 0xffffff, alpha: 0.9 });
      sign.addChild(pill, hint);
    }
    const c = this.zoneCenter(zone);
    sign.position.set(c.x, c.y - 20);
    this.ui.addChild(sign);
    return sign;
  }

  /** Відкрилась нова зона: хмари розлітаються в боки й тануть. */
  private async revealZone(zone: ZoneView) {
    const cover = zone.cover;
    if (!cover) return;
    zone.cover = null;
    this.revealed.add(zone.info.id);
    saveRevealed(this.revealed);
    cover.view.eventMode = "none";

    if (this.reducedMotion) {
      cover.view.destroy({ children: true });
      cover.sign.destroy({ children: true });
      return;
    }
    await this.tweens.wait(500);
    if (this.destroyed) return;

    const c = this.zoneCenter(zone);
    const starts = cover.puffs.map((p) => {
      const angle = Math.atan2(p.y - c.y, p.x - c.x) + rand(-0.3, 0.3);
      return { ...p, dx: Math.cos(angle) * rand(500, 900), dy: Math.sin(angle) * rand(350, 650) };
    });
    void this.tweens.run(500, (k) => {
      cover.sign.alpha = 1 - k;
      cover.sign.scale.set(1 + k * 0.3);
    });
    this.sparkles(c.x, c.y, 14, 260);
    await this.tweens.run(
      1700,
      (k) => {
        for (const p of starts) {
          p.sprite.position.set(p.x + p.dx * k, p.y + p.dy * k);
          p.sprite.scale.set(Math.sign(p.sprite.scale.x) * p.scale * (1 + k * 0.5), p.scale * (1 + k * 0.5));
          p.sprite.alpha = 1 - k;
        }
        cover.veil.alpha = 0.8 * (1 - k);
      },
      { easing: ease.outCubic },
    );
    cover.view.destroy({ children: true });
    cover.sign.destroy({ children: true });
    for (let i = 0; i < 2; i++) this.addButterfly(c.x + rand(-200, 200), c.y + rand(-150, 150));
  }

  // ---------- Ділянки ----------

  private addSpot(zone: ZoneView, spot: GardenSpot, unlocked: boolean) {
    // [x, y, ширина, висота] землі на карті; якщо раптом немає — за відсотками
    const plot = zone.plots[spot.id] ?? [
      zone.x + (spot.x / 100) * ZONE_W,
      zone.y + (spot.y / 100) * ZONE_H,
      280,
      150,
    ];
    const [x = 0, y = 0, w = 280, h = 150] = plot;
    const open = zone.info.open;
    const big = spot.cost > 1;
    const bottom = y + h / 2;
    const baseY = y + h * 0.18; // куди «стає» рослина

    // Зарості на всю ділянку
    const bushHolder = new Container();
    bushHolder.position.set(x, bottom);
    const bushWiggle = new Container();
    bushHolder.addChild(bushWiggle);
    const glow = new Graphics()
      .ellipse(0, -h / 2, w * 0.62, h * 0.78)
      .stroke({ width: 8, color: 0xffe9a8 });
    glow.alpha = 0;
    bushWiggle.addChild(glow);
    const bush = this.object(OVERGROWN[(spot.id.length + Math.round(x)) % OVERGROWN.length]!);
    bush.anchor.set(0.5, 0.94);
    const bushScale = (w * 1.12) / bush.texture.width;
    bush.scale.set(bushScale * (Math.round(y) % 2 ? -1 : 1), bushScale);
    bushWiggle.addChild(bush);
    this.overgrowth.addChild(bushHolder);

    // Рослина: намальована, якщо вже є, або поки емодзі
    const plantHolder = new Container();
    plantHolder.position.set(x, baseY);
    plantHolder.zIndex = baseY;
    const plantSway = new Container();
    plantHolder.addChild(plantSway);
    if (PLANT_ART.has(spot.id) && open) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5, 0.9);
      plantSway.addChild(sprite);
      void loadObject(spot.id).then((texture) => {
        if (sprite.destroyed) return;
        sprite.texture = texture;
        // По ширині ділянки, але високі (ліхтар, змій) не вище ~1.7 висоти ділянки
        sprite.scale.set(
          Math.min((w * (big ? 0.95 : 0.8)) / texture.width, (h * (big ? 1.9 : 1.7)) / texture.height),
        );
      }, () => plantSway.addChild(this.emoji(spot.emoji, Math.round(w * (big ? 0.55 : 0.45)), 0.92)));
    } else {
      plantSway.addChild(this.emoji(spot.emoji, Math.round(w * (big ? 0.55 : 0.45)), 0.92));
    }
    const shadow = new Graphics().ellipse(0, 4, w * 0.3, h * 0.12).fill({ color: 0x000000, alpha: 0.18 });
    plantHolder.addChildAt(shadow, 0);
    this.plants.addChild(plantHolder);

    // Цінник — посеред заростей самої ділянки (під нею він налізав би на рослину
    // сусідньої ділянки нижче), підпис відновленої рослини — під ділянкою
    const badge = this.pill("", 0x1e2a23, 0xffffff);
    badge.position.set(x, y - h * 0.15);
    const label = this.pill(spot.name, 0xffffff, 0x1f5132);
    label.position.set(x, bottom + 24);
    this.ui.addChild(badge, label);

    const hit = new Container();
    hit.position.set(x, y - h * 0.15);
    hit.hitArea = new Ellipse(0, 0, w * 0.58, h * 0.95);
    hit.eventMode = open ? "static" : "none";
    hit.cursor = "pointer";
    this.ui.addChild(hit);

    const view: SpotView = {
      spot,
      zone,
      baseX: x,
      baseY,
      hit,
      bushHolder,
      bushWiggle,
      glow,
      badge,
      plantHolder,
      plantSway,
      label,
      unlocked,
      affordable: false,
      busy: false,
      phase: Math.random() * Math.PI * 2,
    };
    zone.spots.push(view);
    this.spots.set(spot.id, view);
    this.showState(view);

    hit.on("pointerover", () => this.hover(view, true));
    hit.on("pointerout", () => this.hover(view, false));
    hit.on("pointertap", () => {
      if (this.dragDistance > 10 || view.busy) return;
      if (view.unlocked) void this.jiggle(view);
      else {
        void this.squash(view.bushHolder);
        this.options.onSelect(spot);
      }
    });
  }

  private pill(text: string, background: number, color: number): Container {
    const pill = new Container();
    const bg = new Graphics();
    const label = new Text({
      text,
      style: { fontFamily: this.labelFont, fontSize: 24, fontWeight: "700", fill: color },
      resolution: 2.5,
    });
    label.anchor.set(0.5);
    pill.addChild(bg, label);
    this.setPill(pill, text, background, color);
    return pill;
  }

  private setPill(pill: Container, text: string, background: number, color: number) {
    const [bg, label] = pill.children as [Graphics, Text];
    label.text = text;
    label.style.fill = color;
    const w = label.width + 28;
    bg.clear()
      .roundRect(-w / 2, -19, w, 38, 19)
      .fill({ color: background, alpha: background === 0xffffff ? 0.92 : 0.85 });
  }

  private showState(view: SpotView) {
    const open = view.zone.info.open;
    view.bushHolder.visible = !view.unlocked;
    view.bushHolder.scale.set(1);
    view.badge.visible = !view.unlocked && open;
    view.plantHolder.visible = view.unlocked;
    view.plantHolder.scale.set(1);
    view.label.visible = view.unlocked && open; // над туманом закритої зони — без підписів
    view.label.scale.set(1);
  }

  private refreshAffordable(balance: number) {
    for (const view of this.spots.values()) {
      view.affordable = view.zone.info.open && !view.unlocked && balance >= view.spot.cost;
      if (view.unlocked) continue;
      const cost = `⭐ ${view.spot.cost}`;
      if (view.affordable) this.setPill(view.badge, cost, 0xf2b632, 0x1e2a23);
      else this.setPill(view.badge, `🔒 ${cost}`, 0x1e2a23, 0xffffff);
    }
  }

  private butterflyCount() {
    let open = 0;
    for (const view of this.spots.values()) if (view.unlocked) open++;
    return Math.min(14, Math.ceil(open / 2));
  }

  // ---------- Оновлення ззовні ----------

  update(unlocked: readonly string[], balance: number) {
    const set = new Set(unlocked);
    const fresh: SpotView[] = [];
    for (const view of this.spots.values()) {
      const now = set.has(view.spot.id);
      if (now === view.unlocked) continue;
      view.unlocked = now;
      if (now) fresh.push(view);
      else this.showState(view);
    }
    this.refreshAffordable(balance);
    for (const view of fresh) {
      this.options.onSpend?.(view.spot, this.clientPoint(view.baseX, view.baseY - 50));
      void this.playUnlock(view, this.reducedMotion ? 0 : 650);
    }
  }

  private clientPoint(x: number, y: number) {
    const rect = this.app.canvas.getBoundingClientRect();
    const point = this.world.toGlobal({ x, y });
    return { x: rect.left + point.x, y: rect.top + point.y };
  }

  // ---------- Анімації ділянок ----------

  private hover(view: SpotView, on: boolean) {
    if (view.busy || this.reducedMotion || this.pointers.size > 0) return;
    const target = view.unlocked ? view.plantSway : view.bushWiggle;
    const from = target.scale.x;
    const to = on ? 1.06 : 1;
    void this.tweens.run(220, (k) => target.scale.set(lerp(from, to, k)), { easing: ease.outBack });
  }

  private async squash(target: Container) {
    if (this.reducedMotion) return;
    await this.keyframes(target, [
      [0, 1, 1],
      [0.3, 1.1, 0.88],
      [0.65, 0.96, 1.05],
      [1, 1, 1],
    ], 320);
  }

  private async jiggle(view: SpotView) {
    if (this.reducedMotion) return;
    view.busy = true;
    this.sparkles(view.baseX, view.baseY - 80, 5, 70);
    await this.keyframes(view.plantHolder, [
      [0, 1, 1],
      [0.2, 1.18, 0.8],
      [0.45, 0.88, 1.16],
      [0.7, 1.05, 0.95],
      [1, 1, 1],
    ], 520);
    view.busy = false;
  }

  /** Анімація масштабу за ключовими кадрами [час 0..1, scaleX, scaleY]. */
  private keyframes(target: Container, frames: [number, number, number][], duration: number) {
    return this.tweens.run(
      duration,
      (t) => {
        let i = 0;
        while (i < frames.length - 2 && t > frames[i + 1]![0]) i++;
        const [t0, x0, y0] = frames[i]!;
        const [t1, x1, y1] = frames[i + 1]!;
        const k = ease.inOutSine(Math.min(1, Math.max(0, (t - t0) / (t1 - t0))));
        target.scale.set(lerp(x0, x1, k), lerp(y0, y1, k));
      },
      { easing: ease.linear },
    );
  }

  /** Головний момент: зарості розлітаються, рослина «вистрибує» з землі. */
  private async playUnlock(view: SpotView, delay: number) {
    view.busy = true;
    const { tweens } = this;
    if (delay) await tweens.wait(delay);
    if (this.destroyed) return;

    if (this.reducedMotion) {
      this.showState(view);
      view.busy = false;
      return;
    }

    const bush = view.bushWiggle;
    await tweens.run(
      380,
      (k) => {
        bush.rotation = Math.sin(k * 42) * 0.08 * (1 - k * 0.5);
        bush.x = Math.sin(k * 57) * 6;
      },
      { easing: ease.linear },
    );
    bush.rotation = 0;
    bush.x = 0;

    this.leafBurst(view.baseX, view.baseY - 40);
    this.dustPuff(view.baseX, view.baseY);
    const badge = view.badge;
    void tweens
      .run(200, (k) => {
        badge.alpha = 1 - k;
        badge.scale.set(1 - k * 0.5);
      })
      .then(() => {
        badge.visible = false;
        badge.alpha = 1;
        badge.scale.set(1);
      });
    await tweens.run(90, (k) => view.bushHolder.scale.set(lerp(1, 1.12, k)));
    await tweens.run(160, (k) => view.bushHolder.scale.set(lerp(1.12, 0, k)), {
      easing: ease.inCubic,
    });
    view.bushHolder.visible = false;

    view.plantHolder.visible = true;
    view.plantHolder.scale.set(0);
    this.sparkles(view.baseX, view.baseY - 70, 9, 120);
    await this.keyframes(view.plantHolder, [
      [0, 0, 0],
      [0.3, 1.3, 0.55],
      [0.55, 0.85, 1.2],
      [0.75, 1.07, 0.94],
      [1, 1, 1],
    ], 700);

    const label = view.label;
    label.visible = true;
    await tweens.run(320, (k) => label.scale.set(k), { easing: ease.outBack });

    if (this.butterflies.length < this.butterflyCount()) {
      this.addButterfly(view.baseX, view.baseY - 80);
    }
    view.busy = false;

    if (view.zone.spots.every((s) => s.unlocked)) this.celebrate(view.zone);
  }

  // ---------- Частинки ----------

  private addParticle(view: Container, p: Omit<Particle, "view" | "age" | "baseScale">) {
    this.fx.addChild(view);
    this.particles.add({ view, age: 0, baseScale: view.scale.x, ...p });
  }

  private leafBurst(x: number, y: number) {
    const kinds = ["🍃", "🍃", "🌿", "🍂"];
    for (let i = 0; i < 18; i++) {
      const leaf = this.emoji(kinds[i % kinds.length]!, 44);
      leaf.position.set(x + rand(-40, 40), y + rand(-20, 20));
      leaf.scale.set(rand(0.5, 1));
      leaf.rotation = rand(0, Math.PI * 2);
      const angle = rand(-Math.PI, 0);
      const speed = rand(280, 560);
      this.addParticle(leaf, {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        vr: rand(-8, 8),
        gravity: 900,
        drag: 1.6,
        life: rand(0.8, 1.3),
      });
    }
  }

  private dustPuff(x: number, y: number) {
    for (let i = 0; i < 9; i++) {
      const puff = new Graphics().circle(0, 0, 24).fill({ color: 0xe9dcc0, alpha: 0.8 });
      puff.position.set(x + rand(-60, 60), y + rand(-8, 8));
      puff.scale.set(rand(0.4, 0.8));
      this.addParticle(puff, {
        vx: rand(-90, 90),
        vy: rand(-60, -10),
        vr: 0,
        gravity: 0,
        drag: 2,
        life: rand(0.5, 0.8),
        grow: 1.6,
      });
    }
  }

  private sparkles(x: number, y: number, count: number, radius: number) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
      const star = this.emoji(i % 3 === 0 ? "⭐" : "✨", 36);
      star.position.set(x, y);
      star.scale.set(rand(0.5, 0.9));
      const speed = rand(radius * 1.5, radius * 2.6);
      this.addParticle(star, {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        vr: rand(-3, 3),
        gravity: 120,
        drag: 3,
        life: rand(0.7, 1.1),
      });
    }
  }

  /** Зону відновлено: конфеті з верхнього краю екрана над цією зоною. */
  private celebrate(zone: ZoneView) {
    if (this.reducedMotion) return;
    const colors = [0xf2b632, 0xe8a0b8, 0x7fc8f8, 0x86bd62, 0xff8a65, 0xb39ddb];
    const topLeft = this.world.toLocal({ x: 0, y: 0 });
    const bottomRight = this.world.toLocal({ x: this.app.screen.width, y: this.app.screen.height });
    for (let i = 0; i < 160; i++) {
      const piece = new Graphics().rect(-8, -5, 16, 10).fill(colors[i % colors.length]!);
      piece.position.set(rand(topLeft.x, bottomRight.x), topLeft.y - rand(20, 300));
      piece.rotation = rand(0, Math.PI);
      this.addParticle(piece, {
        vx: rand(-60, 60),
        vy: rand(180, 320),
        vr: rand(-5, 5),
        gravity: 40,
        drag: 0.2,
        life: rand(2.6, 3.6),
        flip: rand(6, 12),
      });
    }
    const center = this.zoneCenter(zone);
    for (let i = 0; i < 3; i++) this.addButterfly(center.x + rand(-200, 200), center.y + rand(-150, 150));
  }

  /** Метелики літають лише над відкритими зонами. */
  private randomOpenPoint() {
    const open = this.zones.filter((z) => z.info.open && !z.cover);
    const zone = open[Math.floor(Math.random() * open.length)] ?? this.zones[0]!;
    return { x: zone.x + rand(200, ZONE_W - 200), y: zone.y + rand(150, ZONE_H - 150) };
  }

  private addButterfly(x?: number, y?: number) {
    const start = x !== undefined && y !== undefined ? { x, y } : this.randomOpenPoint();
    const view = this.emoji("🦋", 44);
    view.position.set(start.x, start.y);
    this.fx.addChild(view);
    this.butterflies.push({ view, ...start, tx: start.x, ty: start.y, speed: rand(50, 90), phase: rand(0, 9) });
  }

  // ---------- Кожен кадр ----------

  private tick(deltaMS: number) {
    const dt = Math.min(deltaMS, 50) / 1000;
    this.time += dt;
    const t = this.time;
    const calm = this.reducedMotion;

    // Інерція після того, як карту відпустили
    if (this.pointers.size === 0 && (this.velocity.x !== 0 || this.velocity.y !== 0)) {
      this.world.x += this.velocity.x * deltaMS;
      this.world.y += this.velocity.y * deltaMS;
      const decay = 0.93 ** (deltaMS / 16);
      this.velocity.x *= decay;
      this.velocity.y *= decay;
      if (Math.hypot(this.velocity.x, this.velocity.y) < 0.01) this.velocity = { x: 0, y: 0 };
      this.clamp();
      this.checkFocus();
    }
    this.updateTiles();

    for (const view of this.spots.values()) {
      if (!calm && view.unlocked) {
        view.plantSway.rotation = Math.sin(t * 1.6 + view.phase) * 0.04;
      }
      if (!view.unlocked && view.affordable && !calm && !view.busy) {
        const cycle = (t + view.phase) % 2.2;
        view.bushWiggle.rotation = cycle < 0.5 ? Math.sin(cycle * 25) * 0.035 * (1 - cycle * 2) : 0;
        const pulse = (t * 0.55 + view.phase) % 1;
        view.glow.alpha = 0.8 * (1 - pulse);
        view.glow.scale.set(0.85 + pulse * 0.35);
        view.badge.scale.set(1 + Math.max(0, Math.sin(t * 4 + view.phase)) * 0.06);
      } else if (!view.affordable) {
        view.glow.alpha = 0;
        view.badge.scale.set(1);
      }
    }

    for (const p of this.particles) {
      p.age += dt;
      const life = p.age / p.life;
      if (life >= 1) {
        p.view.destroy();
        this.particles.delete(p);
        continue;
      }
      p.vx -= p.vx * p.drag * dt;
      p.vy -= p.vy * p.drag * dt;
      p.vy += p.gravity * dt;
      p.view.x += p.vx * dt;
      p.view.y += p.vy * dt;
      p.view.rotation += p.vr * dt;
      if (p.grow) p.view.scale.set(p.baseScale * (1 + p.grow * life));
      if (p.flip) p.view.scale.y = Math.cos(p.age * p.flip);
      p.view.alpha = life > 0.6 ? 1 - (life - 0.6) / 0.4 : 1;
    }

    if (calm) return;

    // Хмари над закритими зонами ледь гойдаються
    for (const zone of this.zones) {
      if (!zone.cover) continue;
      for (const puff of zone.cover.puffs) {
        puff.sprite.x = puff.x + Math.sin(t * 0.35 + puff.phase) * 14;
        puff.sprite.y = puff.y + Math.sin(t * 0.5 + puff.phase * 1.7) * 6;
      }
    }

    for (const b of this.butterflies) {
      const dx = b.tx - b.x;
      const dy = b.ty - b.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 10) {
        // Наступна квітка — здебільшого неподалік
        const next = Math.random() < 0.85
          ? { x: b.x + rand(-350, 350), y: b.y + rand(-250, 250) }
          : this.randomOpenPoint();
        b.tx = next.x;
        b.ty = next.y;
      } else {
        b.x += (dx / distance) * b.speed * dt;
        b.y += (dy / distance) * b.speed * dt;
      }
      b.view.position.set(b.x + Math.sin(t * 2 + b.phase) * 18, b.y + Math.sin(t * 3.1 + b.phase) * 12);
      b.view.scale.x = (dx < 0 ? -1 : 1) * (0.45 + 0.55 * Math.abs(Math.sin(t * 13 + b.phase)));
    }

    for (const cloud of this.shadows.children) {
      cloud.x += 14 * dt;
      if (cloud.x > this.worldW + 300) cloud.x = -300;
    }
  }

  // ---------- Камера: гортання й наближення ----------

  /** Масштаб, за якого одна зона займає майже весь екран. */
  private get zoneScale() {
    const { width, height } = this.app.screen;
    return Math.min(width / 1300, height / 860);
  }

  private get minScale() {
    const { width, height } = this.app.screen;
    // Віддалити можна, доки карта ще закриває весь екран
    return Math.min(this.zoneScale, Math.max(width / this.worldW, height / this.worldH));
  }

  private get maxScale() {
    // Ближче за натуральний розмір малюнка — уже розмито
    return Math.max(this.zoneScale, Math.min(this.zoneScale * 2.4, 1.25));
  }

  /** Розмір полотна, коли камеру налаштовували востаннє. */
  private lastSize = { width: 0, height: 0 };

  /** Полотно змінило розмір (поворот телефона, вікно): посередині лишається те саме місце. */
  private fit(first = false) {
    const { width, height } = this.app.screen;
    this.app.stage.hitArea = this.app.screen;
    const middle = first
      ? { x: this.worldW / 2, y: this.worldH / 2 }
      : this.world.toLocal({ x: this.lastSize.width / 2, y: this.lastSize.height / 2 });
    const scale = first ? this.zoneScale : this.world.scale.x;
    this.world.scale.set(Math.min(this.maxScale, Math.max(this.minScale, scale)));
    const s = this.world.scale.x;
    this.world.position.set(width / 2 - middle.x * s, height / 2 - middle.y * s);
    this.clamp();
    this.lastSize = { width, height };
  }

  /** Змінити масштаб навколо точки екрана (координати полотна). */
  private setScale(scale: number, around = { x: this.app.screen.width / 2, y: this.app.screen.height / 2 }) {
    const before = this.world.toLocal(around);
    this.world.scale.set(Math.min(this.maxScale, Math.max(this.minScale, scale)));
    const after = this.world.toGlobal(before);
    this.world.x += around.x - after.x;
    this.world.y += around.y - after.y;
    this.clamp();
  }

  private clamp() {
    const s = this.world.scale.x;
    const { width, height } = this.app.screen;
    // Трохи за край карти можна заїхати, щоб і крайню зону можна було поставити посередині
    const clampAxis = (pos: number, view: number, size: number) => {
      const slack = 0;
      return size + 2 * slack <= view
        ? (view - size) / 2
        : Math.min(slack, Math.max(view - size - slack, pos));
    };
    this.world.x = clampAxis(this.world.x, width, this.worldW * s);
    this.world.y = clampAxis(this.world.y, height, this.worldH * s);
  }

  /** Яка зона зараз посередині екрана — повідомити, якщо змінилась. */
  private checkFocus() {
    const center = this.world.toLocal({ x: this.app.screen.width / 2, y: this.app.screen.height / 2 });
    let best: ZoneView | null = null;
    let bestDistance = Infinity;
    for (const zone of this.zones) {
      const c = this.zoneCenter(zone);
      const distance = Math.hypot(c.x - center.x, c.y - center.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = zone;
      }
    }
    if (best && best.info.id !== this.focusedId) {
      this.focusedId = best.info.id;
      this.options.onFocus(best.info.id);
    }
    // Щойно відкрита зона під хмарами: гравець на неї подивився — хмари розходяться
    if (best?.info.open && best.cover && bestDistance < ZONE_W * 0.35) void this.revealZone(best);
  }

  /** Перелетіти камерою до зони. */
  focusZone(zoneId: string, animate = true) {
    const zone = this.zones.find((z) => z.info.id === zoneId);
    if (!zone) return;
    this.velocity = { x: 0, y: 0 };
    const c = this.zoneCenter(zone);
    const fromScale = this.world.scale.x;
    const toScale = Math.max(fromScale, this.zoneScale);
    const { width, height } = this.app.screen;
    const target = (scale: number) => ({ x: width / 2 - c.x * scale, y: height / 2 - c.y * scale });
    if (!animate || this.reducedMotion) {
      this.world.scale.set(toScale);
      this.world.position.copyFrom(target(toScale));
      this.clamp();
      this.checkFocus();
      return;
    }
    const from = { x: this.world.x, y: this.world.y };
    void this.tweens.run(
      700,
      (k) => {
        const scale = lerp(fromScale, toScale, k);
        const to = target(scale);
        this.world.scale.set(scale);
        this.world.position.set(lerp(from.x, to.x, k), lerp(from.y, to.y, k));
        this.clamp();
      },
      { easing: ease.inOutSine },
    ).then(() => this.checkFocus());
  }

  private setupInput() {
    const { stage, canvas } = this.app;
    stage.eventMode = "static";
    canvas.style.touchAction = "none"; // палець гортає карту, а не сторінку
    canvas.style.cursor = "grab";

    stage.on("pointerdown", (e: FederatedPointerEvent) => {
      if (this.pointers.size === 0) this.dragDistance = 0;
      this.velocity = { x: 0, y: 0 };
      this.lastMove = performance.now();
      this.pointers.set(e.pointerId, { x: e.global.x, y: e.global.y });
      canvas.style.cursor = "grabbing";
    });
    stage.on("globalpointermove", (e: FederatedPointerEvent) => {
      const previous = this.pointers.get(e.pointerId);
      if (!previous) return;
      const now = { x: e.global.x, y: e.global.y };
      if (this.pointers.size === 1) {
        const dx = now.x - previous.x;
        const dy = now.y - previous.y;
        this.dragDistance += Math.hypot(dx, dy);
        this.world.x += dx;
        this.world.y += dy;
        this.clamp();
        // Швидкість руху — для інерції, коли відпустять
        const time = performance.now();
        const dt = Math.max(1, time - this.lastMove);
        this.lastMove = time;
        this.velocity = {
          x: this.velocity.x * 0.6 + (dx / dt) * 0.4,
          y: this.velocity.y * 0.6 + (dy / dt) * 0.4,
        };
        this.checkFocus();
      } else if (this.pointers.size === 2) {
        const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
        if (!other) return;
        const before = Math.hypot(previous.x - other.x, previous.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        this.dragDistance += 100;
        this.velocity = { x: 0, y: 0 };
        if (before > 0) {
          this.setScale(this.world.scale.x * (after / before), {
            x: (now.x + other.x) / 2,
            y: (now.y + other.y) / 2,
          });
        }
      }
      this.pointers.set(e.pointerId, now);
    });
    const release = (e: FederatedPointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size > 0) {
        this.velocity = { x: 0, y: 0 };
        return;
      }
      canvas.style.cursor = "grab";
      // Відпустили після паузи — без інерції
      if (performance.now() - this.lastMove > 80) this.velocity = { x: 0, y: 0 };
    };
    stage.on("pointerup", release);
    stage.on("pointerupoutside", release);
    stage.on("pointercancel", release);

    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        // Тачпад і щипок дають дрібні кроки, коліщатко — великі
        const step = e.ctrlKey ? 0.012 : 0.0015;
        this.setScale(this.world.scale.x * Math.exp(-e.deltaY * step), {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
        this.checkFocus();
      },
      { passive: false },
    );
  }

  destroy() {
    this.destroyed = true;
    this.tweens.clear();
    for (const texture of this.textures.values()) texture.destroy(true);
    this.app.destroy(true, { children: true });
  }
}
