// Прогрес гравця.
//
// Гість (без входу) — прогрес зберігається лише в localStorage браузера.
// Учень (увійшов) — прогрес зберігається на сервері, тож його видно з будь-якого
// пристрою й вчитель бачить зірочки.
//
// Компоненти читають прогрес через хук useProgress() і автоматично
// перемальовуються, коли він змінюється.

import { useSyncExternalStore } from "react";
import { api } from "../api/client.ts";
import { ALL_SPOTS } from "../data/course.ts";
import { onOtherTabs, tellOtherTabs } from "./tabs.ts";

export type Progress = {
  /** id пройдених квестів */
  completed: string[];
  /** правильні відповіді, щоб показати їх, коли гравець повернеться до квесту */
  answers: Record<string, string>;
  /** id відновлених ділянок саду */
  unlocked: string[];
};

// v2: курс перебудовано на розділи, тож прогрес прототипу (v1) не переносимо
const GUEST_KEY = "pygarden.progress.v2";
const EMPTY: Progress = { completed: [], answers: {}, unlocked: [] };

function loadGuest(): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "null") as Partial<Progress> | null;
    return {
      completed: saved?.completed ?? [],
      answers: saved?.answers ?? {},
      unlocked: saved?.unlocked ?? [],
    };
  } catch {
    return EMPTY;
  }
}

const isEmpty = (p: Progress) => p.completed.length === 0 && p.unlocked.length === 0;

let mode: "guest" | "student" = "guest";
let state: Progress = typeof localStorage === "undefined" ? EMPTY : loadGuest();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function update(next: Progress) {
  state = next;
  if (mode === "guest") localStorage.setItem(GUEST_KEY, JSON.stringify(state));
  else scheduleSave();
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, () => state);
}

// ---------- Збереження на сервері ----------

export type SyncStatus = "saved" | "saving" | "error";

let syncStatus: SyncStatus = "saved";
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let saving = false;
let dirty = false;

function setSyncStatus(status: SyncStatus) {
  syncStatus = status;
  notify();
}

/** Статус збереження для значка в шапці (лише для учня). */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, () => syncStatus);
}

/** Зберегти трохи згодом: кілька швидких змін підряд — один запит. */
function scheduleSave(delay = 400) {
  dirty = true;
  setSyncStatus("saving");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, delay);
}

async function save(keepalive = false) {
  if (saving || mode !== "student" || !dirty) return;
  saving = true;
  dirty = false;
  try {
    // Сервер об'єднує наш прогрес зі збереженим і повертає результат — у ньому можуть
    // бути квести, пройдені в іншій вкладці чи на іншому пристрої
    const merged = await api<Progress>("PUT", "/api/progress", state, { keepalive });
    if (!dirty && mode === "student") state = merged;
    setSyncStatus(dirty ? "saving" : "saved");
    tellOtherTabs("progress-saved");
  } catch {
    dirty = true;
    setSyncStatus("error");
    saveTimer = setTimeout(save, 5000); // спробувати ще раз
  } finally {
    saving = false;
    if (dirty && syncStatus !== "error") void save();
  }
}

// Закриваючи вкладку, встигнути надіслати незбережені зміни
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (dirty) void save(true);
  });
}

// ---------- Кілька вкладок ----------

/**
 * Учень: взяти найсвіжіший прогрес із сервера — наприклад, коли повертаємось у
 * вкладку, а тим часом квести проходили в іншій вкладці чи на іншому пристрої.
 * Якщо в цій вкладці є незбережені зміни — не чіпаємо: спершу їх треба зберегти.
 */
export async function refreshFromServer(): Promise<void> {
  if (mode !== "student" || dirty || saving) return;
  const server = await api<Progress>("GET", "/api/progress");
  if (mode !== "student" || dirty || saving) return; // поки чекали, щось змінилось
  state = server;
  notify();
}

if (typeof window !== "undefined") {
  // Інша вкладка зберегла прогрес учня — підтягуємо його, щоб не затерти старою версією
  onOtherTabs((message) => {
    if (message === "progress-saved") void refreshFromServer().catch(() => {});
  });
  // Гість: прогрес у localStorage спільний для всіх вкладок — показуємо свіжий
  window.addEventListener("storage", (event) => {
    if (event.key === GUEST_KEY && mode === "guest") {
      state = loadGuest();
      notify();
    }
  });
}

// ---------- Перемикання між гостем і учнем (викликає account.ts) ----------

/**
 * Учень увійшов: завантажити його прогрес із сервера.
 * Якщо в акаунті ще нічого немає, а гість у цьому браузері вже щось пройшов —
 * переносимо гостьовий прогрес в акаунт і очищаємо гостьовий (на шкільному
 * комп'ютері наступний учень почне з чистого аркуша).
 */
export async function switchToStudent(): Promise<void> {
  const server = await api<Progress>("GET", "/api/progress");
  const guest = loadGuest();
  mode = "student";
  if (isEmpty(server) && !isEmpty(guest)) {
    state = guest;
    localStorage.removeItem(GUEST_KEY);
    await api("PUT", "/api/progress", state);
  } else {
    state = server;
  }
  setSyncStatus("saved");
}

/** Вихід або вчитель: повернутися до прогресу гостя в цьому браузері. */
export function switchToGuest(): void {
  clearTimeout(saveTimer);
  dirty = false;
  mode = "guest";
  state = loadGuest();
  notify();
}

/** Чи є незбережені зміни (щоб попередити перед виходом). */
export const hasUnsavedChanges = () => mode === "student" && (dirty || saving);

// ---------- Розрахунки (чисті функції — легко тестувати) ----------

/** Скільки зірочок можна витратити: зароблені мінус витрачені на сад. */
export function starBalance(progress: Progress): number {
  const spent = ALL_SPOTS.filter((spot) => progress.unlocked.includes(spot.id)).reduce(
    (sum, spot) => sum + spot.cost,
    0,
  );
  return progress.completed.length - spent;
}

// ---------- Дії гравця ----------

export function completeQuest(questId: string, answer: string) {
  update({
    ...state,
    completed: state.completed.includes(questId) ? state.completed : [...state.completed, questId],
    answers: { ...state.answers, [questId]: answer },
  });
}

/** Відновити ділянку саду. Повертає false, якщо зірочок не вистачає. */
export function unlockSpot(spotId: string): boolean {
  const spot = ALL_SPOTS.find((s) => s.id === spotId);
  if (!spot || state.unlocked.includes(spotId) || starBalance(state) < spot.cost) return false;
  update({ ...state, unlocked: [...state.unlocked, spotId] });
  return true;
}
