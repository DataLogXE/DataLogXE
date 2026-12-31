/*
DataLogXE - A simple and high performance data logger.
Copyright (C) 2026 datalogxe@gmail.com

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program.  If not, see <http://www.gnu.org/licenses/>.
*/

import { ref } from "vue";

export type ThemePreference = "system" | "light" | "dark";
export type Theme = "light" | "dark";

// Per browser, like the other view settings
const STORAGE_KEY = "datalog.theme";
// The plots draw on a canvas and redraw on this event, the rest follows the CSS variables of data-theme
export const THEME_CHANGED_EVENT = "datalog-theme-changed";

const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

export const themePreference = ref<ThemePreference>(loadPreference());
export const theme = ref<Theme>(resolve(themePreference.value));

/** The colors of the canvas of the plots; the cursors match --measure-x1/-x2/-dx of style.css. */
export interface ChartColors {
  line: string;
  /**
   * The lines of a chart that draws all its data tags in one plot, in the order of the data tags. The order keeps
   * neighbours apart for color vision deficiencies as well; after the last color the first follows with a dashed line.
   */
  series: readonly string[];
  boolFill: string;
  staleLine: string;
  staleFill: string;
  axisText: string;
  grid: string;
  xBorder: string;
  yBorder: string;
  now: string;
  cursors: [string, string];
  span: string;
  /**
   * The time grid (timeGrid.ts): bands of every other day and of the weekend, lines of midnight, hours and finer.
   * Midnight in amber in both themes, so it does not read as a peak of the blue line. The hour lines lie above the
   * series and are opaque, so they stay visible across the line.
   */
  dayBand: string;
  weekendBand: string;
  dayLine: string;
  hourLine: string;
  minuteLine: string;
  dayText: string;
}

// One data blue in both themes, deep on white and bright on graphite; axis, grid and tick text in the neutrals of
// style.css; the cursors and the span match --measure-x1/-x2/-dx and carry white labels
const LIGHT_CHART: ChartColors = {
  line: "#1b4fae",
  series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  boolFill: "rgba(27,79,174,0.32)",
  staleLine: "#b4bdc8",
  staleFill: "rgba(180,189,200,0.25)",
  axisText: "#4b5766",
  grid: "rgba(23,32,43,0.07)",
  xBorder: "#d6dce4",
  yBorder: "#8a95a3",
  now: "#6a7684",
  cursors: ["#b5541c", "#7a3fb0"],
  span: "#1f7a4f",
  dayBand: "rgba(23,32,43,0.035)",
  weekendBand: "rgba(29,95,211,0.055)",
  dayLine: "rgba(168,96,7,0.6)",
  hourLine: "#c9d0d9",
  minuteLine: "rgba(23,32,43,0.16)",
  dayText: "#556171"
};

const DARK_CHART: ChartColors = {
  line: "#4db0f5",
  series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
  boolFill: "rgba(77,176,245,0.3)",
  staleLine: "#414958",
  staleFill: "rgba(65,73,88,0.3)",
  axisText: "#98a2b0",
  grid: "rgba(227,231,237,0.07)",
  xBorder: "#363d49",
  yBorder: "#5a6474",
  now: "#8a94a3",
  cursors: ["#b0622a", "#8a4fc0"],
  span: "#1c7f55",
  dayBand: "rgba(255,255,255,0.03)",
  weekendBand: "rgba(98,166,255,0.06)",
  dayLine: "rgba(229,169,59,0.55)",
  hourLine: "#4a5362",
  minuteLine: "rgba(166,175,188,0.22)",
  dayText: "#98a2b0"
};

export function chartColors(): ChartColors {
  return theme.value === "dark" ? DARK_CHART : LIGHT_CHART;
}

function loadPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function resolve(preference: ThemePreference): Theme {
  if (preference === "system") {
    return systemDark.matches ? "dark" : "light";
  }
  return preference;
}

function apply() {
  const next = resolve(themePreference.value);
  document.documentElement.dataset.theme = next;
  if (theme.value !== next) {
    theme.value = next;
    window.dispatchEvent(new Event(THEME_CHANGED_EVENT));
  }
}

export function setThemePreference(preference: ThemePreference): void {
  themePreference.value = preference;
  try {
    if (preference === "system") {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, preference);
    }
  } catch {
    // Without storage the choice holds until the page reloads
  }
  apply();
}

/** Sets data-theme before the app mounts and follows the system while the preference is "system". */
export function installTheme(): void {
  apply();
  systemDark.addEventListener("change", apply);
}
