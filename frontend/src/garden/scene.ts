// Карта саду на PixiJS (WebGL): усі зони на одній великій карті, яку гравець
// тягне мишкою чи пальцем і наближає коліщатком або щипком.
//
// Прототип: малюнки поки — емодзі та прості фігури. Коли з'являться справжні
// малюнки, міняємо лише emojiTexture() і drawGround() — анімації лишаються.
//
// Розкладка: 12 зон-галявин сіткою 4 × 3, між ними живопліт. Доріжка йде через
// центри зон «змійкою» в порядку розділів курсу.
//
// Шари світу (знизу вгору):
//   ground  — ліс, трава, доріжка, грядки й зарості
//   washes  — сіра «вуаль» над кожною зоною: що більше відновлено, то вона прозоріша
//   plants  — відновлені рослини (завжди яскраві)
//   fx      — частинки й метелики
//   fog     — туман над закритими зонами
//   ui      — таблички, підписи, цінники й області дотику
//   clouds  — тіні від хмар

import {
  Circle,
  Application,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  type FederatedPointerEvent,
  type Texture,
} from "pixi.js";
import type { GardenSpot } from "../data/types.ts";
import { Tweens, ease, lerp } from "./tween.ts";

/** Розмір однієї зони, проміжок між зонами й поле лісу довкола карти. */
const ZONE_W = 1000;
const ZONE_H = 750;
const GAP = 170;
const MARGIN = 320;
const COLUMNS = 4;

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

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
  wash: Graphics;
  share: number;
  spots: SpotView[];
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

/** Однакові «випадкові» числа щоразу — карта не перемальовується по-іншому. */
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

/** Де на карті зона з порядковим номером index (0…): «змійка» по рядках. */
function zoneOrigin(index: number) {
  const row = Math.floor(index / COLUMNS);
  const inRow = index % COLUMNS;
  const column = row % 2 === 0 ? inRow : COLUMNS - 1 - inRow;
  return { x: MARGIN + column * (ZONE_W + GAP), y: MARGIN + row * (ZONE_H + GAP) };
}

export class GardenScene {
  private app: Application;
  private tweens: Tweens;
  private world = new Container();
  private ground = new Container();
  private washes = new Container();
  private plants = new Container();
  private fx = new Container();
  private fog = new Container();
  private ui = new Container();
  private clouds = new Container();
  private zones: ZoneView[] = [];
  private spots = new Map<string, SpotView>();
  private particles = new Set<Particle>();
  private butterflies: Butterfly[] = [];
  private textures = new Map<string, Texture>();
  private worldW: number;
  private worldH: number;
  private time = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragDistance = 0;
  private velocity = { x: 0, y: 0 };
  private lastMove = 0;
  private focusedId = "";
  private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private labelFont = getComputedStyle(document.body).fontFamily;
  private destroyed = false;
  private options: SceneOptions;

  private constructor(app: Application, options: SceneOptions) {
    this.app = app;
    this.options = options;
    this.tweens = new Tweens(app.ticker);
    const rows = Math.ceil(options.zones.length / COLUMNS);
    this.worldW = MARGIN * 2 + COLUMNS * ZONE_W + (COLUMNS - 1) * GAP;
    this.worldH = MARGIN * 2 + rows * ZONE_H + (rows - 1) * GAP;
  }

