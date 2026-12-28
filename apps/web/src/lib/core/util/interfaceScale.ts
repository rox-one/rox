/**
 * How many times larger than 100% rem sizes are drawn: the interface scale in
 * a browser, and the browser's own text size. For layouts counted in script,
 * whose px sizes must follow rows sized in rem.
 */
export const interfaceScale = (): number =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 ||
  1;
