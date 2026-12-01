// Екран квестів: список розділів або проходження відкритого розділу.

import { useEffect } from "react";
import { findChapter, isChapterOpen } from "../data/course.ts";
import { useIsGuest } from "../game/account.ts";
import { useProgress } from "../game/progress.ts";
import { python } from "../python/python-runner.ts";
import { ChapterList } from "./ChapterList.tsx";
import { ChapterPlayer } from "./ChapterPlayer.tsx";

export function QuestsView({ chapterId }: { chapterId?: string }) {
  const { completed } = useProgress();
  const chapter = findChapter(chapterId);
  const guest = useIsGuest();

  // Гравець відкрив квести — починаємо завантажувати Python, поки він обирає розділ
  useEffect(() => void python.warmUp(), []);

  // Закритий або невідомий розділ — показуємо список
  if (!chapter || !isChapterOpen(chapter, completed, guest)) return <ChapterList />;

  // key: інший розділ — новий програвач із власним станом
  return <ChapterPlayer key={chapter.id} chapter={chapter} />;
}
