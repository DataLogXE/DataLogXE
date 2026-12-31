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
import type { PlotPoints } from "../types";
import { computeYRange, yScaleKey, type PlotYAxis } from "./createPlot";
import { lowerIndex, upperIndex } from "./plotData";
import { AXIS_FONT_FAMILY } from "./timeAxis";
import { chartColors } from "../theme";

/**
 * The chart that draws all its data tags in one plot. Every number tag belongs to one of the y axes Y1 to Y4, Y1
 * until the user chooses another: the tags of an axis share its scale, so tags with ranges far apart get an axis
 * each and show at a similar size. The bool tags lie in lanes below them, each between its 0 and its 1. The plot of
 * uPlot has no points of its own: its y scales are the ranges of the number tags, and the lines are drawn here from
 * the points the controllers of the data tags loaded.
 */
export const COMBINED_AXES = 4;

export interface CombinedSeries {
  key: string;
  isBool: boolean;
  /** The y axis of a number tag, from 0 for Y1. */
  axis: () => number;
  color: () => string;
  /** The colors are used up: the line is dashed to tell it from the one with the same color. */
  dashed: boolean;
  hidden: () => boolean;
  /** Another line is highlighted. */
  dimmed: () => boolean;
  highlighted: () => boolean;
  /** The drawn points do not match the range (they load) or are a coarse preview. */
  stale: () => boolean;
  points: () => PlotPoints | null;
}

/** Where the lines lie in the plot area, in CSS pixels from its upper edge. */
export interface CombinedLayout {
  /** The height the number tags share, from the upper edge. */
  numberHeight: number;
  /** The lane of each bool tag in view: its 1 at the top, its 0 at the bottom. */
  lanes: Map<string, { top: number; bottom: number }>;
}

const LANE_PX = 18;
const LANE_GAP_PX = 7;
// Between the number tags and the first lane
const LANES_PAD_PX = 10;
// The lanes take at most this share of the plot area; more bool tags get lower lanes
const MAX_LANES_SHARE = 0.5;
const LINE_WIDTH_PX = 1.5;
const HIGHLIGHT_WIDTH_PX = 2.5;
const DASH_PX = [6, 4];
const STALE_ALPHA = 0.35;
const DIMMED_ALPHA = 0.2;
const BOOL_FILL_ALPHA = 0.22;
// Below each y axis, beside the time axis: its name and a square in the color of each of its lines
const CAPTION_TOP_PX = 8;
const CAPTION_FONT_PX = 11;
const CAPTION_SWATCH_PX = 7;
const CAPTION_SWATCH_GAP_PX = 3;
const CAPTION_SWATCH_TOP_PX = 24;

export function combinedLayout(series: readonly CombinedSeries[], height: number): CombinedLayout {
  const bools = series.filter((item) => item.isBool && !item.hidden());
  const lanes = new Map<string, { top: number; bottom: number }>();
  if (bools.length === 0 || height <= 0) {
    return { numberHeight: Math.max(height, 0), lanes };
  }
  const wanted = LANES_PAD_PX + bools.length * (LANE_PX + LANE_GAP_PX);
  const scale = Math.min(1, (height * MAX_LANES_SHARE) / wanted);
  const numberHeight = height - wanted * scale;
  let top = numberHeight + LANES_PAD_PX * scale;
  for (const item of bools) {
    lanes.set(item.key, { top, bottom: top + LANE_PX * scale });
    top += (LANE_PX + LANE_GAP_PX) * scale;
  }
  return { numberHeight, lanes };
}

/** The points of a line that the view needs: one before it, whose value holds into the view, to one after it. */
function viewIndexes(times: number[], min: number, max: number): [number, number] {
  return [Math.max(0, lowerIndex(times, min) - 1), Math.min(times.length, upperIndex(times, max) + 1)];
}

/** The lowest and the highest value of the number tags of a y axis in the view, null without a value. */
function numberExtent(series: readonly CombinedSeries[], axis: number, min: number, max: number): [number, number] | null {
  let low = Infinity;
  let high = -Infinity;
  for (const item of series) {
    const points = item.isBool || item.hidden() || item.axis() !== axis ? null : item.points();
    if (!points) {
      continue;
    }
    const [start, end] = viewIndexes(points.times, min, max);
    const raw = points.raw;
    for (let i = start; i < end; i++) {
      const value = raw[i];
      if (value != null) {
        if (value < low) {
          low = value;
        }
        if (value > high) {
          high = value;
        }
      }
    }
  }
  return low <= high ? [low, high] : null;
}

