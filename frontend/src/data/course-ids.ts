// Які квести й ділянки є в курсі — для сервера, щоб він не приймав вигаданий прогрес.
// Сервер читає це з backend/app/course_ids.json; оновити файл: `npm run export-ids`.

import { CHAPTERS, questsOf } from "./course.ts";

export type CourseIds = {
  /** id усіх квестів (за кожен — одна зірочка). */
  quests: string[];
  /** id ділянок саду й скільки зірочок коштує кожна. */
  spots: Record<string, number>;
};

export const courseIds = (): CourseIds => ({
  quests: CHAPTERS.flatMap((chapter) => questsOf(chapter).map((quest) => quest.id)),
  spots: Object.fromEntries(CHAPTERS.flatMap((chapter) => chapter.zone.spots.map((spot) => [spot.id, spot.cost]))),
});

/** Шлях до файлу від папки frontend. */
export const COURSE_IDS_FILE = "../backend/app/course_ids.json";

export const courseIdsJson = () => `${JSON.stringify(courseIds(), null, 2)}\n`;
