import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COURSE_IDS_FILE, courseIds, courseIdsJson } from "./course-ids.ts";

describe("id курсу для сервера", () => {
  it("файл для сервера збігається з розділами (інакше: npm run export-ids)", () => {
    const saved = readFileSync(new URL(`../../${COURSE_IDS_FILE}`, import.meta.url), "utf-8");
    expect(saved.replace(/\r\n/g, "\n")).toBe(courseIdsJson());
  });

  it("id квестів і ділянок не повторюються", () => {
    const { quests, spots } = courseIds();
    expect(new Set(quests).size).toBe(quests.length);
    expect(quests.length).toBeGreaterThan(0);
    expect(Object.keys(spots).length).toBeGreaterThan(0);
  });
});
