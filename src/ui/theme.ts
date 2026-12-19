// SPDX-License-Identifier: GPL-3.0-or-later

import type { Theme } from "../shared/types";

const KEY = "theme";

/** Sets the page's colours; "system" leaves the choice to the browser. */
export function applyTheme(theme: Theme): void {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  // Settings load asynchronously; this copy lets the next page open in the right colours at once.
  localStorage.setItem(KEY, theme);
}

export function storedTheme(): Theme {
  const theme = localStorage.getItem(KEY);
  return theme === "light" || theme === "dark" ? theme : "system";
}
