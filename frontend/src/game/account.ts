// Хто зараз грає: гість, учень чи вчитель.
// Компоненти читають це через хук useAccount().

import { useSyncExternalStore } from "react";
import { API_ENABLED, ApiError, api } from "../api/client.ts";
import type { Me } from "../api/types.ts";
import {
  hasUnsavedChanges,
  refreshFromServer,
  switchToGuest,
  switchToStudent,
} from "./progress.ts";
import { onOtherTabs, tellOtherTabs } from "./tabs.ts";

export type Account =
  | { status: "loading" }
  | { status: "guest" }
  | { status: "signed-in"; me: Me };

let account: Account = API_ENABLED ? { status: "loading" } : { status: "guest" };
const listeners = new Set<() => void>();

function set(next: Account) {
  account = next;
  for (const listener of listeners) listener();
}

export function useAccount(): Account {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => account,
  );
}

/**
 * Грає гість, якого обмежує GUEST_CHAPTERS: на сайті, де можна увійти, але ще не увійшли.
 * Вчитель грає як гість, але бачить увесь курс; без сервера (API вимкнено) обмежень немає.
 */
export function useIsGuest(): boolean {
  const account = useAccount();
  return API_ENABLED && account.status === "guest";
}

async function signedIn(me: Me) {
  if (me.role === "student") await switchToStudent();
  else switchToGuest(); // вчитель грає як гість — його прогрес не зберігається
  set({ status: "signed-in", me });
}

/** Увійшли в цій вкладці — сказати іншим вкладкам, щоб теж оновились. */
async function signedInHere(me: Me) {
  await signedIn(me);
  tellOtherTabs("account-changed");
}

const sameUser = (a: Account, me: Me | null) =>
  a.status === "signed-in" ? me?.role === a.me.role && me?.id === a.me.id : me === null;

let refreshing: Promise<void> | null = null;

/**
 * Перевірити, хто зараз увійшов (cookie спільна для всіх вкладок): якщо в іншій
 * вкладці увійшли чи вийшли — показати це й тут. Якщо той самий учень — підтягнути
 * його свіжий прогрес.
 */
export function refreshAccount(): Promise<void> {
  if (!API_ENABLED || account.status === "loading") return Promise.resolve();
  refreshing ??= (async () => {
    try {
      const me = await api<Me | null>("GET", "/api/auth/me");
      if (!sameUser(account, me)) {
        if (me) await signedIn(me);
        else {
          switchToGuest();
          set({ status: "guest" });
        }
      } else if (me?.role === "student") {
        await refreshFromServer();
      }
    } catch {
      // Сервер недоступний — лишаємо як є, спробуємо наступного разу
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

if (typeof window !== "undefined") {
  onOtherTabs((message) => {
    if (message === "account-changed") void refreshAccount();
  });
  // Повернулись у вкладку — раптом тим часом увійшли/вийшли деінде або грали на іншому пристрої
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshAccount();
  });
}

/** При відкритті сайту: перевірити, чи гравець уже увійшов раніше. */
export async function initAccount(): Promise<void> {
  if (!API_ENABLED) return;
  try {
    // null — гість (ще не входив або вхід завершився)
    const me = await api<Me | null>("GET", "/api/auth/me");
    if (me) return await signedIn(me);
  } catch {
    // Сервер недоступний — граємо як гість
  }
  switchToGuest();
  set({ status: "guest" });
}

export async function loginStudent(username: string, password: string) {
  await signedInHere(await api<Me>("POST", "/api/auth/student/login", { username, password }));
}

export async function loginTeacher(email: string, password: string) {
  await signedInHere(await api<Me>("POST", "/api/auth/teacher/login", { email, password }));
}

export async function registerTeacher(email: string, name: string, password: string) {
  await signedInHere(await api<Me>("POST", "/api/auth/teacher/register", { email, name, password }));
}

/** Новий пароль вчителя за посиланням із листа. Після цього вчитель одразу увійшов. */
export async function resetTeacherPassword(token: string, password: string) {
  await signedInHere(await api<Me>("POST", "/api/auth/teacher/reset-password", { token, password }));
}

/** Надіслати вчителю лист із посиланням для нового пароля. Повертає текст для показу. */
export async function requestPasswordReset(email: string): Promise<string> {
  const { detail } = await api<{ detail: string }>("POST", "/api/auth/teacher/forgot-password", {
    email,
  });
  return detail;
}

/** Видалити акаунт вчителя (з усіма класами й учнями). Потрібен пароль. */
export async function deleteTeacherAccount(password: string) {
  await api("POST", "/api/auth/teacher/delete-account", { password });
  switchToGuest();
  set({ status: "guest" });
  tellOtherTabs("account-changed");
}

export async function logout() {
  if (
    hasUnsavedChanges() &&
    !confirm("Останні зміни ще зберігаються. Все одно вийти? Їх може бути втрачено.")
  ) {
    return;
  }
  try {
    await api("POST", "/api/auth/logout");
  } catch (error) {
    // Навіть якщо сервер недоступний, у цьому браузері виходимо
    if (!(error instanceof ApiError)) throw error;
  }
  switchToGuest();
  set({ status: "guest" });
  tellOtherTabs("account-changed");
}
