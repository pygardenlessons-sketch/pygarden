// Сторінка за посиланням із листа (#reset/<токен>): вчитель задає новий пароль.

import { useState, type FormEvent } from "react";
import { ApiError } from "../api/client.ts";
import { resetTeacherPassword } from "../game/account.ts";

export function ResetPasswordView({ token }: { token?: string }) {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    if (password !== repeat) {
      setError("Паролі не збігаються — введи однаковий пароль двічі.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await resetTeacherPassword(token, password);
      // replace: щоб кнопка «Назад» не повертала на сторінку з уже використаним посиланням
      location.replace("#teacher");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Щось пішло не так. Спробуй ще раз.");
      setBusy(false);
    }
  }

  return (
    <main className="page page--narrow">
      <section className="card account-card">
        <form className="form" onSubmit={onSubmit}>
          <h1>Новий пароль</h1>
          {!token ? (
            <p className="form-error">
              У посиланні немає коду. Відкрий посилання з листа повністю або попроси новий лист
              на сторінці <a href="#account">входу</a>.
            </p>
          ) : (
            <>
              <p className="muted">Придумай новий пароль до кабінету вчителя.</p>
              <label>
                Новий пароль (щонайменше 8 символів)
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
              <label>
                Повтори пароль
                <input
                  type="password"
                  name="password-repeat"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>
              {error && <p className="form-error">{error}</p>}
              <button type="submit" className="button" disabled={busy}>
                {busy ? "Зберігаємо…" : "Зберегти й увійти"}
              </button>
            </>
          )}
        </form>
      </section>
    </main>
  );
}
