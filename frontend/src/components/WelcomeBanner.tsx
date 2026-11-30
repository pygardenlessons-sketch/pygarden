// Вітальна плашка над садом: що це за гра і з чого почати.
// Бачать її лише новачки (див. умову в GardenView) і лише доти, доки не закриють.
// Заодно це текст для пошукових систем: робот Google щоразу заходить «уперше».

import { API_ENABLED } from "../api/client.ts";
import { CHAPTERS } from "../data/course.ts";
import { dismissWelcome } from "../game/welcome.ts";

export function WelcomeBanner() {
  const firstChapter = CHAPTERS[0]!;

  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <button
        type="button"
        className="icon-button welcome-close"
        aria-label="Закрити привітання"
        title="Закрити"
        onClick={dismissWelcome}
      >
        ✕
      </button>
      <h1 id="welcome-title">Вітаємо в PyGarden! 🌱</h1>
      <p className="welcome-lead">
        Безкоштовна гра, у якій ти вчишся програмувати на <strong>Python</strong> з нуля — прямо в
        браузері, нічого не треба встановлювати.
      </p>
      <ul className="welcome-steps">
        <li>
          <span aria-hidden="true">📜</span> Проходь квести: допиши пропущене в коді, вгадай, що
          він виведе, або напиши програму сам.
        </li>
        <li>
          <span aria-hidden="true">⭐</span> За кожен розв'язаний квест отримуй зірочку.
        </li>
        <li>
          <span aria-hidden="true">🌳</span> Витрачай зірочки, щоб відновлювати занедбаний сад —
          зону за зоною, розділ за розділом.
        </li>
        {API_ENABLED && (
          <li>
            <span aria-hidden="true">🍎</span> Вчитель? <a href="#account">Створи клас</a> і стеж за
            прогресом учнів.
          </li>
        )}
      </ul>
      <div className="welcome-actions">
        <a href={`#quests/${firstChapter.id}`} className="button" onClick={dismissWelcome}>
          Почати перший квест →
        </a>
        <button type="button" className="button button--secondary" onClick={dismissWelcome}>
          Спершу роздивлюся сад
        </button>
      </div>
    </section>
  );
}
