// React-обгортка над сценою саду на PixiJS.
// PixiJS завантажується окремим файлом лише тоді, коли гравець відкриває сад.

import { useEffect, useRef, useState } from "react";
import type { GardenSpot } from "../data/types.ts";
import { flyStarsFromCounter } from "./flying-stars.ts";
import type { GardenScene } from "./scene.ts";

type Props = {
  zoneName: string;
  spots: GardenSpot[];
  unlocked: readonly string[];
  balance: number;
  onSelect: (spot: GardenSpot) => void;
};

export function PixiGarden({ zoneName, spots, unlocked, balance, onSelect }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GardenScene | null>(null);
  const [ready, setReady] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  // Свіжі значення для сцени, яку створюємо один раз
  const latest = useRef({ unlocked, balance, onSelect });
  useEffect(() => {
    latest.current = { unlocked, balance, onSelect };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let scene: GardenScene | null = null;
    void import("./scene.ts").then(async ({ GardenScene }) => {
      const created = await GardenScene.create(host, {
        spots,
        unlocked: latest.current.unlocked,
        balance: latest.current.balance,
        onSelect: (spot) => latest.current.onSelect(spot),
        onSpend: (spot, point) => void flyStarsFromCounter(point, spot.cost),
      });
      if (cancelled) return created.destroy();
      scene = created;
      sceneRef.current = created;      setReady(true);
    });
    return () => {
      cancelled = true;
      scene?.destroy();
      sceneRef.current = null;
      setReady(false);
    };
  }, [spots]);

  useEffect(() => {
    sceneRef.current?.update(unlocked, balance);
  }, [unlocked, balance, ready]);

  function zoom(factor: number) {
    const scene = sceneRef.current;
    if (!scene) return;
    setZoomed(scene.zoomBy(factor) > 1.01);
  }

  return (
    <div className="pixi-garden" aria-label={`Зона «${zoneName}»`}>
      <div className="pixi-garden-canvas" ref={hostRef} />
      {!ready && <p className="pixi-garden-loading muted">Сад прокидається…</p>}

      {ready && (
        <div className="pixi-garden-zoom">
          <button type="button" className="icon-button" onClick={() => zoom(1.5)} aria-label="Наблизити">
            ＋
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => zoom(1 / 1.5)}
            disabled={!zoomed}
            aria-label="Віддалити"
          >
            －
          </button>
        </div>
      )}

      {/* Для клавіатури й читачів екрана — ті самі ділянки звичайними кнопками */}
      <ul className="visually-hidden">
        {spots.map((spot) =>
          unlocked.includes(spot.id) ? (
            <li key={spot.id}>{spot.name}: відновлено</li>
          ) : (
            <li key={spot.id}>
              <button type="button" onClick={() => onSelect(spot)}>
                {spot.name}: заросло, відновити за {spot.cost} ⭐
              </button>
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
