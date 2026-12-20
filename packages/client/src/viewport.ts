/**
 * Keeps the page exactly as tall as the part of the screen the browser really shows.
 *
 * CSS alone (100dvh) is not enough on phones. iOS does not shrink the page when the keyboard opens, so the
 * command line ends up underneath it; and some versions keep a stale height after a toolbar hides or the
 * keyboard closes, which leaves an empty band at the bottom. So the height is measured here and handed to
 * the stylesheet as --app-h (and --app-top, for when the browser has slid the page under the keyboard).
 */
export function watchViewport(): void {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const touch = window.matchMedia('(pointer: coarse)');
  let applied = '';

  const measure = (): void => {
    const full = window.innerHeight;
    // The visual viewport shrinks when the page is pinched to zoom; multiplying by the scale undoes that.
    const seen = vv ? Math.round(vv.height * vv.scale) : full;
    const field = document.activeElement instanceof HTMLInputElement;
    // On iOS the keyboard covers the page instead of resizing it: only the visual viewport knows.
    const covered = field && seen < full - 80;
    const height = covered ? seen : Math.max(full, seen);
    const top = covered && vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
    // With the keyboard gone nothing should stay scrolled; iOS sometimes forgets to put the page back.
    if (!covered && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0);

    const stacked = !window.matchMedia('(min-width: 900px), (orientation: landscape) and (min-width: 640px)').matches;
    const compact = stacked && height < 540;
    const typing = compact && field && touch.matches;
    const key = `${height}|${top}|${compact}|${typing}`;
    if (key === applied) return;
    applied = key;
    root.style.setProperty('--app-h', `${height}px`);
    root.style.setProperty('--app-top', `${top}px`);
    root.classList.toggle('compact', compact);
    root.classList.toggle('typing', typing);
  };

  // The browser reports the new size a little after the keyboard or a toolbar finishes moving.
  const soon = (): void => {
    measure();
    for (const ms of [60, 250, 600]) setTimeout(measure, ms);
  };

  measure();
  window.addEventListener('resize', soon);
  window.addEventListener('orientationchange', soon);
  window.addEventListener('pageshow', soon);
  vv?.addEventListener('resize', soon);
  vv?.addEventListener('scroll', measure);
  document.addEventListener('focusin', soon);
  // When the field loses the focus the screen is not rearranged at once: the tap that closed the keyboard is
  // still on its way to a button, and moving the button now would make it miss.
  document.addEventListener('focusout', () => {
    for (const ms of [180, 400, 800]) setTimeout(measure, ms);
  });
  document.addEventListener('visibilitychange', soon);
}
