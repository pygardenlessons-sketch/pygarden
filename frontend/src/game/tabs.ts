// Зв'язок між вкладками сайту в одному браузері (BroadcastChannel).
// Коли в одній вкладці увійшли, вийшли чи зберегли прогрес — інші вкладки
// дізнаються про це одразу й оновлюють те, що показують.

export type TabMessage = "account-changed" | "progress-saved";

const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("pygarden");

/** Повідомити інші вкладки (сама вкладка-відправник свого повідомлення не отримує). */
export function tellOtherTabs(message: TabMessage): void {
  channel?.postMessage(message);
}

export function onOtherTabs(listener: (message: TabMessage) => void): void {
  channel?.addEventListener("message", (event: MessageEvent<TabMessage>) => listener(event.data));
}
