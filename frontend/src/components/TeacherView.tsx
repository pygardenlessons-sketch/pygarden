// Кабінет вчителя (#teacher, #teacher/<id класу>): класи, учні, їхні зірочки.

import { useState, type FormEvent } from "react";
import { ApiError, api } from "../api/client.ts";
import type { ClassroomDetail, ClassroomSummary, StudentRow } from "../api/types.ts";
import { useApiData } from "../api/useApiData.ts";
import { CHAPTERS, isChapterDone, questsOf } from "../data/course.ts";
import { useAccount } from "../game/account.ts";
import { generatePassword } from "../game/passwords.ts";
import { plural } from "../game/plural.ts";
import { EditClassDialog } from "./EditClassDialog.tsx";
import { EditStudentDialog } from "./EditStudentDialog.tsx";

/** Як часто таблиця класу оновлюється сама. */
const REFRESH_MS = 30_000;

const TOTAL_QUESTS = CHAPTERS.reduce((sum, chapter) => sum + questsOf(chapter).length, 0);

export function TeacherView({ classId }: { classId?: string }) {
  const account = useAccount();

  if (account.status !== "signed-in" || account.me.role !== "teacher") {
    return (
      <main className="page page--narrow">
        <section className="card account-card">
          <h1>Кабінет вчителя</h1>
          <p className="muted">Щоб створювати класи й бачити прогрес учнів, увійди як вчитель.</p>
          <a href="#account" className="button">
            Увійти
          </a>
        </section>
      </main>
    );
  }

  return <Classes selectedId={classId ? Number(classId) : undefined} />;
}

function Classes({ selectedId }: { selectedId?: number }) {
  const { data: classes, error, reload } = useApiData<ClassroomSummary[]>("/api/classes");

  // Якщо клас не обрано — відкрити перший
  const selected = selectedId ?? classes?.[0]?.id;

  return (
    <main className="page page--wide">
      <h1 className="page-title">🏫 Мої класи</h1>
      {error && <p className="form-error">{error}</p>}

      <nav className="zone-tabs" aria-label="Класи">
        {classes?.map((c) => (
          <a
            key={c.id}
            href={`#teacher/${c.id}`}
            className="zone-tab"
            aria-current={c.id === selected ? "page" : undefined}
          >
            {c.name} · {c.student_count}
          </a>
        ))}
      </nav>

      <NewClassForm
        onCreated={(id) => {
          reload();
          location.hash = `#teacher/${id}`;
        }}
      />

      {classes?.length === 0 && (
        <p className="muted empty-note">
          Поки що класів немає. Створи перший клас — і додай до нього учнів.
        </p>
      )}

      {selected !== undefined && (
        <ClassDetail
          key={selected}
          classId={selected}
          onClassesChanged={reload}
          onClassDeleted={() => {
            reload();
            location.hash = "#teacher"; // відкриється перший із класів, що лишились
          }}
        />
      )}

      <FeedbackForm />
    </main>
  );
}

/** «Написати нам»: питання чи повідомлення авторам — прийде їм на пошту. */
function FeedbackForm() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ detail: string }>("POST", "/api/feedback", { text });
      setText("");
      setSent(result.detail);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не вдалося надіслати. Спробуй ще раз.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card feedback-card">
      <form className="form" onSubmit={onSubmit}>
        <h2>✉️ Написати нам</h2>
        <p className="muted">
          Питання, ідея чи помилка в завданні — пиши, відповімо на твою пошту.
        </p>
        <label>
          Повідомлення
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSent(null);
            }}
            rows={4}
            maxLength={5000}
            required
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        {sent && (
          <p className="form-success" role="status">
            {sent}
          </p>
        )}
        <button type="submit" className="button" disabled={busy || !text.trim()}>
          {busy ? "Надсилаємо…" : "Надіслати"}
        </button>
      </form>
    </section>
  );
}

function NewClassForm({ onCreated }: { onCreated: (id: number) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      const created = await api<ClassroomSummary>("POST", "/api/classes", { name });
      setName("");
      setError(null);
      onCreated(created.id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не вдалося створити клас.");
    }
  }

  return (
    <form className="inline-form" onSubmit={onSubmit}>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Назва нового класу, напр. 5-А"
        aria-label="Назва нового класу"
        required
      />
      <button type="submit" className="button button--secondary">
        + Створити клас
      </button>
      {error && <p className="form-error">{error}</p>}
    </form>
  );
}

