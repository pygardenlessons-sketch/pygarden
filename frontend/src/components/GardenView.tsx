// Екран саду: уся карта саду на весь екран під шапкою. Карту тягнуть мишкою чи
// пальцем, кожен розділ курсу — окрема зона-галявина з зарослими ділянками,
// які гравець відновлює за зірочки. Малює карту PixiJS (див. garden/scene.ts).

import { useMemo, useState } from "react";
import {
  CHAPTERS,
  currentChapter,
  findChapter,
  isChapterOpen,
  needsSignIn,
  SIGN_IN_TEXT,
} from "../data/course.ts";
import type { Chapter, GardenSpot } from "../data/types.ts";
import { useAccount, useIsGuest } from "../game/account.ts";
import { starBalance, unlockSpot, useProgress, type Progress } from "../game/progress.ts";
import { useWelcomeDismissed } from "../game/welcome.ts";
import { PixiGarden } from "../garden/PixiGarden.tsx";
import type { ZoneInfo } from "../garden/scene.ts";
import { UnlockDialog } from "./UnlockDialog.tsx";
import { WelcomeBanner } from "./WelcomeBanner.tsx";

/** З якої зони почати: перша відкрита, де ще є що відновлювати, або поточна. */
function startChapter(progress: Progress, guest: boolean): Chapter {
  return (
    CHAPTERS.find(
      (c) =>
        isChapterOpen(c, progress.completed, guest) &&
        c.zone.spots.some((spot) => !progress.unlocked.includes(spot.id)),
    ) ?? currentChapter(progress.completed, guest)
  );
}

const chapterOfSpot = (spot: GardenSpot) =>
  CHAPTERS.find((c) => c.zone.spots.includes(spot)) ?? CHAPTERS[0]!;

export function GardenView({ zoneId }: { zoneId?: string }) {
  const progress = useProgress();
  const balance = starBalance(progress);
  const [selected, setSelected] = useState<GardenSpot | null>(null);
  const account = useAccount();
  const guest = useIsGuest();
  const welcomeDismissed = useWelcomeDismissed();

  // Привітання — лише для новачків: ще нічого не пройшли й не закривали плашку.
  // Вчителю воно ні до чого — він прийшов дивитися на клас.
  const isNewPlayer = progress.completed.length === 0 && progress.unlocked.length === 0;
  const isTeacher = account.status === "signed-in" && account.me.role === "teacher";
  const showWelcome = isNewPlayer && !isTeacher && !welcomeDismissed;

  // Які зони відкриті. Карта будується заново лише тоді, коли це змінюється.
  const openKey = CHAPTERS.map((c) => (isChapterOpen(c, progress.completed, guest) ? 1 : 0)).join("");
  const zones = useMemo<ZoneInfo[]>(
    () =>
      CHAPTERS.map((c, i) => ({
        id: c.id,
        number: i + 1,
        name: c.zone.name,
        emoji: c.zone.emoji,
        open: openKey[i] === "1",
        spots: c.zone.spots,
      })),
    [openKey],
  );

  // Куди летить камера: зона з адреси (#garden/variables) або та, з якої варто почати.
  // Закриту зону з адреси не показуємо — летимо до початкової.
  const requested = findChapter(zoneId);
  const initial =
    requested && isChapterOpen(requested, progress.completed, guest)
      ? requested
      : startChapter(progress, guest);
  const [focus, setFocus] = useState({ zoneId: initial.id });
  // Адреса змінилась (наприклад, перейшли за посиланням #garden/numbers) — летимо туди
  const [addressZone, setAddressZone] = useState(zoneId);
  if (zoneId !== addressZone) {
    setAddressZone(zoneId);
    if (requested) setFocus({ zoneId: requested.id });
  }

  // Зона посередині екрана — для підказки внизу й адреси сторінки
  const [visibleId, setVisibleId] = useState(initial.id);
  const visible = findChapter(visibleId) ?? initial;
  const [lockedNote, setLockedNote] = useState<string | null>(null);

  function handleFocus(id: string) {
    setVisibleId(id);
    setLockedNote(null);
    // Адреса без події hashchange: камеру це не рухає, але «Назад» і посилання працюють
    history.replaceState(null, "", `#garden/${id}`);
  }

  function handleLockedZone(id: string) {
    const index = CHAPTERS.findIndex((c) => c.id === id);
    const chapter = CHAPTERS[index]!;
    setLockedNote(
      `Зона «${chapter.zone.name}» поки в тумані. ` +
        (needsSignIn(chapter, guest)
          ? SIGN_IN_TEXT
          : `Пройди розділ ${index} до кінця, щоб її відкрити.`),
    );
  }

  function handleUnlock(spot: GardenSpot) {
    unlockSpot(spot.id);
    setSelected(null);
  }

  return (
    <main className="garden-world">
      <PixiGarden
        zones={zones}
        unlocked={progress.unlocked}
        balance={balance}
        focus={focus}
        onSelect={setSelected}
        onLockedZone={handleLockedZone}
        onFocus={handleFocus}
      />

      {showWelcome && (
        <div className="garden-overlay garden-overlay--top">
          <WelcomeBanner />
        </div>
      )}

      <div className="garden-overlay garden-overlay--bottom">
        {lockedNote ? (
          <div className="garden-hint" role="status" aria-live="polite">
            <p>{lockedNote}</p>
            <button type="button" className="button" onClick={() => setLockedNote(null)}>
              Зрозуміло
            </button>
          </div>
        ) : (
          <ZoneHint
            chapter={visible}
            progress={progress}
            guest={guest}
            balance={balance}
            onGoToZone={(id) => setFocus({ zoneId: id })}
          />
        )}
      </div>

      <UnlockDialog
        spot={selected}
        balance={balance}
        questsHref={`#quests/${selected ? chapterOfSpot(selected).id : visible.id}`}
        onUnlock={handleUnlock}
        onClose={() => setSelected(null)}
      />
    </main>
  );
}