  static async create(host: HTMLElement, options: SceneOptions): Promise<GardenScene> {
    const app = new Application();
    await app.init({
      resizeTo: host,
      background: 0x3f6e3a,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    host.appendChild(app.canvas);
    const scene = new GardenScene(app, options);
    scene.build();
    return scene;
  }

  // ---------- Побудова ----------

  private build() {
    const { app } = this;
    this.plants.sortableChildren = true;
    this.world.addChild(
      this.ground,
      this.washes,
      this.plants,
      this.fx,
      this.fog,
      this.ui,
      this.clouds,
    );
    app.stage.addChild(this.world);

    this.options.zones.forEach((info, index) => {
      const origin = zoneOrigin(index);
      const wash = new Graphics()
        .roundRect(origin.x - 30, origin.y - 30, ZONE_W + 60, ZONE_H + 60, 120)
        .fill(0x8d9688);
      this.washes.addChild(wash);
      this.zones.push({ info, ...origin, wash, share: 0, spots: [] });
    });

    this.drawGround();
    const unlocked = new Set(this.options.unlocked);
    for (const zone of this.zones) {
      for (const spot of zone.info.spots) this.addSpot(zone, spot, unlocked.has(spot.id));
      this.addSign(zone);
      if (!zone.info.open) this.addFog(zone);
      zone.share = this.restoredShare(zone);
      this.applyWash(zone);
    }
    this.refreshAffordable(this.options.balance);
    this.drawClouds();
    for (let i = 0; i < this.butterflyCount(); i++) this.addButterfly();

    this.setupInput();
    app.renderer.on("resize", () => {
      this.fit();
      this.checkFocus();
    });
    this.fit(true);
    this.focusZone(this.options.focusId, false);
    app.ticker.add((ticker) => this.tick(ticker.deltaMS));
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

  /** Ліс довкола, галявини зон, живопліт між ними й доріжка. */
  private drawGround() {
    const random = seeded(11);
    const { worldW, worldH } = this;
    const g = new Graphics();

    // Ліс: темна основа й крони дерев
    g.rect(0, 0, worldW, worldH).fill(0x3f6e3a);
    for (let i = 0; i < 900; i++) {
      const x = random() * worldW;
      const y = random() * worldH;
      g.circle(x, y, 30 + random() * 55).fill(
        [0x355f31, 0x4a7d40, 0x2f5a2c, 0x527f44][i % 4]!,
      );
    }

    // Галявини зон
    for (const zone of this.zones) {
      const { x, y } = zone;
      g.roundRect(x - 30, y - 30, ZONE_W + 60, ZONE_H + 60, 120).fill(0x6fa64f);
      g.roundRect(x, y, ZONE_W, ZONE_H, 90).fill(0x86bd62);
      for (let i = 0; i < 22; i++) {
        g.ellipse(x + 60 + random() * (ZONE_W - 120), y + 60 + random() * (ZONE_H - 120), 40 + random() * 90, 25 + random() * 55).fill({
          color: random() > 0.5 ? 0x8fc46a : 0x7bb658,
          alpha: 0.7,
        });
      }
    }

    // Доріжка змійкою через центри зон — у порядку розділів
    const points = this.zones.map((zone) => this.zoneCenter(zone));
    const first = points[0]!;
    const path = (width: number, color: number) => {
      g.moveTo(first.x, first.y - ZONE_H / 2 - 60);
      for (const p of points) g.lineTo(p.x, p.y);
      g.stroke({ width, color, cap: "round", join: "round" });
    };
    path(92, 0xd2bb85);
    path(76, 0xe3cf9f);
    for (const p of points) {
      g.circle(p.x, p.y, 118).fill(0xd2bb85);
      g.circle(p.x, p.y, 110).fill(0xe3cf9f);
    }

    // Трава й квіточки на галявинах (не на доріжці)
    for (const zone of this.zones) {
      const center = this.zoneCenter(zone);
      for (let i = 0; i < 90; i++) {
        const x = zone.x + 40 + random() * (ZONE_W - 80);
        const y = zone.y + 40 + random() * (ZONE_H - 80);
        if (Math.abs(y - center.y) < 60 || Math.hypot(x - center.x, y - center.y) < 130) continue;
        const color = random() > 0.5 ? 0x5f9a42 : 0x6fa64f;
        for (let blade = -1; blade <= 1; blade++) {
          g.moveTo(x + blade * 4, y)
            .quadraticCurveTo(x + blade * 6, y - 8, x + blade * 9, y - 14)
            .stroke({ width: 2.5, color, cap: "round" });
        }
        if (i % 3 === 0) {
          g.circle(x + 20, y + 10, 3.5).fill([0xf6f1e4, 0xf2d16b, 0xe8a0b8][i % 3]!);
        }
      }
    }
    this.ground.addChild(g);

    // Дерева в лісі довкола карти
    for (let i = 0; i < 70; i++) {
      const x = random() * worldW;
      const y = random() * worldH;
      if (this.zones.some((z) => x > z.x - 90 && x < z.x + ZONE_W + 90 && y > z.y - 90 && y < z.y + ZONE_H + 140)) continue;
      const tree = this.emoji(random() > 0.4 ? "🌳" : "🌲", 120 + Math.round(random() * 3) * 20, 0.9);
      tree.position.set(x, y);
      this.ground.addChild(tree);
    }
  }

  private drawClouds() {
    const random = seeded(3);
    for (let i = 0; i < 9; i++) {
      const cloud = new Graphics();
      cloud.ellipse(0, 0, 220, 100).fill({ color: 0x14301a, alpha: 0.07 });
      cloud.ellipse(140, 30, 160, 80).fill({ color: 0x14301a, alpha: 0.06 });
      cloud.ellipse(-130, 25, 140, 70).fill({ color: 0x14301a, alpha: 0.06 });
      cloud.position.set(random() * this.worldW, random() * this.worldH);
      this.clouds.addChild(cloud);
    }
  }

  /** Дерев'яна табличка з назвою зони над галявиною. */
  private addSign(zone: ZoneView) {
    const { info } = zone;
    const text = info.open ? `${info.emoji} ${info.name}` : `🔒 ${info.name}`;
    const sign = new Container();
    const board = new Graphics();
    const label = new Text({
      text,
      style: { fontFamily: this.labelFont, fontSize: 34, fontWeight: "800", fill: 0xfff6e0 },
      resolution: 2,
    });
    label.anchor.set(0.5);
    const w = label.width + 48;
    board.rect(-6, 20, 12, 60).fill(0x6e4630);
    board.roundRect(-w / 2, -32, w, 64, 14).fill(0x8a5d34);
    board.roundRect(-w / 2 + 5, -27, w - 10, 54, 11).fill(0x9a6b3f);
    sign.addChild(board, label);
    if (!info.open) {
      const hint = new Text({
        text: `після розділу ${info.number - 1}`,
        style: { fontFamily: this.labelFont, fontSize: 22, fontWeight: "700", fill: 0x1e2a23 },
        resolution: 2,
      });
      hint.anchor.set(0.5);
      hint.y = 58;
      const pill = new Graphics().roundRect(-hint.width / 2 - 14, 40, hint.width + 28, 36, 18).fill({ color: 0xffffff, alpha: 0.85 });
      sign.addChild(pill, hint);
    }
    sign.position.set(zone.x + ZONE_W / 2, zone.y - 70);
    this.ui.addChild(sign);
  }

  /** Туман над закритою зоною; дотик підказує, як її відкрити. */
  private addFog(zone: ZoneView) {
    const random = seeded(zone.info.number * 31);
    const fog = new Graphics();
    fog.roundRect(zone.x - 40, zone.y - 40, ZONE_W + 80, ZONE_H + 80, 140).fill({ color: 0xe9efe6, alpha: 0.55 });
    // Клуби туману: кілька кіл одне в одному — край розмитий, а не чіткий
    for (let i = 0; i < 24; i++) {
      const x = zone.x + random() * ZONE_W;
      const y = zone.y + random() * ZONE_H;
      const r = 120 + random() * 140;
      for (const k of [1, 0.82, 0.64, 0.46]) {
        fog.circle(x, y, r * k).fill({ color: 0xf4f7f2, alpha: 0.1 });
      }
    }
    fog.eventMode = "static";
    fog.cursor = "pointer";
    fog.hitArea = new Rectangle(zone.x, zone.y, ZONE_W, ZONE_H);
    fog.on("pointertap", () => {
      if (this.dragDistance <= 10) this.options.onLockedZone(zone.info.id);
    });
    this.fog.addChild(fog);
  }

  private addSpot(zone: ZoneView, spot: GardenSpot, unlocked: boolean) {
    const x = zone.x + (spot.x / 100) * ZONE_W;
    const y = zone.y + (spot.y / 100) * ZONE_H;
    const big = spot.cost > 1;
    const baseY = y + 38;
    const open = zone.info.open;

    // Грядка — частина землі (під сірою вуаллю, поки зона заросла)
    const bed = new Graphics();
    const rx = big ? 115 : 88;
    bed.ellipse(x, baseY + 4, rx + 8, 38).fill(0x6e4630);
    bed.ellipse(x, baseY, rx, 32).fill(0x8b5a3c);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      bed.circle(x + Math.cos(a) * rx * 0.55, baseY + Math.sin(a) * 14, 4).fill(0x6e4630);
    }
    this.ground.addChild(bed);

    // Зарості
    const bushHolder = new Container();
    bushHolder.position.set(x, baseY);
    const bushWiggle = new Container();
    bushHolder.addChild(bushWiggle);
    const glow = new Graphics().circle(0, -40, 70).stroke({ width: 6, color: 0xffe9a8 });
    glow.alpha = 0;
    bushWiggle.addChild(glow);
    const leaves: [string, number, number, number, number][] = [
      ["🌿", -38, 0, -0.35, big ? 92 : 78],
      ["🌿", 36, 2, 0.4, big ? 88 : 74],
      ["🍂", -10, -8, 0.1, 44],
      ["🌿", 0, -20, 0, big ? 104 : 88],
      ["🍃", 30, -40, 0.6, 40],
    ];
    for (const [emoji, lx, ly, rotation, size] of leaves) {
      const leaf = this.emoji(emoji, size, 0.95);
      leaf.position.set(lx, ly);
      leaf.rotation = rotation;
      leaf.tint = 0xb4bea6;
      bushWiggle.addChild(leaf);
    }
    this.ground.addChild(bushHolder);

    // Рослина
    const plantHolder = new Container();
    plantHolder.position.set(x, baseY);
    plantHolder.zIndex = baseY;
    const plantSway = new Container();
    plantHolder.addChild(plantSway);
    plantSway.addChild(this.emoji(spot.emoji, big ? 150 : 118, 0.92));
    const shadow = new Graphics().ellipse(0, 4, big ? 70 : 52, 14).fill({ color: 0x000000, alpha: 0.15 });
    plantHolder.addChildAt(shadow, 0);
    this.plants.addChild(plantHolder);

    // Цінник і підпис
    const badge = this.pill("", 0x1e2a23, 0xffffff);
    badge.position.set(x, baseY + 52);
    const label = this.pill(spot.name, 0xffffff, 0x1f5132);
    label.position.set(x, baseY + 52);
    this.ui.addChild(badge, label);

    const hit = new Container();
    hit.position.set(x, baseY - 40);
    hit.hitArea = new Circle(0, 0, big ? 110 : 90);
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
      style: { fontFamily: this.labelFont, fontSize: 22, fontWeight: "700", fill: color },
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
    const w = label.width + 26;
    bg.clear()
      .roundRect(-w / 2, -18, w, 36, 18)
      .fill({ color: background, alpha: background === 0xffffff ? 0.92 : 0.85 });
  }

  private showState(view: SpotView) {
    const open = view.zone.info.open;
    view.bushHolder.visible = !view.unlocked;
    view.bushHolder.scale.set(1);
    view.badge.visible = !view.unlocked && open;
    view.plantHolder.visible = view.unlocked;
    view.plantHolder.scale.set(1);
    view.label.visible = view.unlocked;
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

  // ---------- Колір зон ----------

  private restoredShare(zone: ZoneView) {
    if (zone.spots.length === 0) return 1;
    return zone.spots.filter((s) => s.unlocked).length / zone.spots.length;
  }

  private applyWash(zone: ZoneView) {
    zone.wash.alpha = 0.5 * (1 - zone.share);
  }

  private async fadeWash(zone: ZoneView) {
    const from = zone.share;
    const to = this.restoredShare(zone);
    await this.tweens.run(
      1200,
      (k) => {
        zone.share = lerp(from, to, k);
        this.applyWash(zone);
      },
      { easing: ease.inOutSine },
    );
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
    if (fresh.length === 0) {
      for (const zone of this.zones) {
        zone.share = this.restoredShare(zone);
        this.applyWash(zone);
      }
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
    const to = on ? 1.08 : 1;
    void this.tweens.run(220, (k) => target.scale.set(lerp(from, to, k)), { easing: ease.outBack });
  }

  private async squash(target: Container) {
    if (this.reducedMotion) return;
    await this.keyframes(target, [
      [0, 1, 1],
      [0.3, 1.15, 0.85],
      [0.65, 0.95, 1.06],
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

  /** Головний момент: заросли розлітаються, рослина «вистрибує» з землі. */
  private async playUnlock(view: SpotView, delay: number) {
    view.busy = true;
    const { tweens } = this;
    if (delay) await tweens.wait(delay);
    if (this.destroyed) return;

    if (this.reducedMotion) {
      this.showState(view);
      view.zone.share = this.restoredShare(view.zone);
      this.applyWash(view.zone);
      view.busy = false;
      return;
    }

    const bush = view.bushWiggle;
    await tweens.run(
      380,
      (k) => {
        bush.rotation = Math.sin(k * 42) * 0.14 * (1 - k * 0.5);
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
    await tweens.run(90, (k) => view.bushHolder.scale.set(lerp(1, 1.22, k)));
    await tweens.run(140, (k) => view.bushHolder.scale.set(lerp(1.22, 0, k)), {
      easing: ease.inCubic,
    });
    view.bushHolder.visible = false;

    view.plantHolder.visible = true;
    view.plantHolder.scale.set(0);
    this.sparkles(view.baseX, view.baseY - 70, 9, 120);
    void this.fadeWash(view.zone);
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
    for (let i = 0; i < 16; i++) {
      const leaf = this.emoji(kinds[i % kinds.length]!, 40);
      leaf.position.set(x + rand(-30, 30), y + rand(-20, 20));
      leaf.scale.set(rand(0.5, 1));
      leaf.rotation = rand(0, Math.PI * 2);
      leaf.tint = 0xc9d3b8;
      const angle = rand(-Math.PI, 0);
      const speed = rand(250, 520);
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
    for (let i = 0; i < 8; i++) {
      const puff = new Graphics().circle(0, 0, 22).fill({ color: 0xe9dcc0, alpha: 0.8 });
      puff.position.set(x + rand(-50, 50), y + rand(-8, 8));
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
      const star = this.emoji(i % 3 === 0 ? "⭐" : "✨", 34);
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
      const piece = new Graphics().rect(-7, -4, 14, 8).fill(colors[i % colors.length]!);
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
    const open = this.zones.filter((z) => z.info.open);
    const zone = open[Math.floor(Math.random() * open.length)] ?? this.zones[0]!;
    return { x: zone.x + rand(60, ZONE_W - 60), y: zone.y + rand(60, ZONE_H - 60) };
  }

  private addButterfly(x?: number, y?: number) {
    const start = x !== undefined && y !== undefined ? { x, y } : this.randomOpenPoint();
    const view = this.emoji("🦋", 40);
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

    for (const view of this.spots.values()) {
      if (!calm && view.unlocked) {
        view.plantSway.rotation = Math.sin(t * 1.6 + view.phase) * 0.045;
      }
      if (!view.unlocked && view.affordable && !calm && !view.busy) {
        const cycle = (t + view.phase) % 2.2;
        view.bushWiggle.rotation = cycle < 0.5 ? Math.sin(cycle * 25) * 0.06 * (1 - cycle * 2) : 0;
        const pulse = (t * 0.55 + view.phase) % 1;
        view.glow.alpha = 0.8 * (1 - pulse);
        view.glow.scale.set(0.8 + pulse * 0.6);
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

    for (const cloud of this.clouds.children) {
      cloud.x += 14 * dt;
      if (cloud.x > this.worldW + 300) cloud.x = -300;
    }
  }

  // ---------- Камера: гортання й наближення ----------

  /** Масштаб, за якого одна зона займає майже весь екран. */
  private get zoneScale() {
    const { width, height } = this.app.screen;
    return Math.min(width / (ZONE_W + 160), height / (ZONE_H + 260));
  }

  private get minScale() {
    const { width, height } = this.app.screen;
    // Віддалити можна, доки карта ще закриває весь екран (або половину зони на вузькому)
    return Math.min(this.zoneScale * 0.75, Math.max(width / this.worldW, height / this.worldH));
  }

  private get maxScale() {
    return this.zoneScale * 2.4;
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
    // Трохи за край карти можна заїхати (там той самий ліс — межі не видно), щоб
    // і крайню зону можна було поставити посередині екрана
    const clampAxis = (pos: number, view: number, size: number) => {
      const slack = view * 0.35;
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
    const target = (scale: number) => ({ x: width / 2 - c.x * scale, y: height / 2 - (c.y - 30) * scale });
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

  zoomBy(factor: number) {
    const from = this.world.scale.x;
    const to = from * factor;
    void this.tweens.run(250, (k) => this.setScale(lerp(from, to, k)));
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
