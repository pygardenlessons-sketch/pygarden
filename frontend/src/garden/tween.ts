// Маленький двигун анімацій для сцени саду: «змінювати значення від A до B за N мс».
// Працює від тікера PixiJS — один кадр, одне оновлення для всіх анімацій.

import type { Ticker } from "pixi.js";

export type Easing = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - (1 - t) ** 3,
  inCubic: (t: number) => t ** 3,
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  /** Трохи перелітає за ціль і повертається — «пружинка». */
  outBack: (t: number) => {
    const c = 1.9;
    return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
  },
  /** Кілька згасаючих коливань — «желе». */
  outElastic: (t: number) =>
    t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
} satisfies Record<string, Easing>;

type Tween = {
  elapsed: number;
  delay: number;
  duration: number;
  easing: Easing;
  update: (k: number) => void;
  resolve: () => void;
};

export class Tweens {
  private tweens = new Set<Tween>();

  constructor(ticker: Ticker) {
    ticker.add((t) => this.tick(t.deltaMS));
  }

  /**
   * Викликати update(k) щокадру, де k іде від 0 до 1 (з урахуванням easing).
   * Повертає проміс, який завершується в кінці анімації.
   */
  run(
    duration: number,
    update: (k: number) => void,
    { easing = ease.outCubic, delay = 0 }: { easing?: Easing; delay?: number } = {},
  ): Promise<void> {
    return new Promise((resolve) => {
      this.tweens.add({ elapsed: 0, delay, duration, easing, update, resolve });
    });
  }

  wait(ms: number): Promise<void> {
    return this.run(ms, () => {});
  }

  /** Зупинити все (наприклад, коли сцену прибирають). */
  clear() {
    this.tweens.clear();
  }

  private tick(dt: number) {
    for (const tween of this.tweens) {
      if (tween.delay > 0) {
        tween.delay -= dt;
        continue;
      }
      tween.elapsed += dt;
      const t = Math.min(1, tween.elapsed / tween.duration);
      tween.update(tween.easing(t));
      if (t === 1) {
        this.tweens.delete(tween);
        tween.resolve();
      }
    }
  }
}

/** Плавно перейти між двома числами. */
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
