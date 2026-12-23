/** After a failed mark the button takes the focus again, unless the coach has gone on to something else meanwhile. */
export function takeBack(button: HTMLElement | null, leftAt: HTMLElement | null) {
  const at = document.activeElement;
  if (!at || at === document.body || at === leftAt) button?.focus();
}