/**
 * The y scales of the plot and the lines of the data tags. `yAxes` goes to the options of the plot, the plugin to its
 * plugins.
 */
export function combinedSeriesPlot(series: readonly CombinedSeries[]) {
  // The range of the number tags of each y axis; its scale reaches further down, below the lanes of the bool tags
  const numbers: ([number, number] | null)[] = Array.from({ length: COMBINED_AXES }, () => null);

  function areaHeight(plot: uPlot): number {
    return plot.bbox ? plot.bbox.height / devicePixelRatio : 0;
  }

  function yRange(plot: uPlot, axis: number): [number, number] {
    const min = plot.scales.x.min;
    const max = plot.scales.x.max;
    const extent = min == null || max == null ? null : numberExtent(series, axis, min, max);
    const [low, high] = computeYRange(false, extent?.[0] ?? null, extent?.[1] ?? null);
    numbers[axis] = extent ? [low, high] : null;
    const height = areaHeight(plot);
    const share = height > 0 ? combinedLayout(series, height).numberHeight / height : 1;
    return [high - (high - low) / Math.max(share, 0.01), high];
  }

  // A y axis shows the values of its number tags only: none beside the lanes, none without a number tag
  function yTick(value: number, axis: number): boolean {
    const range = numbers[axis];
    return range != null && value >= range[0] - (range[1] - range[0]) * 1e-9;
  }

  const yAxes: PlotYAxis[] = Array.from({ length: COMBINED_AXES }, (_, axis) => ({
    range: (plot: uPlot) => yRange(plot, axis),
    tick: (value: number) => yTick(value, axis)
  }));

  /** The y axes that have a number tag in view; Y1 when none has one, so the plot keeps an axis. */
  function shownAxes(): boolean[] {
    const shown = yAxes.map((_, axis) => series.some((item) => !item.isBool && !item.hidden() && item.axis() === axis));
    if (!shown.includes(true)) {
      shown[0] = true;
    }
    return shown;
  }

  /** Where a value of a line lies in the plot area, in CSS pixels from its upper edge. */
  function valueTop(plot: uPlot, item: CombinedSeries, value: number, layout = combinedLayout(series, areaHeight(plot))): number | null {
    if (item.isBool) {
      const lane = layout.lanes.get(item.key);
      return lane ? (value >= 0.5 ? lane.top : lane.bottom) : null;
    }
    return plot.valToPos(value, yScaleKey(item.axis()));
  }

  function drawLine(plot: uPlot, item: CombinedSeries, layout: CombinedLayout) {
    const points = item.points();
    const xMin = plot.scales.x.min;
    const xMax = plot.scales.x.max;
    const yScale = plot.scales[item.isBool ? "y" : yScaleKey(item.axis())];
    const yMin = yScale?.min;
    const yMax = yScale?.max;
    if (!points || points.times.length === 0 || xMin == null || xMax == null || yMin == null || yMax == null || xMax <= xMin) {
      return;
    }
    const ratio = devicePixelRatio;
    const { left, top, width, height } = plot.bbox;
    const lane = item.isBool ? layout.lanes.get(item.key) : null;
    if (item.isBool && !lane) {
      return;
    }
    const xScale = width / (xMax - xMin);
    const yFactor = yMax > yMin ? height / (yMax - yMin) : 0;
    const laneTop = lane ? top + lane.top * ratio : 0;
    const laneBottom = lane ? top + lane.bottom * ratio : 0;
    const { times, raw } = points;
    const [start, end] = viewIndexes(times, xMin, xMax);
    const line = new Path2D();
    const fill = lane ? new Path2D() : null;
    let drawing = false;
    let lastX = 0;
    let lastY = 0;
    for (let i = start; i < end; i++) {
      const value = raw[i];
      if (value == null) {
        // A gap (invalid values) ends the line; the area below a bool line closes at its last point
        if (drawing && fill) {
          fill.lineTo(lastX, laneBottom);
          fill.closePath();
        }
        drawing = false;
        continue;
      }
      const x = left + (times[i] - xMin) * xScale;
      const y = lane ? (value >= 0.5 ? laneTop : laneBottom) : top + (yMax - value) * yFactor;
      if (drawing) {
        // Stepped: the last value holds up to this point
        line.lineTo(x, lastY);
        line.lineTo(x, y);
        fill?.lineTo(x, lastY);
        fill?.lineTo(x, y);
      } else {
        line.moveTo(x, y);
        fill?.moveTo(x, laneBottom);
        fill?.lineTo(x, y);
        drawing = true;
      }
      lastX = x;
      lastY = y;
    }
    if (drawing && fill) {
      fill.lineTo(lastX, laneBottom);
      fill.closePath();
    }

    const ctx = plot.ctx;
    const alpha = item.dimmed() ? DIMMED_ALPHA : item.stale() ? STALE_ALPHA : 1;
    const color = item.color();
    if (fill) {
      ctx.globalAlpha = alpha * BOOL_FILL_ALPHA;
      ctx.fillStyle = color;
      ctx.fill(fill);
    }
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = (item.highlighted() ? HIGHLIGHT_WIDTH_PX : LINE_WIDTH_PX) * ratio;
    ctx.lineJoin = "round";
    ctx.setLineDash(item.dashed ? DASH_PX.map((length) => length * ratio) : []);
    ctx.stroke(line);
  }

  // Tells the y axes apart: below each one its name, and a square in the color of each line that belongs to it
  function drawCaptions(plot: uPlot) {
    const shown = shownAxes();
    if (shown.filter(Boolean).length < 2) {
      return;
    }
    const ratio = devicePixelRatio;
    const ctx = plot.ctx;
    const bottom = plot.bbox.top + plot.bbox.height;
    ctx.save();
    ctx.font = `600 ${CAPTION_FONT_PX * ratio}px ${AXIS_FONT_FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    shown.forEach((show, axis) => {
      // Where uPlot laid the axis out: its edge at the plot area and its width, in CSS pixels
      const place = plot.axes[axis + 1] as unknown as { _pos?: number; _size?: number };
      if (!show || place._pos == null || place._size == null) {
        return;
      }
      const center = (place._pos - place._size / 2) * ratio;
      ctx.globalAlpha = 1;
      ctx.fillStyle = chartColors().axisText;
      ctx.fillText(`Y${axis + 1}`, center, bottom + CAPTION_TOP_PX * ratio);
      const lines = series.filter((item) => !item.isBool && !item.hidden() && item.axis() === axis);
      const fit = Math.max(1, Math.floor((place._size + CAPTION_SWATCH_GAP_PX) / (CAPTION_SWATCH_PX + CAPTION_SWATCH_GAP_PX)));
      const drawn = lines.slice(0, fit);
      const step = (CAPTION_SWATCH_PX + CAPTION_SWATCH_GAP_PX) * ratio;
      let left = center - (drawn.length * step - CAPTION_SWATCH_GAP_PX * ratio) / 2;
      for (const item of drawn) {
        ctx.fillStyle = item.color();
        ctx.globalAlpha = item.dimmed() ? DIMMED_ALPHA : 1;
        ctx.fillRect(left, bottom + CAPTION_SWATCH_TOP_PX * ratio, CAPTION_SWATCH_PX * ratio, CAPTION_SWATCH_PX * ratio);
        left += step;
      }
    });
    ctx.restore();
  }

  const plugin: uPlot.Plugin = {
    hooks: {
      draw: (plot) => {
        const layout = combinedLayout(series, areaHeight(plot));
        const ctx = plot.ctx;
        const { left, top, width, height } = plot.bbox;
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, width, height);
        ctx.clip();
        // The highlighted line lies above the others, which else lie in the order of the data tags
        const order = [...series].filter((item) => !item.hidden()).sort((a, b) => Number(a.highlighted()) - Number(b.highlighted()));
        for (const item of order) {
          drawLine(plot, item, layout);
        }
        ctx.restore();
        drawCaptions(plot);
      }
    }
  };

  return { yAxes, shownAxes, valueTop, plugin };
}
