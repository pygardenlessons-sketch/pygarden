// Діалог «Редагувати учня»: ім'я, логін, пароль і видалення.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "../api/client.ts";
import type { StudentRow } from "../api/types.ts";
import { generatePassword } from "../game/passwords.ts";

type Props = {
  classId: number;
  student: StudentRow;
  /** Закрити діалог; changed — чи треба оновити таблицю. */
  onClose: (changed: boolean) => void;
};

export function EditStudentDialog({ classId, student, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [displayName, setDisplayName] = useState(student.display_name);
  const [username, setUsername] = useState(student.username);
  const [password, setPassword] = useState(student.password ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const url = `/api/classes/${classId}/students/${student.id}`;

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    // Надсилаємо лише те, що змінилось
    const changes: Record<string, string> = {};
    if (displayName.trim() !== student.display_name) changes.display_name = displayName;
    if (username.trim().toLowerCase() !== student.username) changes.username = username;
    if (password && password !== student.password) changes.password = password;

    if (Object.keys(changes).length === 0) {
      onClose(false);
      return;
    }
    await run(() => api("PATCH", url, changes));
  }

  async function remove() {
    const ok = confirm(
      `Видалити учня «${student.display_name}»? Увесь прогрес (⭐ ${student.stars}) буде втрачено, ` +
        "і цю дію не можна скасувати.",
    );
    if (ok) await run(() => api("DELETE", url));
  }

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не вдалося зберегти зміни.");
      setBusy(false);
    }
  }

  const passwordChanged = password !== "" && password !== student.password;

  return (
    <dialog ref={dialogRef} className="dialog edit-dialog" onClose={() => onClose(false)}>
      <form className="form" onSubmit={save}>
        <h2>Редагувати учня</h2>
        <label>
          Ім'я та прізвище
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label>
          Логін (латиницею)
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            pattern="\s*[A-Za-z0-9._\-]{3,30}\s*"
            title="Від 3 до 30 символів: латинські літери, цифри, крапка, дефіс або підкреслення"
            required
          />
        </label>
        <label>
          Пароль
          <span className="password-field">
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={student.password === null ? "Не збережено — впиши новий" : undefined}
              minLength={6}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              className="button button--secondary"
              title="Згенерувати новий пароль"
              onClick={() => setPassword(generatePassword())}
            >
              🎲
            </button>
          </span>
        </label>
        {passwordChanged && (
          <p className="form-note">
            Після збереження учня буде розлогінено на всіх пристроях — увійти можна з новим паролем.
          </p>
        )}
        {error && <p className="form-error">{error}</p>}

        <div className="actions">
          <button type="submit" className="button" disabled={busy}>
            Зберегти
          </button>
          <button
            type="button"
            className="button button--secondary"
            disabled={busy}
            onClick={() => onClose(false)}
          >
            Скасувати
          </button>
          <button
            type="button"
            className="button button--danger"
            disabled={busy}
            onClick={() => void remove()}
          >
            🗑 Видалити учня
          </button>
        </div>
      </form>
    </dialog>
  );
}
