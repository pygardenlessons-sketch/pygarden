// Сцена саду на PixiJS (WebGL): малює зону, оживляє її й реагує на дотики.
//
// Прототип: малюнки поки — емодзі та прості фігури. Коли з'являться справжні
// малюнки, міняємо лише emojiTexture() на завантаження картинок — анімації лишаються.
//
// Шари світу (знизу вгору):
//   backdrop — трава, доріжки, грядки й зарості. Сірий, поки зону не відновлено:
//              що більше ділянок відновлено, то більше кольору.
//   plants   — відновлені рослини (завжди яскраві), сортуються за глибиною.
//   fx       — частинки: листя, іскри, конфеті, метелики.
//   ui       — підписи й цінники (завжди чіткі й кольорові).
//   clouds   — тіні від хмар, що повільно пливуть.

import {
  Application,
  Circle,
  ColorMatrixFilter,
  Container,
  Graphics,
  Sprite,
  Text,
  type FederatedPointerEvent,
  type Texture,
} from "pixi.js";
import type { GardenSpot } from "../data/types.ts";
import { Tweens, ease, lerp } from "./tween.ts";

/** Розмір світу в «одиницях саду»; координати ділянок у відсотках множимо на нього. */
const W = 1000;
const H = 750;
const MAX_ZOOM = 2.6;

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';

export type SceneOptions = {
  spots: GardenSpot[];
  unlocked: readonly string[];
  balance: number;
  /** Гравець торкнувся зарослої ділянки. */
  onSelect: (spot: GardenSpot) => void;
  /**
   * Ділянку щойно відновили — момент, щоб зірочки полетіли з лічильника до неї.
   * point — де ділянка на екрані (координати вікна).
   */
  onSpend?: (spot: GardenSpot, point: { x: number; y: number }) => void;
};

