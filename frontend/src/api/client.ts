// Звернення до бекенду (FastAPI).
//
// Локально (npm run dev) Vite пересилає запити /api на http://localhost:8000
// (див. vite.config.ts). На сайті адресу API задає змінна VITE_API_URL під час
// збирання; якщо її немає, вхід вимкнено і гра працює лише з прогресом у браузері.

const configured = import.meta.env.VITE_API_URL as string | undefined;

/** Чи є бекенд, до якого можна звертатися. */
export const API_ENABLED = import.meta.env.DEV || Boolean(configured);

const BASE = configured?.replace(/\/$/, "") ?? "";

/** Помилка від API з повідомленням для людини (українською, від бекенду). */
export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export async function api<T>(
  method: Method,
  path: string,
  body?: unknown,
  options: { keepalive?: boolean } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method,
      credentials: "include", // надсилати cookie сесії
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      keepalive: options.keepalive,
    });
  } catch {
    throw new ApiError(0, "Немає зв'язку з сервером. Перевір інтернет і спробуй ще раз.");
  }

  if (response.status === 204) return undefined as T;
  // Якщо замість API відповів щось інше (наприклад, сам сайт віддав HTML) — це не наш сервер
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new ApiError(0, "Сервер гри зараз недоступний. Спробуй трохи згодом.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, errorMessage(response.status, data));
  return data as T;
}

/** Перетворити відповідь FastAPI з помилкою на зрозуміле повідомлення. */
function errorMessage(status: number, data: unknown): string {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  // 422: Pydantic повертає список помилок полів
  if (Array.isArray(detail)) {
    const field = (detail[0] as { loc?: unknown[] } | undefined)?.loc?.at(-1);
    return FIELD_HINTS[String(field)] ?? "Перевір, чи правильно заповнені всі поля.";
  }
  return status >= 500 ? "На сервері щось зламалося. Спробуй трохи згодом." : "Щось пішло не так.";
}

const FIELD_HINTS: Record<string, string> = {
  email: "Перевір пошту — схоже, в ній помилка.",
  password: "Пароль закороткий: для вчителя — щонайменше 8 символів, для учня — 6.",
  username:
    "Логін — від 3 до 30 символів: латинські літери, цифри, крапка, дефіс або підкреслення.",
  name: "Впиши ім'я.",
  display_name: "Впиши ім'я учня.",
};