type ClassDetailProps = {
  classId: number;
  /** Змінилась кількість учнів чи назва — оновити перемикач класів угорі. */
  onClassesChanged: () => void;
  onClassDeleted: () => void;
};

function ClassDetail({ classId, onClassesChanged, onClassDeleted }: ClassDetailProps) {
  // Таблиця оновлюється сама кожні 30 секунд — видно, як учні проходять квести
  const { data: detail, error, reload, loading, loadedAt } = useApiData<ClassroomDetail>(
    `/api/classes/${classId}`,
    { refreshMs: REFRESH_MS },
  );
  // Паролі сховані за замовчуванням: екран вчителя часто видно всьому класу через проєктор
  const [showPasswords, setShowPasswords] = useState(false);
  const [editing, setEditing] = useState<StudentRow | null>(null);
  const [editingClass, setEditingClass] = useState(false);
  // Щойно доданий учень: показуємо його дані для входу, доки вчитель не закриє плашку
  const [newStudentId, setNewStudentId] = useState<number | null>(null);

  if (error) return <p className="form-error">{error}</p>;
  if (!detail) return <p className="muted">Завантажуємо…</p>;

  // Беремо учня з таблиці, а не з моменту створення: якщо вчитель змінив логін чи пароль,
  // плашка покаже нові дані, а якщо видалив учня — зникне
  const newStudent = detail.students.find((s) => s.id === newStudentId);

  return (
    <section className="card class-card">
      <div className="class-header">
        <h2>
          {detail.name}{" "}
          <span className="muted">· {plural(detail.students.length, ["учень", "учні", "учнів"])}</span>
        </h2>
        <div className="class-tools">
          {loadedAt && (
            <span className="muted updated-at">
              Оновлено о {loadedAt.toLocaleTimeString("uk-UA")}
            </span>
          )}
          <button
            type="button"
            className="button button--secondary refresh-button"
            title={`Таблиця оновлюється сама кожні ${REFRESH_MS / 1000} секунд. Якщо не хочеш чекати — натисни, щоб оновити зараз.`}
            disabled={loading}
            onClick={reload}
          >
            {loading ? "Оновлюємо…" : "↻ Оновити"}
          </button>
          <button
            type="button"
            className="button button--secondary passwords-toggle"
            onClick={() => setShowPasswords((show) => !show)}
          >
            {showPasswords ? "🙈 Сховати паролі" : "👁 Показати паролі"}
          </button>
          <button
            type="button"
            className="button button--secondary"
            title="Перейменувати або видалити клас"
            onClick={() => setEditingClass(true)}
          >
            ⚙️ Клас
          </button>
        </div>
      </div>

      {detail.students.length > 0 ? (
        <div className="table-scroll">
          <table className="students-table">
            <thead>
              <tr>
                <th>Учень</th>
                <th>Логін</th>
                <th>Пароль</th>
                <th>Зірочки</th>
                <th>Розділ</th>
                <th>Остання активність</th>
                <th>
                  <span className="visually-hidden">Дії</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {detail.students.map((student) => (
                <StudentTableRow
                  key={student.id}
                  classId={classId}
                  student={student}
                  showPassword={showPasswords}
                  onChanged={reload}
                  onEdit={() => setEditing(student)}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">У класі ще немає учнів. Додай першого нижче.</p>
      )}

      {editingClass && (
        <EditClassDialog
          classroom={detail}
          onClose={(result) => {
            setEditingClass(false);
            if (result === "deleted") onClassDeleted();
            if (result === "renamed") {
              reload();
              onClassesChanged();
            }
          }}
        />
      )}

      {editing && (
        <EditStudentDialog
          key={editing.id}
          classId={classId}
          student={editing}
          onClose={(changed) => {
            setEditing(null);
            if (changed) {
              reload();
              onClassesChanged();
            }
          }}
        />
      )}

      <NewStudentForm
        classId={classId}
        onCreated={(student) => {
          setNewStudentId(student.id);
          reload();
          onClassesChanged();
        }}
      />

      {newStudent && (
        <div className="credentials" role="status">
          <button
            type="button"
            className="icon-button credentials-close"
            aria-label="Закрити"
            title="Закрити"
            onClick={() => setNewStudentId(null)}
          >
            ✕
          </button>
          <p>
            ✅ <strong>{newStudent.display_name}</strong> — у класі. Передай учню дані для входу:
          </p>
          <p className="credentials-values">
            Логін: <code>{newStudent.username}</code>
            {newStudent.password !== null && (
              <>
                {" "}
                · Пароль: <code>{newStudent.password}</code>
              </>
            )}
          </p>
          <p className="muted">Пароль завжди можна подивитися в таблиці — кнопка «👁 Показати паролі».</p>
        </div>
      )}
    </section>
  );
}

type RowProps = {
  classId: number;
  student: StudentRow;
  showPassword: boolean;
  onChanged: () => void;
  onEdit: () => void;
};

function StudentTableRow({ classId, student, showPassword, onChanged, onEdit }: RowProps) {
  const [busy, setBusy] = useState(false);

  async function resetPassword() {
    if (!confirm(`Задати новий пароль для ${student.display_name}? Старий перестане працювати.`)) {
      return;
    }
    setBusy(true);
    try {
      await api("POST", `/api/classes/${classId}/students/${student.id}/password`, {
        password: generatePassword(),
      });
      onChanged();
    } catch (e) {
      alert(e instanceof ApiError ? e.message : "Не вдалося змінити пароль.");
    } finally {
      setBusy(false);
    }
  }

  // На якому розділі учень зараз: перший непройдений
  const chapterIndex = CHAPTERS.findIndex((c) => !isChapterDone(c, student.completed));
  const chapterLabel =
    chapterIndex === -1 ? "Усе пройдено 🎉" : `${chapterIndex + 1}. ${CHAPTERS[chapterIndex]!.title}`;

  return (
    <tr>
      <td className="student-name">{student.display_name}</td>
      <td>
        <code>{student.username}</code>
      </td>
      <td>
        <span className="password-cell">
          {student.password === null ? (
            // Учня додали до того, як гра почала зберігати паролі для вчителя
            <button
              type="button"
              className="icon-button icon-button--text"
              title="Цей пароль не збережено (учня додано раніше). Натисни, щоб задати новий — і він з'явиться тут."
              disabled={busy}
              onClick={() => void resetPassword()}
            >
              🔄 Задати пароль
            </button>
          ) : (
            <>
              <code>{showPassword ? student.password : "••••••"}</code>
              <button
                type="button"
                className="icon-button"
                title="Задати новий пароль"
                aria-label={`Задати новий пароль для ${student.display_name}`}
                disabled={busy}
                onClick={() => void resetPassword()}
              >
                🔄
              </button>
            </>
          )}
        </span>
      </td>
      <td>
        <div className="stars-cell">
          <span>⭐ {student.stars}</span>
          <div className="progress-bar" aria-hidden="true">
            <div style={{ width: `${(student.stars / TOTAL_QUESTS) * 100}%` }} />
          </div>
        </div>
      </td>
      <td>{student.stars === 0 ? "—" : chapterLabel}</td>
      <td className="muted">{student.updated_at ? formatDate(student.updated_at) : "гри ще не було"}</td>
      <td>
        <button
          type="button"
          className="icon-button"
          title="Редагувати учня"
          aria-label={`Редагувати учня ${student.display_name}`}
          onClick={onEdit}
        >
          ✏️
        </button>
      </td>
    </tr>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("uk-UA", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type NewStudentProps = { classId: number; onCreated: (student: StudentRow) => void };

function NewStudentForm({ classId, onCreated }: NewStudentProps) {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState(generatePassword);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    try {
      const student = await api<StudentRow>("POST", `/api/classes/${classId}/students`, {
        display_name: displayName,
        username,
        password,
      });
      setDisplayName("");
      setUsername("");
      setPassword(generatePassword());
      setError(null);
      onCreated(student);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не вдалося додати учня.");
    }
  }

  return (
    <div className="new-student">
      <h3>Додати учня</h3>
      <form className="student-form" onSubmit={onSubmit}>
        <label>
          Ім'я та прізвище
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Тарас Шевчук"
            required
          />
        </label>
        <label>
          Логін (латиницею)
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="taras.sh"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            pattern="[A-Za-z0-9._\-]{3,30}"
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
              minLength={6}
              autoComplete="off"
              spellCheck={false}
              required
            />
            <button
              type="button"
              className="button button--secondary"
              title="Згенерувати інший пароль"
              onClick={() => setPassword(generatePassword())}
            >
              🎲
            </button>
          </span>
        </label>
        <button type="submit" className="button">
          Додати
        </button>
      </form>
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
