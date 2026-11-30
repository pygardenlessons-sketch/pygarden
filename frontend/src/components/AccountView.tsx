// Екран акаунта (#account): вхід учня, вхід і реєстрація вчителя,
// а коли вже увійшов — хто ти і кнопка «Вийти».

import { useState, type FormEvent } from "react";
import { ApiError } from "../api/client.ts";
import {
  deleteTeacherAccount,
  loginStudent,
  loginTeacher,
  logout,
  registerTeacher,
  requestPasswordReset,
  useAccount,
} from "../game/account.ts";

type Tab = "student" | "teacher-login" | "teacher-register" | "teacher-forgot";

export function AccountView() {
  const account = useAccount();

  if (account.status === "signed-in") {
    const { me } = account;
    return (
      <main className="page page--narrow">
        <section className="card account-card">
          <p className="account-emoji" aria-hidden="true">
            {me.role === "teacher" ? "🍎" : "🎒"}
          </p>
          <h1>Привіт, {me.name}!</h1>
          <p className="muted">
            {me.role === "teacher"
              ? `Це акаунт вчителя (${me.login}).`
              : `Це акаунт учня (логін ${me.login}). Прогрес зберігається на сервері — грати можна з будь-якого пристрою.`}
          </p>
          <div className="actions actions--center">
            {me.role === "teacher" ? (
              <a href="#teacher" className="button">
                🏫 Мої класи
              </a>
            ) : (
              <a href="#garden" className="button">
                🌳 До саду
              </a>
            )}
            <button type="button" className="button button--secondary" onClick={() => void logout()}>
              Вийти
            </button>
          </div>
          {me.role === "teacher" && <DeleteAccount />}
        </section>
      </main>
    );
  }

  return <SignIn />;
}

/** Видалити акаунт вчителя: спершу розгорнути, потім підтвердити паролем. */
function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const ok = confirm(
      "Видалити акаунт назавжди? Разом із ним зникнуть усі твої класи, учні та їхній прогрес. " +
        "Цю дію не можна скасувати.",
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await deleteTeacherAccount(password);
      location.hash = "#garden";
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не вдалося видалити акаунт.");
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <p className="danger-zone-toggle">
        <button type="button" className="link-button" onClick={() => setOpen(true)}>
          Видалити акаунт
        </button>
      </p>
    );
  }

  return (
    <form className="form danger-zone" onSubmit={onSubmit}>
      <h2>Видалити акаунт</h2>
      <p className="muted">
        Буде видалено твій акаунт, усі класи, учнів та їхній прогрес. Учні більше не зможуть
        увійти. Щоб підтвердити, введи свій пароль.
      </p>
      <label>
        Пароль
        <input
          type="password"
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <div className="actions">
        <button type="submit" className="button button--danger" disabled={busy}>
          {busy ? "Видаляємо…" : "🗑 Видалити назавжди"}
        </button>
        <button type="button" className="button button--secondary" onClick={() => setOpen(false)}>
          Скасувати
        </button>
      </div>
    </form>
  );
}

function SignIn() {
  const [tab, setTab] = useState<Tab>("student");

  return (
    <main className="page page--narrow">
      <section className="card account-card">
        <div className="segmented" role="tablist" aria-label="Хто ти?">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "student"}
            onClick={() => setTab("student")}
          >
            🎒 Я учень
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab !== "student"}
            onClick={() => setTab("teacher-login")}
          >
            🍎 Я вчитель
          </button>
        </div>

        {tab === "student" && <StudentForm />}
        {tab === "teacher-login" && (
          <TeacherLoginForm
            onRegister={() => setTab("teacher-register")}
            onForgot={() => setTab("teacher-forgot")}
          />
        )}
        {tab === "teacher-forgot" && <ForgotPasswordForm onLogin={() => setTab("teacher-login")} />}
        {tab === "teacher-register" && <TeacherRegisterForm onLogin={() => setTab("teacher-login")} />}
      </section>
    </main>
  );
}

/** Спільна логіка форм: блокування кнопки, показ помилки, перехід після входу. */
function useSubmit(action: () => Promise<void>, redirectTo: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await action();
      location.hash = redirectTo;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Щось пішло не так. Спробуй ще раз.");
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, onSubmit };
}

function StudentForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, onSubmit } = useSubmit(() => loginStudent(username, password), "#garden");

  return (
    <form className="form" onSubmit={onSubmit}>
      <h1>Вхід для учня</h1>
      <p className="muted">Логін і пароль тобі дав вчитель.</p>
      <label>
        Логін
        <input
          name="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          required
        />
      </label>
      <label>
        Пароль
        <input
          type="password"
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <button type="submit" className="button" disabled={busy}>
        {busy ? "Входимо…" : "Увійти"}
      </button>
    </form>
  );
}

function TeacherLoginForm({ onRegister, onForgot }: { onRegister: () => void; onForgot: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, onSubmit } = useSubmit(() => loginTeacher(email, password), "#teacher");

  return (
    <form className="form" onSubmit={onSubmit}>
      <h1>Вхід для вчителя</h1>
      <label>
        Пошта
        <input
          type="email"
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          // "username", а не "email": це логін, і менеджер паролів має зберегти саме його
          autoComplete="username"
          required
        />
      </label>
      <label>
        Пароль
        <input
          type="password"
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <button type="submit" className="button" disabled={busy}>
        {busy ? "Входимо…" : "Увійти"}
      </button>
      <p className="muted form-switch">
        <button type="button" className="link-button" onClick={onForgot}>
          Забули пароль?
        </button>
      </p>
      <p className="muted form-switch">
        Ще немає акаунта?{" "}
        <button type="button" className="link-button" onClick={onRegister}>
          Зареєструватися
        </button>
      </p>
    </form>
  );
}

function ForgotPasswordForm({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setSent(await requestPasswordReset(email));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Щось пішло не так. Спробуй ще раз.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <h1>Новий пароль</h1>
      {sent ? (
        <>
          <p className="form-note">📬 {sent}</p>
          <p className="muted">
            Відкрий посилання з листа — воно діє 1 годину. Листа немає? Перевір папку «Спам» або
            спробуй ще раз за кілька хвилин.
          </p>
        </>
      ) : (
        <>
          <p className="muted">
            Впиши пошту свого акаунта вчителя — надішлемо на неї посилання для нового пароля.
          </p>
          <label>
            Пошта
            <input
              type="email"
              name="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <button type="submit" className="button" disabled={busy}>
            {busy ? "Надсилаємо…" : "Надіслати посилання"}
          </button>
        </>
      )}
      <p className="muted form-switch">
        <button type="button" className="link-button" onClick={onLogin}>
          ← Повернутися до входу
        </button>
      </p>
    </form>
  );
}

function TeacherRegisterForm({ onLogin }: { onLogin: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, onSubmit } = useSubmit(
    () => registerTeacher(email, name, password),
    "#teacher",
  );

  return (
    <form className="form" onSubmit={onSubmit}>
      <h1>Реєстрація вчителя</h1>
      <p className="muted">Створюй класи, додавай учнів і стеж за їхнім прогресом.</p>
      <label>
        Ім'я (його бачитимуть учні)
        <input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          placeholder="Олена Петрівна"
          required
        />
      </label>
      <label>
        Пошта
        <input
          type="email"
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          // "username", а не "email": це логін, і менеджер паролів має зберегти саме його
          autoComplete="username"
          required
        />
      </label>
      <label>
        Пароль (щонайменше 8 символів)
        <input
          type="password"
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          minLength={8}
          required
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <p className="muted form-note-small">
        Реєструючись, ти погоджуєшся з{" "}
        <a href="#privacy" target="_blank" rel="noopener">
          політикою конфіденційності
        </a>
        . Учнів до класу додавай лише тоді, коли маєш на це згоду батьків або рішення школи.
      </p>
      <button type="submit" className="button" disabled={busy}>
        {busy ? "Реєструємо…" : "Зареєструватися"}
      </button>
      <p className="muted form-switch">
        Уже є акаунт?{" "}
        <button type="button" className="link-button" onClick={onLogin}>
          Увійти
        </button>
      </p>
    </form>
  );
}
