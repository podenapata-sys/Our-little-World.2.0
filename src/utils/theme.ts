export type Theme = 'system' | 'light' | 'dark';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getTheme(): Theme {
  try {
    return (localStorage.getItem('theme') as Theme) ?? 'system';
  } catch {
    return 'system';
  }
}
export function applyTheme(t: Theme = getTheme()) {
  const dark = t === 'dark' || (t === 'system' && media().matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#1F181D' : '#FFF8F5');
}
export function setTheme(t: Theme) {
  try {
    localStorage.setItem('theme', t);
  } catch {
    /* private window */
  }
  applyTheme(t);
}
export const watchTheme = () => media().addEventListener('change', () => applyTheme());
