// Діалог «Налаштування класу»: перейменувати або видалити клас.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, api } from "../api/client.ts";
import type { ClassroomDetail } from "../api/types.ts";
import { plural } from "../game/plural.ts";

type Props = {
  classroom: ClassroomDetail;
  /** Закрити діалог: "renamed" / "deleted" — що змінилось, null — нічого. */
  onClose: (result: "renamed" | "deleted" | null) => void;
};

export function EditClassDialog({ classroom, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(classroom.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const url = `/api/classes/${classroom.id}`;
  const studentCount = classroom.students.length;

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (name.trim() === classroom.name) return onClose(null);
    await run(() => api("PATCH", url, { name }), "renamed");
  }

  async function remove() {
    const students =
      studentCount === 0
        ? "У класі немає учнів."
        : `Разом із ним буде видалено ${plural(studentCount, ["учня", "учнів", "учнів"])} ` +
          "і весь прогрес гри. Увійти за логінами з цього класу вже не вийде.";
    const ok = confirm(`Видалити клас «${classroom.name}»? ${students} Цю дію не можна скасувати.`);
    if (ok) await run(() => api("DELETE", url), "deleted");
  }

  async function run(action: () => Promise<unknown>, result: "renamed" | "deleted") {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose(result);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не вдалося зберегти зміни.");
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialogRef} className="dialog edit-dialog" onClose={() => onClose(null)}>
      <form className="form" onSubmit={save}>
        <h2>Налаштування класу</h2>
        <label>
          Назва класу
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </label>
        {error && <p className="form-error">{error}</p>}

        <div className="actions">
          <button type="submit" className="button" disabled={busy}>
            Зберегти
          </button>
          <button
            type="button"
            className="button button--secondary"
            disabled={busy}
            onClick={() => onClose(null)}
          >
            Скасувати
          </button>
          <button
            type="button"
            className="button button--danger"
            disabled={busy}
            onClick={() => void remove()}
          >
            🗑 Видалити клас
          </button>
        </div>
      </form>
    </dialog>
  );
}
