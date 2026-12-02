// Головний компонент: шапка й екрани гри.
// Екран обирається за адресою:
//   #garden            — сад (зона поточного розділу)
//   #garden/variables  — зона розділу «Змінні»
//   #quests            — список розділів
//   #quests/variables  — проходження розділу «Змінні»
//   #account           — вхід / мій акаунт
//   #teacher/3         — кабінет вчителя, клас з id 3
//   #reset/<код>       — новий пароль вчителя за посиланням із листа
//   #privacy           — політика конфіденційності
// Тож кнопка «Назад» у браузері й телефоні працює як очікується.

import { useEffect, useSyncExternalStore } from "react";
import { AccountView } from "./components/AccountView.tsx";
import { Footer } from "./components/Footer.tsx";
import { GardenView } from "./components/GardenView.tsx";
import { PrivacyView } from "./components/PrivacyView.tsx";
import { QuestsView } from "./components/QuestsView.tsx";
import { ResetPasswordView } from "./components/ResetPasswordView.tsx";
import { TeacherView } from "./components/TeacherView.tsx";
import { TopBar } from "./components/TopBar.tsx";
import { useAccount } from "./game/account.ts";
import { SCROLL_AREA_ID, scrollToTop } from "./scroll.ts";

const VIEWS = ["garden", "quests", "account", "teacher", "reset", "privacy"] as const;
export type View = (typeof VIEWS)[number];

function subscribeToHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function parseHash(hash: string): { view: View; id?: string } {
  const [name, id] = hash.replace(/^#/, "").split("/");
  const view = VIEWS.find((v) => v === name) ?? "garden";
  return { view, id: id || undefined };
}

export default function App() {
  const hash = useSyncExternalStore(subscribeToHash, () => location.hash);
  const { view, id } = parseHash(hash);
  const account = useAccount();

  useEffect(() => {
    scrollToTop();
  }, [hash]);

  return (
    <>
      <TopBar view={view} />
      {/* Прокручується лише ця область — шапка завжди на місці й на всю ширину */}
      <div
        className={view === "garden" ? "scroll-area scroll-area--garden" : "scroll-area"}
        id={SCROLL_AREA_ID}
      >
        {/* Екран займає щонайменше всю висоту — тоді футер завжди внизу */}
        <div className="view">
        {view === "privacy" ? (
          <PrivacyView />
        ) : account.status === "loading" ? (
          <main className="page">
            <p className="muted">Завантажуємо…</p>
          </main>
        ) : view === "garden" ? (
          <GardenView zoneId={id} />
        ) : view === "quests" ? (
          <QuestsView chapterId={id} />
        ) : view === "account" ? (
          <AccountView />
        ) : view === "reset" ? (
          <ResetPasswordView token={id} />
        ) : (
          <TeacherView classId={id} />
        )}
        </div>
        {/* Сад — карта на весь екран, футер там не потрібен */}
        {view !== "garden" && <Footer />}
      </div>
    </>
  );
}
