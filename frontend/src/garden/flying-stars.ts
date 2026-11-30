// Зірочки, що літають по екрану: з пройденого квесту — до лічильника в шапці,
// і з лічильника — до ділянки саду, яку за них відновили.
// Звичайні елементи DOM поверх усього + Web Animations API: працює на будь-якому екрані.

export const STAR_COUNTER_ID = "star-counter";

type Point = { x: number; y: number };

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function counterPoint(): Point | null {
  const counter = document.getElementById(STAR_COUNTER_ID);
  if (!counter) return null;
  const rect = counter.getBoundingClientRect();
  return { x: rect.left + 18, y: rect.top + rect.height / 2 };
}

/** Лічильник радісно підстрибує. */
export function bumpCounter() {
  const counter = document.getElementById(STAR_COUNTER_ID);
  if (!counter || reducedMotion()) return;
  counter.animate(
    [
      { transform: "scale(1)" },
      { transform: "scale(1.35)", offset: 0.35 },
      { transform: "scale(0.92)", offset: 0.65 },
      { transform: "scale(1)" },
    ],
    { duration: 450, easing: "ease-out" },
  );
}

/** Одна зірочка летить дугою з точки from у точку to. */
function fly(from: Point, to: Point, delay: number, duration = 650): Promise<void> {
  const star = document.createElement("span");
  star.className = "flying-star";
  star.textContent = "⭐";
  star.setAttribute("aria-hidden", "true");
  document.body.appendChild(star);

  // Дуга: контрольна точка вище середини шляху
  const control = {
    x: (from.x + to.x) / 2 + (to.x > from.x ? -60 : 60),
    y: Math.min(from.y, to.y) - 120,
  };
  const frames: Keyframe[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (1 - t) ** 2 * from.x + 2 * (1 - t) * t * control.x + t ** 2 * to.x;
    const y = (1 - t) ** 2 * from.y + 2 * (1 - t) * t * control.y + t ** 2 * to.y;
    const scale = 1 + Math.sin(t * Math.PI) * 0.8;
    frames.push({
      transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale}) rotate(${t * 360}deg)`,
      opacity: t > 0.9 ? 0.6 : 1,
    });
  }
  const animation = star.animate(frames, {
    duration,
    delay,
    easing: "cubic-bezier(0.45, 0, 0.3, 1)",
    fill: "both",
  });
  return animation.finished.then(
    () => star.remove(),
    () => star.remove(),
  );
}

/** Квест пройдено: зірочка летить від елемента (наприклад, кнопки) до лічильника. */
export async function flyStarToCounter(from: Element | null) {
  const to = counterPoint();
  if (!to || reducedMotion()) return bumpCounter();
  const rect = from?.getBoundingClientRect();
  const start =
    rect && rect.width > 0
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : { x: innerWidth / 2, y: innerHeight / 2 };
  await fly(start, to, 0, 750);
  bumpCounter();
}

/** Ділянку відновлено: стільки зірочок, скільки вона коштувала, летять з лічильника до неї. */
export async function flyStarsFromCounter(to: Point, count: number) {
  const from = counterPoint();
  if (!from || reducedMotion()) return;
  bumpCounter();
  await Promise.all(Array.from({ length: count }, (_, i) => fly(from, to, i * 110, 600)));
}
