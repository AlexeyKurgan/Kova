export const HOME_FONT_KEY = "kova.home.fontSize";
export const HOME_FONT_OPTIONS = [14, 16, 18, 20, 22] as const;

export function loadHomeFontSize(): number {
  try {
    const value = Number(window.localStorage.getItem(HOME_FONT_KEY));
    return (HOME_FONT_OPTIONS as readonly number[]).includes(value) ? value : 16;
  } catch {
    return 16;
  }
}

export function saveHomeFontSize(value: number): void {
  try {
    window.localStorage.setItem(HOME_FONT_KEY, String(value));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent("kova:font-size", { detail: value }));
}
