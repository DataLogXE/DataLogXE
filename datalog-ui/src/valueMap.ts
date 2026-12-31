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

// The value mapping tables: a data tag with a table shows its raw values as the display value or text of the entry
// they fall into, in the color of the entry. The archive keeps the raw values. The rules are the same as in
// DataLogLib/Common/ValueMapRules.cs, keep both in sync.

import { reactive } from "vue";
import { getValueMaps } from "./api";
import type { ValueMap, ValueMapEntry, ValueMapList } from "./types";

/** The color of a value without an entry in the mapping table of its data tag. */
export const UNMAPPED_COLOR = "#8a8f98";

/** Colors offered for a new entry, one after the other. */
export const ENTRY_COLORS = ["#2e9e5b", "#d64545", "#e0a100", "#3b82c4", "#8b5fbf", "#1aa3a3", "#e2703a", "#7a8089"];

export function isSingle(entry: ValueMapEntry): boolean {
  return entry.from === entry.to;
}

/**
 * Two entries overlap when they share more than an end: two ranges may meet in one value, and a single value may be
 * the end of a range, but not lie inside one or exist twice.
 */
export function entriesOverlap(a: ValueMapEntry, b: ValueMapEntry): boolean {
  if (isSingle(a) && isSingle(b)) {
    return a.from === b.from;
  }
  return a.from < b.to && b.from < a.to;
}

/**
 * The entry of a raw value, null when none fits. The archive holds 32-bit floats, so the limits are compared as such
 * (0.1 fits the archived 0.1). Where entries meet in one value, a single value wins over a range and else the range
 * that starts there.
 */
export function resolveEntry(entries: readonly ValueMapEntry[] | null | undefined, value: number | null | undefined): ValueMapEntry | null {
  if (!entries || value == null || Number.isNaN(value)) {
    return null;
  }
  let best: ValueMapEntry | null = null;
  for (const entry of entries) {
    if (value < Math.fround(entry.from) || value > Math.fround(entry.to)) {
      continue;
    }
    if (
      best === null
      || (isSingle(entry) && !isSingle(best))
      || (isSingle(entry) === isSingle(best) && entry.from > best.from)
    ) {
      best = entry;
    }
  }
  return best;
}

/** The raw values of an entry as text: one value or "from … to". */
export function entryRangeText(entry: ValueMapEntry): string {
  return isSingle(entry) ? String(entry.from) : `${entry.from} … ${entry.to}`;
}

/** Black or white, whichever reads better on the color (#rrggbb). */
export function textColorOn(color: string): string {
  const value = Number.parseInt(color.slice(1), 16);
  if (!Number.isFinite(value)) {
    return "#000000";
  }
  const luminance = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
  return luminance > 150 ? "#000000" : "#ffffff";
}

// The tables and the table of each data tag, loaded once after the sign-in and again after every change
const state = reactive({
  loaded: false,
  maps: new Map<number, ValueMap>(),
  mapIdByTag: new Map<number, number>(),
  maxMaps: 100,
  maxEntries: 64
});

let loading: Promise<void> | null = null;

function apply(list: ValueMapList) {
  state.maps = new Map(list.items.map((map) => [map.id, map]));
  const byTag = new Map<number, number>();
  list.tagIds.forEach((tagId, index) => byTag.set(tagId, list.tagMapIds[index]));
  state.mapIdByTag = byTag;
  state.maxMaps = list.maxMaps;
  state.maxEntries = list.maxEntries;
  state.loaded = true;
}

/** Loads the tables again; a failure keeps what is loaded, so the pages show raw values at worst. */
export function reloadValueMaps(): Promise<void> {
  loading ??= getValueMaps()
    .then(apply)
    .catch(() => undefined)
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Loads the tables when they are not loaded yet. */
export function ensureValueMaps(): Promise<void> {
  return state.loaded ? Promise.resolve() : reloadValueMaps();
}

export function clearValueMaps() {
  state.loaded = false;
  state.maps = new Map();
  state.mapIdByTag = new Map();
}

export const valueMaps = state;

export function valueMapList(): ValueMap[] {
  return [...state.maps.values()];
}

export function valueMapIdOfTag(tagId: number): number | null {
  return state.mapIdByTag.get(tagId) ?? null;
}

/** The mapping table of a data tag, null when it shows its raw values. */
export function valueMapOfTag(tagId: number | null | undefined): ValueMap | null {
  if (tagId == null) {
    return null;
  }
  const mapId = state.mapIdByTag.get(tagId);
  return mapId == null ? null : state.maps.get(mapId) ?? null;
}

/** The tables of the data tags after an assignment that the server took, so the pages follow without a reload. */
export function setTagValueMap(tagIds: readonly number[], mapId: number | null) {
  const byTag = new Map(state.mapIdByTag);
  for (const tagId of tagIds) {
    if (mapId == null) {
      byTag.delete(tagId);
    } else {
      byTag.set(tagId, mapId);
    }
  }
  state.mapIdByTag = byTag;
}

export interface MappedValue {
  /** The display value or text of the entry. */
  text: string;
  color: string;
}

/**
 * How a raw value of the data tag shows: null without a mapping table or without an entry for the value, which then
 * shows as the raw value.
 */
export function mapTagValue(tagId: number | null | undefined, value: number | null | undefined): MappedValue | null {
  const entry = resolveEntry(valueMapOfTag(tagId)?.entries, value);
  return entry ? { text: entry.display, color: entry.color } : null;
}
