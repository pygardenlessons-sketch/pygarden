// Завантажити дані з API для компонента: { data, error, reload }.
// refreshMs — автоматично оновлювати дані з таким інтервалом (лише поки вкладка відкрита)
// і щоразу, коли користувач повертається на вкладку.

import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "./client.ts";

export function useApiData<T>(path: string, { refreshMs }: { refreshMs?: number } = {}) {
  type Result = { path: string; version: number; data?: T; error?: string; loadedAt: Date };
  const [result, setResult] = useState<Result | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true; // відповідь застаріла, якщо компонент зник або шлях змінився
    api<T>("GET", path).then(
      (data) => active && setResult({ path, version, data, loadedAt: new Date() }),
      (e: unknown) =>
        active &&
        setResult({
          path,
          version,
          error: e instanceof ApiError ? e.message : "Не вдалося завантажити дані.",
          loadedAt: new Date(),
        }),
    );
    return () => {
      active = false;
    };
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!refreshMs) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    const timer = setInterval(refreshIfVisible, refreshMs);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [refreshMs, reload]);

  // Поки не прийшли дані саме для цього шляху — вважаємо, що завантажуємо
  const current = result?.path === path ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    reload,
    /** Іде завантаження (зокрема оновлення вже показаних даних). */
    loading: current?.version !== version,
    /** Коли дані востаннє прийшли з сервера. */
    loadedAt: current?.loadedAt,
  };
}