type SpotView = {
  spot: GardenSpot;
  /** Точка, де рослина «стоїть» на землі. */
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
  /** Конфеті перевертається в повітрі. */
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

/** Однакові «випадкові» числа щоразу — сад не перемальовується по-іншому. */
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

export class GardenScene {
  private app: Application;
  private tweens: Tweens;
  private world = new Container();
  private backdrop = new Container();
  private plants = new Container();
  private fx = new Container();
  private ui = new Container();
  private clouds = new Container();
  private colorFilter = new ColorMatrixFilter();
  private views = new Map<string, SpotView>();
  private particles = new Set<Particle>();
  private butterflies: Butterfly[] = [];
  private textures = new Map<string, Texture>();
  private time = 0;
  private colorAmount = 0;
  private zoom = 1;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragDistance = 0;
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
      backgroundAlpha: 0,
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
    this.backdrop.filters = [this.colorFilter];
    this.plants.sortableChildren = true;
    this.world.addChild(this.backdrop, this.plants, this.fx, this.ui, this.clouds);
    app.stage.addChild(this.world);

    this.drawGround();
    this.drawClouds();
    const unlocked = new Set(this.options.unlocked);
    for (const spot of this.options.spots) this.addSpot(spot, unlocked.has(spot.id));
    this.refreshAffordable(this.options.balance);

    this.colorAmount = this.restoredShare();
    this.applyColor();
    for (let i = 0; i < this.butterflyCount(); i++) this.addButterfly();

    this.setupInput();
    this.fit();
    app.renderer.on("resize", () => this.fit());
    app.ticker.add((ticker) => this.tick(ticker.deltaMS));
  }

  private emojiTexture(emoji: string, size: number): Texture {
    const key = `${emoji}@${size}`;
    let texture = this.textures.get(key);
    if (!texture) {
      const text = new Text({
        text: emoji,
        style: { fontFamily: EMOJI_FONT, fontSize: size },
      });
      // Запас роздільності, щоб при наближенні емодзі не розмивались
      texture = this.app.renderer.generateTexture({ target: text, resolution: 3 });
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

  /** Трава, доріжка й круглий майданчик — зона «Клумби». */
  private drawGround() {
    const random = seeded(7);
    const g = new Graphics();
    g.rect(0, 0, W, H).fill(0x86bd62);
    // Плями трави різних відтінків
    for (let i = 0; i < 26; i++) {
      g.ellipse(random() * W, random() * H, rand(40, 130), rand(25, 80)).fill({
        color: random() > 0.5 ? 0x8fc46a : 0x7bb658,
        alpha: 0.7,
      });
    }
    // Поперечна доріжка з краєм і круглий майданчик у центрі
    g.roundRect(-20, 350, W + 40, 84, 40).fill(0xd2bb85);
    g.roundRect(-20, 356, W + 40, 72, 36).fill(0xe3cf9f);
    g.circle(500, 392, 128).fill(0xd2bb85);
    g.circle(500, 392, 120).fill(0xe3cf9f);
    // Камінчики на доріжці
    for (let i = 0; i < 30; i++) {
      const x = random() * W;
      const y = 364 + random() * 56;
      g.ellipse(x, y, rand(4, 9), rand(3, 6)).fill({ color: 0xc9b07a, alpha: 0.8 });
    }
    // Кущики трави
    for (let i = 0; i < 110; i++) {
      const x = random() * W;
      const y = random() * H;
      if (y > 330 && y < 450) continue;
      const color = random() > 0.5 ? 0x5f9a42 : 0x6fa64f;
      for (let blade = -1; blade <= 1; blade++) {
        g.moveTo(x + blade * 4, y)
          .quadraticCurveTo(x + blade * 6, y - 8, x + blade * 9, y - 14)
          .stroke({ width: 2.5, color, cap: "round" });
      }
    }
    // Дрібні квіточки в траві
    for (let i = 0; i < 40; i++) {
      const x = random() * W;
      const y = random() * H;
      if (y > 330 && y < 450) continue;
      g.circle(x, y, 3.5).fill([0xf6f1e4, 0xf2d16b, 0xe8a0b8][i % 3]);
    }
    this.backdrop.addChild(g);
  }

  private drawClouds() {
    for (let i = 0; i < 3; i++) {
      const cloud = new Graphics();
      cloud.ellipse(0, 0, 190, 90).fill({ color: 0x14301a, alpha: 0.07 });
      cloud.ellipse(120, 30, 140, 70).fill({ color: 0x14301a, alpha: 0.06 });
      cloud.ellipse(-110, 25, 120, 60).fill({ color: 0x14301a, alpha: 0.06 });
      cloud.position.set(i * 450 - 100, 120 + i * 230);
      this.clouds.addChild(cloud);
    }
  }

  private addSpot(spot: GardenSpot, unlocked: boolean) {
    const x = (spot.x / 100) * W;
    const y = (spot.y / 100) * H;
    const big = spot.cost > 1;
    const baseY = y + 38;

    // Грядка — частина землі (сіра, поки зона заросла)
    const bed = new Graphics();
    const rx = big ? 115 : 88;
    bed.ellipse(x, baseY + 4, rx + 8, 38).fill(0x6e4630);
    bed.ellipse(x, baseY, rx, 32).fill(0x8b5a3c);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      bed.circle(x + Math.cos(a) * rx * 0.55, baseY + Math.sin(a) * 14, 4).fill(0x6e4630);
    }
    this.backdrop.addChild(bed);

    // Зарості: кілька листків навскоси, приглушених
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
    this.backdrop.addChild(bushHolder);

    // Рослина (з'являється, коли ділянку відновлено)
    const plantHolder = new Container();
    plantHolder.position.set(x, baseY);
    plantHolder.zIndex = baseY;
    const plantSway = new Container();
    plantHolder.addChild(plantSway);
    const plant = this.emoji(spot.emoji, big ? 150 : 118, 0.92);
    plantSway.addChild(plant);
    // Маленька тінь під рослиною
    const shadow = new Graphics().ellipse(0, 4, big ? 70 : 52, 14).fill({ color: 0x000000, alpha: 0.15 });
    plantHolder.addChildAt(shadow, 0);
    this.plants.addChild(plantHolder);

    // Цінник для зарослої ділянки й підпис для відновленої
    const badge = this.pill("", 0x1e2a23, 0xffffff);
    badge.position.set(x, baseY + 52);
    const label = this.pill(spot.name, 0xffffff, 0x1f5132);
    label.position.set(x, baseY + 52);
    this.ui.addChild(badge, label);

    // Область дотику
    const hit = new Container();
    hit.position.set(x, baseY - 40);
    hit.hitArea = new Circle(0, 0, big ? 110 : 90);
    hit.eventMode = "static";
    this.ui.addChild(hit);

    const view: SpotView = {
      spot,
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
    this.views.set(spot.id, view);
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

  /** Табличка з округлими краями: фон + текст. */
  private pill(text: string, background: number, color: number): Container {
    const pill = new Container();
    const bg = new Graphics();
    const label = new Text({
      text,
      style: { fontFamily: this.labelFont, fontSize: 22, fontWeight: "700", fill: color },
      resolution: 3,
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

  /** Показати ділянку в її теперішньому стані, без анімації. */
  private showState(view: SpotView) {
    view.bushHolder.visible = !view.unlocked;
    view.bushHolder.scale.set(1);
    view.badge.visible = !view.unlocked;
    view.plantHolder.visible = view.unlocked;
    view.plantHolder.scale.set(1);
    view.label.visible = view.unlocked;
    view.label.scale.set(1);
    view.label.alpha = 1;
    view.hit.cursor = "pointer";
  }

  private refreshAffordable(balance: number) {
    for (const view of this.views.values()) {
      view.affordable = !view.unlocked && balance >= view.spot.cost;
      if (view.unlocked) continue; // цінник уже зникає разом із заростями
      const cost = `⭐ ${view.spot.cost}`;
      if (view.affordable) this.setPill(view.badge, cost, 0xf2b632, 0x1e2a23);
      else this.setPill(view.badge, `🔒 ${cost}`, 0x1e2a23, 0xffffff);
    }
  }

  // ---------- Колір зони ----------

  private restoredShare() {
    const total = this.views.size || 1;
    let open = 0;
    for (const view of this.views.values()) if (view.unlocked) open++;
    return open / total;
  }

  private applyColor() {
    // Від майже сірої (заросла зона) до повністю кольорової
    this.colorFilter.reset();
    this.colorFilter.desaturate();
    this.colorFilter.alpha = 0.8 * (1 - this.colorAmount);
  }

  private butterflyCount() {
    let open = 0;
    for (const view of this.views.values()) if (view.unlocked) open++;
    return Math.min(5, Math.ceil(open / 2));
  }

  // ---------- Оновлення ззовні ----------

  /** Новий прогрес: відновлені ділянки отримують анімацію появи. */
  update(unlocked: readonly string[], balance: number) {
    const set = new Set(unlocked);
    const fresh: SpotView[] = [];
    for (const view of this.views.values()) {
      const now = set.has(view.spot.id);
      if (now === view.unlocked) continue;
      view.unlocked = now;
      if (now) fresh.push(view);
      else this.showState(view); // наприклад, інший акаунт — просто показати як є
    }
    this.refreshAffordable(balance);
    for (const view of fresh) {
      this.options.onSpend?.(view.spot, this.clientPoint(view.baseX, view.baseY - 50));
      void this.playUnlock(view, this.reducedMotion ? 0 : 650);
    }
    if (fresh.length === 0) {
      this.colorAmount = this.restoredShare();
      this.applyColor();
    }
  }

  /** Де точка світу зараз на екрані (координати вікна). */
  private clientPoint(x: number, y: number) {
    const rect = this.app.canvas.getBoundingClientRect();
    const point = this.world.toGlobal({ x, y });
    return { x: rect.left + point.x, y: rect.top + point.y };
  }

  // ---------- Анімації ----------

  private hover(view: SpotView, on: boolean) {
    if (view.busy || this.reducedMotion) return;
    const target = view.unlocked ? view.plantSway : view.bushWiggle;
    const from = target.scale.x;
    const to = on ? 1.08 : 1;
    void this.tweens.run(220, (k) => target.scale.set(lerp(from, to, k)), { easing: ease.outBack });
  }

  /** Коротке «сплющення» від дотику. */
  private async squash(target: Container) {
    if (this.reducedMotion) return;
    await this.keyframes(target, [
      [0, 1, 1],
      [0.3, 1.15, 0.85],
      [0.65, 0.95, 1.06],
      [1, 1, 1],
    ], 320);
  }

  /** Відновлена рослина радіє дотику: підстрибує й розкидає іскорки. */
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
      this.colorAmount = this.restoredShare();
      this.applyColor();
      view.busy = false;
      return;
    }

    // 1. Зарості тремтять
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

    // 2. Розлітаються листям і пилом
    this.leafBurst(view.baseX, view.baseY - 40);
    this.dustPuff(view.baseX, view.baseY);
    const badge = view.badge;
    void tweens.run(200, (k) => {
      badge.alpha = 1 - k;
      badge.scale.set(1 - k * 0.5);
    }).then(() => {
      badge.visible = false;
      badge.alpha = 1;
      badge.scale.set(1);
    });
    await tweens.run(90, (k) => view.bushHolder.scale.set(lerp(1, 1.22, k)));
    await tweens.run(140, (k) => view.bushHolder.scale.set(lerp(1.22, 0, k)), {
      easing: ease.inCubic,
    });
    view.bushHolder.visible = false;

    // 3. Рослина вистрибує з землі зі «сплющенням і розтягуванням»
    view.plantHolder.visible = true;
    view.plantHolder.scale.set(0);
    this.sparkles(view.baseX, view.baseY - 70, 9, 120);
    void this.fadeColor();
    await this.keyframes(view.plantHolder, [
      [0, 0, 0],
      [0.3, 1.3, 0.55],
      [0.55, 0.85, 1.2],
      [0.75, 1.07, 0.94],
      [1, 1, 1],
    ], 700);

    // 4. Підпис з'являється з пружинкою
    const label = view.label;
    label.visible = true;
    await tweens.run(320, (k) => label.scale.set(k), { easing: ease.outBack });

    if (this.butterflies.length < this.butterflyCount()) this.addButterfly(view.baseX, view.baseY - 80);
    view.busy = false;

    if ([...this.views.values()].every((v) => v.unlocked)) this.celebrate();
  }

  private async fadeColor() {
    const from = this.colorAmount;
    const to = this.restoredShare();
    await this.tweens.run(1200, (k) => {
      this.colorAmount = lerp(from, to, k);
      this.applyColor();
    }, { easing: ease.inOutSine });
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

  /** Уся зона відновлена: конфеті з неба. */
  private celebrate() {
    if (this.reducedMotion) return;
    const colors = [0xf2b632, 0xe8a0b8, 0x7fc8f8, 0x86bd62, 0xff8a65, 0xb39ddb];
    const top = this.world.toLocal({ x: 0, y: 0 }).y;
    for (let i = 0; i < 150; i++) {
      const piece = new Graphics().rect(-7, -4, 14, 8).fill(colors[i % colors.length]);
      piece.position.set(rand(0, W), top - rand(20, 300));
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
    for (let i = 0; i < 3; i++) this.addButterfly();
  }

  private addButterfly(x = rand(100, W - 100), y = rand(100, H - 100)) {
    const view = this.emoji("🦋", 40);
    view.position.set(x, y);
    this.fx.addChild(view);
    this.butterflies.push({ view, x, y, tx: x, ty: y, speed: rand(50, 90), phase: rand(0, 9) });
  }

  // ---------- Кожен кадр ----------

  private tick(deltaMS: number) {
    const dt = Math.min(deltaMS, 50) / 1000;
    this.time += dt;
    const t = this.time;
    const calm = this.reducedMotion;

    // Рослини ледь гойдаються, доступні до відновлення зарості «кличуть»
    for (const view of this.views.values()) {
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

    // Частинки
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

    // Метелики літають від квітки до квітки й махають крильцями
    for (const b of this.butterflies) {
      const dx = b.tx - b.x;
      const dy = b.ty - b.y;
      const distance = Math.hypot(dx, dy);
      if (distance < 10) {
        b.tx = rand(60, W - 60);
        b.ty = rand(60, H - 60);
      } else {
        b.x += (dx / distance) * b.speed * dt;
        b.y += (dy / distance) * b.speed * dt;
      }
      b.view.position.set(b.x + Math.sin(t * 2 + b.phase) * 18, b.y + Math.sin(t * 3.1 + b.phase) * 12);
      b.view.scale.x = (dx < 0 ? -1 : 1) * (0.45 + 0.55 * Math.abs(Math.sin(t * 13 + b.phase)));
    }

    // Тіні від хмар
    for (const cloud of this.clouds.children) {
      cloud.x += 14 * dt;
      if (cloud.x > W + 300) cloud.x = -300;
    }
  }

  // ---------- Наближення й гортання ----------

  private get fitScale() {
    return this.app.screen.width / W;
  }

  private fit() {
    this.app.stage.hitArea = this.app.screen;
    this.setZoom(this.zoom);
  }

  /** Наблизити/віддалити навколо точки (координати полотна). */
  private setZoom(zoom: number, around = { x: this.app.screen.width / 2, y: this.app.screen.height / 2 }) {
    const before = this.world.toLocal(around);
    this.zoom = Math.min(MAX_ZOOM, Math.max(1, zoom));
    this.world.scale.set(this.fitScale * this.zoom);
    const after = this.world.toGlobal(before);
    this.world.x += around.x - after.x;
    this.world.y += around.y - after.y;
    this.clamp();
    // Не наближено — сторінку можна гортати пальцем; наближено — палець гортає сад
    this.app.canvas.style.touchAction = this.zoom > 1.01 ? "none" : "pan-y";
  }

  private clamp() {
    const s = this.world.scale.x;
    const { width, height } = this.app.screen;
    this.world.x = Math.min(0, Math.max(width - W * s, this.world.x));
    this.world.y = Math.min(0, Math.max(height - H * s, this.world.y));
  }

  /** Плавно наблизити (factor > 1) чи віддалити. Повертає нове наближення. */
  zoomBy(factor: number): number {
    const from = this.zoom;
    const to = Math.min(MAX_ZOOM, Math.max(1, from * factor));
    void this.tweens.run(250, (k) => this.setZoom(lerp(from, to, k)));
    return to;
  }

  private setupInput() {
    const { stage, canvas } = this.app;
    stage.eventMode = "static";
    stage.on("pointerdown", (e: FederatedPointerEvent) => {
      if (this.pointers.size === 0) this.dragDistance = 0;
      this.pointers.set(e.pointerId, { x: e.global.x, y: e.global.y });
    });
    stage.on("globalpointermove", (e: FederatedPointerEvent) => {
      const previous = this.pointers.get(e.pointerId);
      if (!previous) return;
      const now = { x: e.global.x, y: e.global.y };
      if (this.pointers.size === 1) {
        this.dragDistance += Math.hypot(now.x - previous.x, now.y - previous.y);
        if (this.zoom > 1.01) {
          this.world.x += now.x - previous.x;
          this.world.y += now.y - previous.y;
          this.clamp();
        }
      } else if (this.pointers.size === 2) {
        // Два пальці: наближення щипком
        const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
        if (!other) return;
        const before = Math.hypot(previous.x - other.x, previous.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        this.dragDistance += 100;
        if (before > 0) {
          this.setZoom(this.zoom * (after / before), {
            x: (now.x + other.x) / 2,
            y: (now.y + other.y) / 2,
          });
        }
      }
      this.pointers.set(e.pointerId, now);
    });
    const release = (e: FederatedPointerEvent) => this.pointers.delete(e.pointerId);
    stage.on("pointerup", release);
    stage.on("pointerupoutside", release);
    stage.on("pointercancel", release);

    // Колесо з Ctrl (і щипок на тачпаді) — наближення; без Ctrl сторінка гортається як завжди
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        this.setZoom(this.zoom * Math.exp(-e.deltaY * 0.01), {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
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
