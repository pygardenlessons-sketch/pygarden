// Вітальна плашка для нових гравців: показуємо, доки гравець її не закриє.
// Що закрив — пам'ятаємо в localStorage цього браузера.

import { useSyncExternalStore } from "react";

const KEY = "pygarden.welcome.dismissed";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false; // localStorage недоступний (наприклад, приватний режим) — просто покажемо ще раз
  }
}

let dismissed = typeof localStorage === "undefined" ? false : read();

export const isWelcomeDismissed = () => dismissed;

export function useWelcomeDismissed(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isWelcomeDismissed,
  );
}

export function dismissWelcome(): void {
  dismissed = true;
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // не вдалося зберегти — плашка зникне до перезавантаження сторінки
  }
  for (const listener of listeners) listener();
}
