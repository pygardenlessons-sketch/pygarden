/** Простий пароль, який легко продиктувати учню: слово латиницею + 3 цифри (напр. «roza207»). */
export function generatePassword(): string {
  const words = ["sad", "kvit", "roza", "yabluko", "dub", "liliya", "mak", "verba"];
  const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)]!;
  return `${pick(words)}${Math.floor(100 + Math.random() * 900)}`;
}
