// Увесь курс: розділи по порядку й допоміжні функції.

import { chapterPrint } from "./chapters/01-print.ts";
import { chapterVariables } from "./chapters/02-variables.ts";
import { chapterNumbers } from "./chapters/03-numbers.ts";
import { chapterStrings } from "./chapters/04-strings.ts";
import { chapterConditions } from "./chapters/05-conditions.ts";
import { chapterLoops } from "./chapters/06-loops.ts";
import { chapterLists } from "./chapters/07-lists.ts";
import { chapterFunctions } from "./chapters/08-functions.ts";
import { chapterDicts } from "./chapters/09-dicts.ts";
import { chapterErrors } from "./chapters/10-errors.ts";
import { chapterModules } from "./chapters/11-modules.ts";
import { chapterProject } from "./chapters/12-project.ts";
import type { Chapter, GardenSpot, Quest, Step } from "./types.ts";

export const CHAPTERS: Chapter[] = [
  chapterPrint,
  chapterVariables,
  chapterNumbers,
  chapterStrings,
  chapterConditions,
  chapterLoops,
  chapterLists,
  chapterFunctions,
  chapterDicts,
  chapterErrors,
  chapterModules,
  chapterProject,
];

/** Наступні розділи за планом — показуються в списку як «Незабаром». */
export const UPCOMING: { title: string; zone: string; emoji: string }[] = [];

export const isQuest = (step: Step): step is Quest => step.kind !== "tip";

export const questsOf = (chapter: Chapter): Quest[] => chapter.steps.filter(isQuest);

export const ALL_SPOTS: GardenSpot[] = CHAPTERS.flatMap((chapter) => chapter.zone.spots);

export const findChapter = (id: string | undefined) => CHAPTERS.find((c) => c.id === id);

/** Скільки квестів розділу пройдено. */
export const solvedCount = (chapter: Chapter, completed: string[]) =>
  questsOf(chapter).filter((quest) => completed.includes(quest.id)).length;

export const isChapterDone = (chapter: Chapter, completed: string[]) =>
  solvedCount(chapter, completed) === questsOf(chapter).length;

/** Скільки перших розділів можна пройти без акаунта. */
export const GUEST_CHAPTERS = 2;

/** Що сказати гостю про закритий для нього розділ. */
export const SIGN_IN_TEXT = "Щоб грати далі, увійди в акаунт учня: логін і пароль дає вчитель.";

/** Гість дійшов до розділу, для якого треба увійти в акаунт учня. */
export const needsSignIn = (chapter: Chapter, guest: boolean) =>
  guest && CHAPTERS.indexOf(chapter) >= GUEST_CHAPTERS;

/**
 * Розділ відкритий, якщо це перший розділ або попередній пройдено повністю.
 * Гостю (guest: true) — лише перші GUEST_CHAPTERS розділів.
 */
export function isChapterOpen(chapter: Chapter, completed: string[], guest = false): boolean {
  if (needsSignIn(chapter, guest)) return false;
  const index = CHAPTERS.indexOf(chapter);
  const previous = CHAPTERS[index - 1];
  return index === 0 || (previous !== undefined && isChapterDone(previous, completed));
}

/** Останній відкритий розділ — з нього гравець продовжує. */
export function currentChapter(completed: string[], guest = false): Chapter {
  return CHAPTERS.findLast((chapter) => isChapterOpen(chapter, completed, guest)) ?? CHAPTERS[0]!;
}
