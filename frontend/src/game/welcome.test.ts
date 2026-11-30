import { beforeEach, describe, expect, it, vi } from "vitest";

describe("welcome banner", () => {
  beforeEach(() => {
    vi.resetModules();
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
  });

  it("is remembered as dismissed after closing", async () => {
    const welcome = await import("./welcome.ts");
    expect(welcome.isWelcomeDismissed()).toBe(false);
    welcome.dismissWelcome();
    expect(welcome.isWelcomeDismissed()).toBe(true);

    // Наступне відкриття сайту: модуль читає збережений стан заново
    vi.resetModules();
    const reopened = await import("./welcome.ts");
    expect(reopened.isWelcomeDismissed()).toBe(true);
  });
});
