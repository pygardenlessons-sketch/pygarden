// React-обгортка над картою саду на PixiJS.
// PixiJS завантажується окремим файлом лише тоді, коли гравець відкриває сад.

import { useEffect, useRef, useState } from "react";
import type { GardenSpot } from "../data/types.ts";
import { flyStarsFromCounter } from "./flying-stars.ts";
import type { GardenScene, ZoneInfo } from "./scene.ts";

type Props = {
  /** Зони; новий масив — карта будується заново (наприклад, відкрилась зона). */
  zones: ZoneInfo[];
  unlocked: readonly string[];
  balance: number;
  /** Куди перелетіти камерою; новий об'єкт — летимо (навіть до тієї самої зони). */
  focus: { zoneId: string };
  onSelect: (spot: GardenSpot) => void;
  onLockedZone: (zoneId: string) => void;
  onFocus: (zoneId: string) => void;
};

export function PixiGarden({ zones, unlocked, balance, focus, onSelect, onLockedZone, onFocus }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<GardenScene | null>(null);
  const [ready, setReady] = useState(false);
  // Свіжі значення для сцени, яку створюємо рідко
  const latest = useRef({ unlocked, balance, focus, onSelect, onLockedZone, onFocus });
  useEffect(() => {
    latest.current = { unlocked, balance, focus, onSelect, onLockedZone, onFocus };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let scene: GardenScene | null = null;
    void import("./scene.ts").then(async ({ GardenScene }) => {
      const created = await GardenScene.create(host, {
        zones,
        unlocked: latest.current.unlocked,
        balance: latest.current.balance,
        focusId: latest.current.focus.zoneId,
        onSelect: (spot) => latest.current.onSelect(spot),
        onLockedZone: (id) => latest.current.onLockedZone(id),
        onFocus: (id) => latest.current.onFocus(id),
        onSpend: (spot, point) => void flyStarsFromCounter(point, spot.cost),
      });
      if (cancelled) return created.destroy();
      scene = created;
      sceneRef.current = created;
      setReady(true);
    });
    return () => {
      cancelled = true;
      scene?.destroy();
      sceneRef.current = null;
      setReady(false);
    };
  }, [zones]);

  useEffect(() => {
    sceneRef.current?.update(unlocked, balance);
  }, [unlocked, balance, ready]);

  useEffect(() => {
    sceneRef.current?.focusZone(focus.zoneId);
  }, [focus]);

  const openZones = zones.filter((zone) => zone.open);

  return (
    <div className="pixi-garden">
      <div className="pixi-garden-canvas" ref={hostRef} />
      {!ready && <p className="pixi-garden-loading">Сад прокидається…</p>}

      {ready && (
        <div className="pixi-garden-zoom">
          <button
            type="button"
            className="icon-button"
            onClick={() => sceneRef.current?.zoomBy(1.4)}
            aria-label="Наблизити"
          >
            ＋
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => sceneRef.current?.zoomBy(1 / 1.4)}
            aria-label="Віддалити"
          >
            －
          </button>
        </div>
      )}

      {/* Для клавіатури й читачів екрана — ті самі ділянки звичайними кнопками */}
      <div className="visually-hidden">
        {openZones.map((zone) => (
          <section key={zone.id} aria-label={`Зона «${zone.name}»`}>
            <ul>
              {zone.spots.map((spot) =>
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
          </section>
        ))}
      </div>
    </div>
  );
}
