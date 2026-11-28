// Прокручується не вся сторінка, а область під шапкою (.scroll-area, див. App.tsx).

export const SCROLL_AREA_ID = "scroll-area";

/** Прокрутити вміст на початок — наприклад, при переході на інший екран. */
export function scrollToTop(): void {
  document.getElementById(SCROLL_AREA_ID)?.scrollTo(0, 0);
}
