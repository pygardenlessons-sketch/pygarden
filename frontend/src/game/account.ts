// Хто зараз грає: гість, учень чи вчитель.
// Компоненти читають це через хук useAccount().

import { useSyncExternalStore } from "react";
import { API_ENABLED, ApiError, api } from "../api/client.ts";
import type { Me } from "../api/types.ts";
import { hasUnsavedChanges, switchToGuest, switchToStudent } from "./progress.ts";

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

async function signedIn(me: Me) {
  if (me.role === "student") await switchToStudent();
  else switchToGuest(); // вчитель грає як гість — його прогрес не зберігається
  set({ status: "signed-in", me });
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
  await signedIn(await api<Me>("POST", "/api/auth/student/login", { username, password }));
}

export async function loginTeacher(email: string, password: string) {
  await signedIn(await api<Me>("POST", "/api/auth/teacher/login", { email, password }));
}

export async function registerTeacher(email: string, name: string, password: string) {
  await signedIn(await api<Me>("POST", "/api/auth/teacher/register", { email, name, password }));
}

/** Новий пароль вчителя за посиланням із листа. Після цього вчитель одразу увійшов. */
export async function resetTeacherPassword(token: string, password: string) {
  await signedIn(await api<Me>("POST", "/api/auth/teacher/reset-password", { token, password }));
}

/** Надіслати вчителю лист із посиланням для нового пароля. Повертає текст для показу. */
export async function requestPasswordReset(email: string): Promise<string> {
  const { detail } = await api<{ detail: string }>("POST", "/api/auth/teacher/forgot-password", {
    email,
  });
  return detail;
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
}
