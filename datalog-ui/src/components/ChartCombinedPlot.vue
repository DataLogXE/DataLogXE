<!--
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
-->


<template>
  <!-- All data tags of the chart in one plot, with the list of the data tags and their values below it -->
  <div ref="rootRef" class="chart-stack-item chart-combined" :style="{ height: `${Math.max(height, MIN_HEIGHT)}px` }">
    <div ref="areaRef" class="chart-combined-area">
      <div ref="plotRef" class="chart-stack-plot"></div>
    </div>
    <div class="chart-combined-legend" @mouseleave="setHighlight(null)">
      <table>
        <thead>
          <tr>
            <th class="is-name" scope="col">Data tag</th>
            <th
              v-for="axis in AXES"
              :key="axis"
              class="is-axis"
              scope="col"
              :data-hint="`The data tags on the y axis Y${axis + 1}; the data tags of an axis share its scale`"
            >
              Y{{ axis + 1 }}
            </th>
            <th scope="col" data-hint="The value at the crosshair; without it the last value in view">Value</th>
            <th v-if="measureTimes[0] != null" class="is-x1" scope="col" data-hint="The value at the measuring cursor X1">X1</th>
            <th v-if="measureTimes[1] != null" class="is-x2" scope="col" data-hint="The value at the measuring cursor X2">X2</th>
            <th v-if="bothCursors" scope="col" data-hint="The value at X2 minus the value at X1">ΔY</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="item in legend"
            :key="item.key"
            :class="{ 'is-hidden': item.hidden, 'is-near': item.key === nearKey || item.key === highlightKey }"
            @mouseenter="setHighlight(item.key)"
          >
            <td class="is-name">
              <div class="chart-combined-cell">
              <button
                class="chart-combined-entry"
                type="button"
                :aria-pressed="!item.hidden"
                :data-hint="item.hidden ? `Show ${item.name}` : `Hide ${item.name}`"
                @click="toggleHidden(item.key)"
                @focus="setHighlight(item.key)"
                @blur="setHighlight(null)"
              >
                <span
                  class="chart-combined-swatch"
                  :class="{ 'is-dashed': item.dashed }"
                  :style="{ '--series-color': item.color }"
                  aria-hidden="true"
                ></span>
                <span class="chart-combined-name">{{ item.name }}</span>
              </button>
              <span v-if="item.deleted" class="chart-tag-flag is-deleted" data-hint="The data tag was deleted; its history is still shown.">
                Deleted
              </span>
              <span v-else-if="item.inactive" class="chart-tag-flag" data-hint="The data tag is inactive and records no new values.">
                Inactive
              </span>
              <span v-if="item.error" class="chart-combined-error error-text" :data-hint="item.error">Not loaded</span>
              <span v-else-if="item.fetching" class="spinner spinner-sm chart-combined-spinner" role="status" aria-label="Loading"></span>
              </div>
            </td>
            <td v-for="axis in AXES" :key="axis" class="is-axis">
              <!-- A bool tag lies in its own lane and needs no y axis -->
              <input
                v-if="!item.isBool"
                type="radio"
                :name="`chart-axis-${item.key}`"
                :checked="item.axis === axis"
                :disabled="item.hidden"
                :aria-label="`${item.name} on the y axis Y${axis + 1}`"
                @change="setAxis(item.key, item.tagId, axis)"
              />
            </td>
            <td class="is-value">{{ item.value }}</td>
            <td v-if="measureTimes[0] != null" class="is-value">{{ item.x1 }}</td>
            <td v-if="measureTimes[1] != null" class="is-value">{{ item.x2 }}</td>
            <td v-if="bothCursors" class="is-value">{{ item.delta }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import type uPlot from "uplot";
import { getRawValueAt } from "../api";
import { X_AXIS_HEIGHT, nowSec } from "../chart/bounds";
import { readTagAxes, writeTagAxis } from "../chart/chartStorage";
import { COMBINED_AXES, combinedSeriesPlot, type CombinedSeries } from "../chart/combinedPlot";
import { createTagPlot, setShownYAxes } from "../chart/createPlot";
import { measureCursorsPlugin } from "../chart/measureCursors";
import { createPlotController, type PlotController, type PlotView } from "../chart/plotController";
import { valueAtTime } from "../chart/plotData";
import type { StackContext } from "../chart/stackContext";
import { trailValueText } from "../chart/stateTrail";
import { formatLabelValue } from "../format";
import { chartColors } from "../theme";
import { valueMapOfTag } from "../valueMap";
import type { ChartPlot } from "../types";

const props = defineProps<{
  rows: { key: string; plot: ChartPlot }[];
  /** Width with the y axis in CSS pixels. */
  width: number;
  /** The height the chart has for the plot and the list of the data tags, in CSS pixels. */
  height: number;
  /** The times of the measuring cursors X1 and X2, null for a cursor that is off. */
  measureTimes: [number | null, number | null];
  ctx: StackContext;
}>();

const MIN_HEIGHT = 320;
// The line this close to the mouse is marked in the list, and the menu and the statistics of the plot are its
const NEAR_PX = 28;
// A cursor that is dragged changes its time all the time, so its values are read once it rests
const CURSOR_READ_DELAY_MS = 250;
// A live label stands this far beside the crosshair, and two of them this far apart
const LABEL_GAP_X_PX = 10;
const LABEL_GAP_Y_PX = 2;

const rootRef = ref<HTMLElement | null>(null);
const areaRef = ref<HTMLElement | null>(null);
const plotRef = ref<HTMLElement | null>(null);
const AXES = Array.from({ length: COMBINED_AXES }, (_, axis) => axis);
const hidden = reactive(new Set<string>());
// The y axis of each number tag, from 0 for Y1, by the key of its row
const savedAxes = readTagAxes();
const axes = reactive(
  new Map(props.rows.map((row) => [row.key, Math.min(savedAxes.get(row.plot.dataTagId) ?? 0, COMBINED_AXES - 1)]))
);
const highlightKey = ref<string | null>(null);
const nearKey = ref<string | null>(null);
// The time at the crosshair, null while the mouse is not over the plot
const cursorTime = ref<number | null>(null);
// Counts the changes of the points and of the range, which the values of the list follow
const tick = ref(0);
// The values at X1 and X2 read from the database, by data tag and time; undefined while a value is read
const cursorValues = reactive(new Map<string, number | null>());

const controllers = new Map<string, PlotController>();
const dots = new Map<string, HTMLElement>();
// The live labels: the value of each line at the crosshair, beside its dot
const labels = new Map<string, HTMLElement>();
let uplot: uPlot | null = null;
let rangeMin = props.ctx.range.min;
let rangeMax = props.ctx.range.max;
let fitRaf = 0;
let cursorRaf = 0;
let tickRaf = 0;
let resizeObs: ResizeObserver | null = null;
let readTimer = 0;
let readAbort: AbortController | null = null;

function titleOf(plot: ChartPlot): string {
  return plot.sourceName ? `${plot.sourceName}.${plot.tagName}` : plot.tagName;
}

function colorOf(index: number): string {
  const colors = chartColors().series;
  return colors[index % colors.length];
}

// The color follows the place of the data tag in the chart, so hiding a line does not repaint the others
const series: CombinedSeries[] = props.rows.map((row, index) => ({
  key: row.key,
  isBool: row.plot.isBool,
  axis: () => axes.get(row.key) ?? 0,
  color: () => colorOf(index),
  dashed: index >= chartColors().series.length,
  hidden: () => hidden.has(row.key),
  dimmed: () => highlightKey.value != null && highlightKey.value !== row.key,
  highlighted: () => highlightKey.value === row.key,
  stale: () => {
    const state = controllers.get(row.key)?.state;
    return !state || state.fetching || state.previewSeconds > 0;
  },
  points: () => controllers.get(row.key)?.drawnData ?? null
}));
const combined = combinedSeriesPlot(series);

function bumpTick() {
  if (!tickRaf) {
    tickRaf = window.requestAnimationFrame(() => {
      tickRaf = 0;
      tick.value += 1;
    });
  }
}

// The y axes fit the lines again: their points changed, a line was hidden or moved to another axis, or the plot has
// a new height
function fit() {
  bumpTick();
  if (!fitRaf) {
    fitRaf = window.requestAnimationFrame(() => {
      fitRaf = 0;
      if (uplot) {
        setShownYAxes(uplot, combined.shownAxes());
        uplot.redraw(true, true);
      }
    });
  }
}

function setAxis(key: string, tagId: number, axis: number) {
  axes.set(key, axis);
  writeTagAxis(tagId, axis);
  fit();
  scheduleCursor();
}

const view: PlotView = {
  plot: () => uplot,
  // Every controller passes the range on; the plot takes it once
  setRange(min, max) {
    if (!uplot || (min === rangeMin && max === rangeMax)) {
      return;
    }
    rangeMin = min;
    rangeMax = max;
    uplot.batch(() => uplot?.setScale("x", { min, max }));
    bumpTick();
  },
  dataChanged: fit,
  redraw() {
    uplot?.redraw(false, false);
    bumpTick();
  }
};

function setHighlight(key: string | null) {
  if (highlightKey.value !== key) {
    highlightKey.value = key;
    uplot?.redraw(false, false);
  }
}

function toggleHidden(key: string) {
  if (!hidden.delete(key)) {
    hidden.add(key);
  }
  fit();
  scheduleCursor();
}

// The text of a value of a data tag: of its mapping table when it has one
function valueText(plot: ChartPlot, value: number): string {
  const valueMap = valueMapOfTag(plot.dataTagId)?.entries;
  return valueMap?.length ? trailValueText(valueMap, value) : formatLabelValue(value, plot.isBool);
}

// The live labels stand beside the crosshair at the height of their dots. Labels that would overlap move apart, in
// the order of their dots, and all of them stay within the plot area; near the right edge they change to the left
// side of the crosshair.
function placeLabels(plot: uPlot, left: number, shown: { key: string; y: number; text: string }[]) {
  const areaWidth = plot.bbox.width / devicePixelRatio;
  const areaHeight = plot.bbox.height / devicePixelRatio;
  const used = new Set<string>();
  let width = 0;
  let height = 0;
  for (const item of shown) {
    const label = labels.get(item.key);
    if (!label) {
      continue;
    }
    used.add(item.key);
    if (label.textContent !== item.text) {
      label.textContent = item.text;
    }
    label.style.display = "block";
    width = Math.max(width, label.offsetWidth);
    height = Math.max(height, label.offsetHeight);
  }
  for (const [key, label] of labels) {
    if (!used.has(key)) {
      label.style.display = "none";
    }
  }
  const list = shown.filter((item) => used.has(item.key)).sort((a, b) => a.y - b.y);
  const step = height + LABEL_GAP_Y_PX;
  const tops = list.map((item) => item.y - height / 2);
  for (let i = 1; i < tops.length; i++) {
    tops[i] = Math.max(tops[i], tops[i - 1] + step);
  }
  for (let i = tops.length - 1; i >= 0; i--) {
    tops[i] = Math.min(tops[i], i === tops.length - 1 ? areaHeight - height : tops[i + 1] - step);
  }
  const onLeft = left + LABEL_GAP_X_PX + width > areaWidth && left - LABEL_GAP_X_PX - width >= 0;
  list.forEach((item, index) => {
    const label = labels.get(item.key)!;
    const x = onLeft ? left - LABEL_GAP_X_PX - label.offsetWidth : left + LABEL_GAP_X_PX;
    label.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(tops[index], 0))}px)`;
  });
}

// The dots where the crosshair meets the lines with their live labels, and the line next to the mouse
function placeCursor() {
  const plot = uplot;
  if (!plot) {
    return;
  }
  const left = plot.cursor.left;
  const top = plot.cursor.top;
  const over = left != null && left >= 0;
  const time = over ? plot.posToVal(left, "x") : null;
  cursorTime.value = time;
  let near: string | null = null;
  let nearDistance = NEAR_PX;
  const shown: { key: string; y: number; text: string }[] = [];
  for (const [index, item] of series.entries()) {
    const dot = dots.get(item.key);
    const value = time == null || item.hidden() ? null : valueAtTime(item.points(), time);
    const y = value == null ? null : combined.valueTop(plot, item, value);
    if (!dot) {
      continue;
    }
    if (y == null || y < 0 || y > plot.bbox.height / devicePixelRatio) {
      dot.style.display = "none";
      continue;
    }
    dot.style.display = "block";
    dot.style.transform = `translate(${left}px, ${y}px)`;
    shown.push({ key: item.key, y, text: valueText(props.rows[index].plot, value!) });
    const distance = top == null || top < 0 ? Infinity : Math.abs(y - top);
    if (distance < nearDistance) {
      nearDistance = distance;
      near = item.key;
    }
  }
  nearKey.value = near;
  placeLabels(plot, left ?? 0, shown);
}

function scheduleCursor() {
  if (!cursorRaf) {
    cursorRaf = window.requestAnimationFrame(() => {
      cursorRaf = 0;
      placeCursor();
    });
  }
}

function cursorPlugin(): uPlot.Plugin {
  return {
    hooks: {
      init: (plot) => {
        props.rows.forEach((row, index) => {
          const dot = document.createElement("div");
          dot.className = "chart-combined-dot";
          dot.style.setProperty("--series-color", colorOf(index));
          dots.set(row.key, dot);
          const label = document.createElement("div");
          label.className = "chart-combined-label";
          label.style.setProperty("--series-color", colorOf(index));
          labels.set(row.key, label);
          plot.over.append(dot, label);
        });
      },
      setCursor: scheduleCursor,
      setScale: scheduleCursor,
      // The dots take the color of their line with the theme
      draw: () => {
        for (const [index, row] of props.rows.entries()) {
          dots.get(row.key)?.style.setProperty("--series-color", colorOf(index));
          labels.get(row.key)?.style.setProperty("--series-color", colorOf(index));
        }
      }
    }
  };
}

function valueKey(tagId: number, time: number): string {
  return `${tagId}|${time}`;
}

// Reads the raw values of the data tags in view at X1 and X2 from the database, one after the other per cursor, so
// the other queries of the page keep their slots
async function readCursorValues(signal: AbortSignal) {
  const now = nowSec();
  await Promise.all(
    props.measureTimes.map(async (time) => {
      if (time == null || time > now) {
        return;
      }
      for (const row of props.rows) {
        const key = valueKey(row.plot.dataTagId, time);
        if (hidden.has(row.key) || cursorValues.has(key)) {
          continue;
        }
        try {
          const read = await getRawValueAt(row.plot.dataSourceId, row.plot.dataTagId, time, signal);
          if (signal.aborted) {
            return;
          }
          cursorValues.set(key, read.value);
        } catch {
          if (signal.aborted) {
            return;
          }
          cursorValues.set(key, null);
        }
      }
    })
  );
}

function scheduleCursorValues() {
  window.clearTimeout(readTimer);
  readAbort?.abort();
  readAbort = null;
  // Only the values at the times of the cursors are kept
  const times = props.measureTimes.filter((time): time is number => time != null);
  for (const key of [...cursorValues.keys()]) {
    if (!times.some((time) => key.endsWith(`|${time}`))) {
      cursorValues.delete(key);
    }
  }
  if (times.length === 0) {
    return;
  }
  readTimer = window.setTimeout(() => {
    const abort = new AbortController();
    readAbort = abort;
    void readCursorValues(abort.signal);
  }, CURSOR_READ_DELAY_MS);
}

const bothCursors = computed(() => props.measureTimes[0] != null && props.measureTimes[1] != null);

const legend = computed(() => {
  void tick.value;
  const [x1, x2] = props.measureTimes;
  const now = nowSec();
  // Without the crosshair the last value in view
  const time = cursorTime.value ?? Math.min(rangeMax, now);
  return props.rows.map((row, index) => {
    const plot = row.plot;
    const valueMap = valueMapOfTag(plot.dataTagId)?.entries;
    const text = (value: number | null | undefined) => (value === undefined ? "…" : value == null ? "–" : valueText(plot, value));
    const isHidden = hidden.has(row.key);
    const controller = controllers.get(row.key);
    const at = (cursor: number | null) => {
      if (cursor == null || isHidden) {
        return null;
      }
      // Nothing is known about the future
      return cursor > now ? null : cursorValues.get(valueKey(plot.dataTagId, cursor));
    };
    const first = at(x1);
    const second = at(x2);
    const numeric = !plot.isBool && !valueMap?.length;
    return {
      key: row.key,
      tagId: plot.dataTagId,
      isBool: plot.isBool,
      axis: axes.get(row.key) ?? 0,
      name: titleOf(plot),
      color: colorOf(index),
      dashed: index >= chartColors().series.length,
      hidden: isHidden,
      deleted: plot.isDeleted,
      inactive: !plot.isActive,
      fetching: !isHidden && (controller?.state.fetching ?? true),
      error: controller?.state.error ?? "",
      value: isHidden ? "" : text(valueAtTime(controller?.drawnData ?? null, time)),
      x1: isHidden ? "" : text(first),
      x2: isHidden ? "" : text(second),
      delta: isHidden || !numeric ? "" : first === undefined || second === undefined ? "…" : first == null || second == null ? "–" : formatLabelValue(second - first)
    };
  });
});

function resize() {
  const area = areaRef.value;
  if (!uplot || !area) {
    return;
  }
  uplot.setSize({ width: Math.max(props.width, 120), height: Math.max(area.clientHeight, X_AXIS_HEIGHT + 40) });
  fit();
}

onMounted(() => {
  const target = plotRef.value;
  const area = areaRef.value;
  if (!target || !area) {
    return;
  }
  const { ctx } = props;
  uplot = createTagPlot({
    target,
    seriesName: "",
    isBool: false,
    width: props.width,
    height: Math.max(area.clientHeight, X_AXIS_HEIGHT + 40),
    xMin: ctx.range.min,
    xMax: ctx.range.max,
    onBounds: ctx.range.applyDirect,
    showXAxis: true,
    hoverLabel: false,
    liveLabel: false,
    canStartDrag: ctx.canStartDrag,
    yAxes: combined.yAxes,
    extraPlugins: [
      combined.plugin,
      cursorPlugin(),
      measureCursorsPlugin(ctx.measure, {
        isBool: false,
        timeOnly: true,
        showSpan: () => true,
        getData: () => null,
        getValueAt: async () => null,
        onMove: ctx.onMeasureMove,
        onFitSpan: (min, max) => ctx.range.applySmooth(min, max),
        onReveal: (time) => {
          const half = (ctx.range.max - ctx.range.min) / 2;
          ctx.range.applySmooth(time - half, time + half);
        }
      })
    ]
  });

  for (const row of props.rows) {
    const plot = row.plot;
    const controller = createPlotController({
      target,
      dataSourceId: plot.dataSourceId,
      tagId: plot.dataTagId,
      seriesName: plot.tagName,
      label: titleOf(plot),
      isBool: plot.isBool,
      width: () => props.width,
      getRange: () => [ctx.range.min, ctx.range.max],
      onBounds: ctx.range.applyDirect,
      queue: ctx.queue,
      previewQueue: ctx.previewQueue,
      onArchiveStart: ctx.range.setArchiveStart,
      onData: (key, data, at) => ctx.cache.set(plot.dataTagId, { key, data, at }),
      initial: ctx.cache.get(plot.dataTagId),
      view
    });
    controllers.set(row.key, controller);
    ctx.register(row.key, controller, null);
  }
  setShownYAxes(uplot, combined.shownAxes());
  bumpTick();

  resizeObs = new ResizeObserver(resize);
  resizeObs.observe(area);
  scheduleCursorValues();
});

watch(() => props.width, resize);
watch(() => [props.measureTimes[0], props.measureTimes[1]], scheduleCursorValues);
// A line that is shown again gets its values at the cursors
watch(() => hidden.size, scheduleCursorValues);

onBeforeUnmount(() => {
  resizeObs?.disconnect();
  window.clearTimeout(readTimer);
  readAbort?.abort();
  for (const raf of [fitRaf, cursorRaf, tickRaf]) {
    if (raf) {
      window.cancelAnimationFrame(raf);
    }
  }
  for (const [key, controller] of controllers) {
    props.ctx.unregister(key);
    controller.destroy();
  }
  controllers.clear();
  uplot?.destroy();
  uplot = null;
});

defineExpose({
  /** The data tag whose line is next to the mouse, null away from the lines. */
  nearKey: () => nearKey.value,
  plot: () => uplot
});
</script>
