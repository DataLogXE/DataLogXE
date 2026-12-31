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

import type uPlot from "uplot";
import type { ValueMapEntry } from "../types";
import { resolveEntry, textColorOn, UNMAPPED_COLOR } from "../valueMap";
import { formatLabelValue } from "../format";
import { AXIS_FONT } from "./timeAxis";

// The plot of a data tag with a mapping table: a state trail, a horizontal band with one colored segment for each
// time a state lasts, and below it the legend of the table (after node-red-contrib-ui-state-trail).

/** Where the band starts below the upper edge of the plot area and its height, in CSS pixels. */
export const TRAIL_TOP_PX = 6;
export const TRAIL_HEIGHT_PX = 28;
/** The height of the plot area of a state trail: the band, the legend and the name of the plot below each other. */
export const TRAIL_AREA_PX = 84;

const TEXT_PAD_PX = 5;
const STALE_ALPHA = 0.35;

/**
 * The text of a raw value in the labels of a state trail: the display of its entry with the raw value behind it in
 * brackets, so the value of the source stays in view; without an entry the raw value alone.
 */
export function trailValueText(entries: readonly ValueMapEntry[], value: number): string {
  const display = resolveEntry(entries, value)?.display;
  // A whole number as it is (1, not 1,0), which most states are
  const raw = Number.isInteger(value) ? String(value) : formatLabelValue(value);
  return display == null ? raw : `${display} (${raw})`;
}

interface Segment {
  from: number;
  to: number;
  entry: ValueMapEntry | null;
  value: number;
}

/**
 * The drawn points as segments: a value lasts until the next point, a gap (null) ends it, and neighbours with the
 * same entry are one segment. Values without an entry are one segment per value.
 */
export function trailSegments(
  times: ArrayLike<number>,
  values: ArrayLike<number | null | undefined>,
  entries: readonly ValueMapEntry[]
): Segment[] {
  const segments: Segment[] = [];
  let last: Segment | null = null;
  for (let i = 0; i + 1 < times.length; i++) {
    const value = values[i];
    if (value == null) {
      last = null;
      continue;
    }
    const entry = resolveEntry(entries, value);
    if (last && last.to === times[i] && last.entry === entry && (entry !== null || last.value === value)) {
      last.to = times[i + 1];
      continue;
    }
    last = { from: times[i], to: times[i + 1], entry, value };
    segments.push(last);
  }
  return segments;
}

export function stateTrailPlugin(entries: readonly ValueMapEntry[], isStale: () => boolean): uPlot.Plugin {
  const legend = document.createElement("div");
  legend.className = "chart-trail-legend";
  for (const entry of entries) {
    const item = document.createElement("span");
    item.className = "chart-trail-legend-item";
    const swatch = document.createElement("span");
    swatch.className = "chart-trail-swatch";
    swatch.style.background = entry.color;
    item.append(swatch, document.createTextNode(entry.display));
    legend.appendChild(item);
  }
  legend.style.top = `${TRAIL_TOP_PX + TRAIL_HEIGHT_PX + 4}px`;

  const draw = (plot: uPlot) => {
    const times = plot.data[0];
    const values = plot.data[1];
    const min = plot.scales.x.min;
    const max = plot.scales.x.max;
    if (!times || !values || min == null || max == null) {
      return;
    }
    const ratio = devicePixelRatio;
    const { left, top, width } = plot.bbox;
    const bandTop = top + TRAIL_TOP_PX * ratio;
    const bandHeight = TRAIL_HEIGHT_PX * ratio;
    const ctx = plot.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, bandTop, width, bandHeight);
    ctx.clip();
    ctx.globalAlpha = isStale() ? STALE_ALPHA : 1;
    ctx.font = AXIS_FONT.replace(/(\d+(?:\.\d+)?)px/, (_match, size) => `${Number(size) * ratio}px`);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    for (const segment of trailSegments(times, values as ArrayLike<number | null>, entries)) {
      if (segment.to < min || segment.from > max) {
        continue;
      }
      const x1 = Math.max(left, plot.valToPos(segment.from, "x", true));
      const x2 = Math.min(left + width, plot.valToPos(segment.to, "x", true));
      // A segment narrower than a pixel still shows, so a short state is not lost
      const segmentWidth = Math.max(1, x2 - x1);
      const color = segment.entry?.color ?? UNMAPPED_COLOR;
      ctx.fillStyle = color;
      ctx.fillRect(x1, bandTop, segmentWidth, bandHeight);
      const text = segment.entry?.display ?? formatLabelValue(segment.value);
      const pad = TEXT_PAD_PX * ratio;
      if (segmentWidth > 2 * pad + 12 * ratio && ctx.measureText(text).width <= segmentWidth - 2 * pad) {
        ctx.fillStyle = textColorOn(color);
        ctx.fillText(text, x1 + pad, bandTop + bandHeight / 2);
      }
    }
    ctx.restore();
  };

  return {
    hooks: {
      init: (plot) => {
        plot.root.classList.add("is-state-trail");
        plot.over.appendChild(legend);
      },
      draw
    }
  };
}
