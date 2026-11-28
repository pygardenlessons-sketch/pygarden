import { describe, expect, it } from "vitest";
import { plural } from "./plural.ts";

const students = (n: number) => plural(n, ["учень", "учні", "учнів"]);

describe("plural", () => {
  it.each([
    [0, "0 учнів"],
    [1, "1 учень"],
    [2, "2 учні"],
    [4, "4 учні"],
    [5, "5 учнів"],
    [11, "11 учнів"],
    [14, "14 учнів"],
    [21, "21 учень"],
    [22, "22 учні"],
    [111, "111 учнів"],
  ])("%i → %s", (n, expected) => {
    expect(students(n)).toBe(expected);
  });
});
