import type { View } from "../App.tsx";
import { API_ENABLED } from "../api/client.ts";
import { useAccount } from "../game/account.ts";
import { STAR_COUNTER_ID } from "../garden/flying-stars.ts";
import { starBalance, useProgress, useSyncStatus } from "../game/progress.ts";

const TABS: { view: View; label: string }[] = [
  { view: "garden", label: "🌳 Сад" },
  { view: "quests", label: "📜 Квести" },
];

const SYNC_ICONS = {
  saved: { icon: "☁️", title: "Прогрес збережено" },
  saving: { icon: "⏳", title: "Зберігаємо прогрес…" },
  error: { icon: "⚠️", title: "Не вдалося зберегти — спробуємо ще раз автоматично" },
};

export function TopBar({ view }: { view: View }) {
  const progress = useProgress();
  const account = useAccount();
  const syncStatus = useSyncStatus();
  const me = account.status === "signed-in" ? account.me : null;
  const tabs =
    me?.role === "teacher" ? [...TABS, { view: "teacher" as const, label: "🏫 Класи" }] : TABS;

  return (
    <header className="top-bar">
      {/* Логотип веде на головну — у сад */}
      <a className="logo" href="#garden" aria-label="PyGarden — на головну">
        <span className="logo-icon" aria-hidden="true">
          🌱
        </span>
        <span className="logo-text">PyGarden</span>
      </a>
      <nav className="tabs" aria-label="Розділи">
        {tabs.map((tab) => (
          <a
            key={tab.view}
            className="tab"
            href={`#${tab.view}`}
            aria-current={tab.view === view ? "page" : undefined}
          >
            {tab.label}
          </a>
        ))}
      </nav>
      <div className="top-bar-right">
        <span className="stars" id={STAR_COUNTER_ID} aria-label="Зірочки">
          ⭐ {starBalance(progress)}
          {me?.role === "student" && (
            <span className="sync-icon" title={SYNC_ICONS[syncStatus].title}>
              {SYNC_ICONS[syncStatus].icon}
            </span>
          )}
        </span>
        {API_ENABLED && account.status !== "loading" && (
          <a
            href="#account"
            className="account-chip"
            aria-current={view === "account" ? "page" : undefined}
            title={me ? `${me.name} — акаунт` : "Увійти"}
          >
            {me ? (
              <>
                <span aria-hidden="true">{me.role === "teacher" ? "🍎" : "🎒"}</span>
                <span className="account-name">{me.name.split(" ")[0]}</span>
              </>
            ) : (
              "Увійти"
            )}
          </a>
        )}
      </div>
    </header>
  );
}