function ZoneHint({
  chapter,
  progress,
  guest,
  balance,
  onGoToZone,
}: {
  chapter: Chapter;
  progress: Progress;
  guest: boolean;
  balance: number;
  onGoToZone: (zoneId: string) => void;
}) {
  const { zone } = chapter;
  const index = CHAPTERS.indexOf(chapter);
  const nextChapter = CHAPTERS[index + 1];
  const open = isChapterOpen(chapter, progress.completed, guest);
  const zoneDone = zone.spots.every((spot) => progress.unlocked.includes(spot.id));
  const anyUnlocked = zone.spots.some((spot) => progress.unlocked.includes(spot.id));

  let text: string;
  let link: { href: string; label: string } | null = null;
  let goTo: { zoneId: string; label: string } | null = null;

  if (needsSignIn(chapter, guest)) {
    text = `Зона «${zone.name}» поки в тумані. ${SIGN_IN_TEXT}`;
    link = { href: "#account", label: "Увійти →" };
  } else if (!open) {
    text = `Зона «${zone.name}» поки в тумані. Пройди розділ ${index} до кінця, щоб її відкрити.`;
    const previous = CHAPTERS[index - 1];
    if (previous) link = { href: `#quests/${previous.id}`, label: "До квестів →" };
  } else if (zoneDone) {
    if (!nextChapter) {
      text = `Зону «${zone.name}» відновлено! 🎉 Нові зони — незабаром.`;
    } else if (isChapterOpen(nextChapter, progress.completed, guest)) {
      text = `Зону «${zone.name}» відновлено! 🎉 На тебе чекає наступна зона.`;
      goTo = { zoneId: nextChapter.id, label: `${nextChapter.zone.emoji} ${nextChapter.zone.name} →` };
    } else if (needsSignIn(nextChapter, guest)) {
      text = `Зону «${zone.name}» відновлено! 🎉 ${SIGN_IN_TEXT}`;
      link = { href: "#account", label: "Увійти →" };
    } else {
      text = `Зону «${zone.name}» відновлено! 🎉 Пройди розділ ${index + 1} до кінця, щоб відкрити зону «${nextChapter.zone.name}».`;
      link = { href: `#quests/${chapter.id}`, label: "До квестів →" };
    }
  } else if (balance > 0) {
    text = `${zone.emoji} ${zone.name}. У тебе ⭐${balance}. Торкнись зарослої ділянки, щоб відновити її.`;
  } else {
    text = anyUnlocked
      ? "Зірочки закінчились. Пройди ще квест, щоб відновлювати зону далі."
      : `Зона «${zone.name}» давно заросла. Проходь квести розділу «${chapter.title}», отримуй ⭐ і відновлюй її.`;
    link = { href: `#quests/${chapter.id}`, label: "До квестів →" };
  }

  return (
    <div className="garden-hint" role="status" aria-live="polite">
      <p>{text}</p>
      {link && (
        <a href={link.href} className="button">
          {link.label}
        </a>
      )}
      {goTo && (
        <button type="button" className="button" onClick={() => onGoToZone(goTo.zoneId)}>
          {goTo.label}
        </button>
      )}
    </div>
  );
}
