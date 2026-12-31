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
  <section class="form-card settings-card value-maps-card">
    <h2>Value mappings</h2>
    <p class="hint value-maps-text">
      A mapping table shows the raw values of a data tag as a display value or text in a color. A data tag gets its
      table in its details. The archive keeps the raw values.
    </p>
    <p v-if="error" class="error-text">{{ error }}</p>

    <table v-if="maps.length" class="value-maps-table">
      <thead>
        <tr>
          <th>Name</th>
          <th>Entries</th>
          <th>Data tags</th>
          <th><span class="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="map in maps" :key="map.id" :class="{ 'is-edited': draft?.id === map.id }">
          <td class="value-maps-name">{{ map.name }}</td>
          <td>
            <span class="value-map-trail" :data-hint="map.entries.length ? undefined : 'No entries'">
              <span
                v-for="(entry, index) in map.entries"
                :key="index"
                class="value-map-chip"
                :style="{ background: entry.color, color: textColorOn(entry.color) }"
                :data-hint="`${entryRangeText(entry)} → ${entry.display}`"
              >{{ entry.display }}</span>
            </span>
          </td>
          <td>{{ formatInteger(map.tagCount) }}</td>
          <td class="value-maps-actions">
            <button class="btn secondary" type="button" :disabled="busy" @click="edit(map)">{{ isAdmin ? "Edit" : "Show" }}</button>
            <button
              v-if="isAdmin"
              class="btn secondary danger-text"
              type="button"
              :disabled="busy || map.tagCount > 0"
              :data-hint="map.tagCount > 0 ? `Used by ${formatInteger(map.tagCount)} data tags` : undefined"
              @click="remove(map)"
            >Delete</button>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-else-if="loaded" class="hint value-maps-text">There are no mapping tables yet.</p>

    <p v-if="isAdmin && !draft" class="value-maps-new">
      <button class="btn" type="button" :disabled="busy || maps.length >= valueMaps.maxMaps" @click="create">New mapping table</button>
    </p>

    <form v-if="draft" class="value-map-editor" @submit.prevent="save">
      <h3>{{ draft.id ? (isAdmin ? "Edit mapping table" : "Mapping table") : "New mapping table" }}</h3>
      <div class="field">
        <label for="valueMapName">Name</label>
        <input id="valueMapName" v-model="draft.name" maxlength="100" autocomplete="off" required :disabled="busy || !isAdmin" />
      </div>

      <div class="value-map-rows" role="table" aria-label="Entries">
        <div class="value-map-row value-map-head" role="row">
          <span role="columnheader">Value</span>
          <span role="columnheader" data-hint="Leave empty for a single value">To</span>
          <span role="columnheader">Display value or text</span>
          <span role="columnheader">Color</span>
          <span></span>
        </div>
        <div v-for="(row, index) in draft.rows" :key="row.key" class="value-map-row" role="row">
          <input v-model="row.from" inputmode="decimal" autocomplete="off" :aria-label="`Value of entry ${index + 1}`" :disabled="busy || !isAdmin" />
          <input v-model="row.to" inputmode="decimal" autocomplete="off" placeholder="–" :aria-label="`End of the range of entry ${index + 1}`" :disabled="busy || !isAdmin" />
          <input v-model="row.display" maxlength="100" autocomplete="off" :aria-label="`Display of entry ${index + 1}`" :disabled="busy || !isAdmin" />
          <input v-model="row.color" class="value-map-color" type="color" :aria-label="`Color of entry ${index + 1}`" :disabled="busy || !isAdmin" />
          <button
            v-if="isAdmin"
            class="panel-close value-map-remove"
            type="button"
            data-hint="Remove the entry"
            :aria-label="`Remove entry ${index + 1}`"
            :disabled="busy"
            @click="draft.rows.splice(index, 1)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
          </button>
          <span v-else></span>
        </div>
      </div>
      <p v-if="draftError" class="error-text">{{ draftError }}</p>

      <div class="value-map-editor-actions">
        <button
          v-if="isAdmin"
          class="btn secondary"
          type="button"
          :disabled="busy || draft.rows.length >= valueMaps.maxEntries"
          @click="addRow"
        >Add entry</button>
        <span class="value-map-editor-space"></span>
        <button class="btn secondary" type="button" :disabled="busy" @click="draft = null">{{ isAdmin ? "Cancel" : "Close" }}</button>
        <button v-if="isAdmin" class="btn" type="submit" :disabled="busy">{{ busy ? "Saving …" : "Save" }}</button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
// The value mapping tables: the list and, below it, the editor of one table with a row per entry.
import { computed, onMounted, ref } from "vue";
import { createValueMap, deleteValueMap, updateValueMap } from "../api";
import { formatInteger } from "../format";
import { isAdmin } from "../session";
import {
  ENTRY_COLORS,
  entriesOverlap,
  entryRangeText,
  reloadValueMaps,
  textColorOn,
  valueMapList,
  valueMaps
} from "../valueMap";
import type { ValueMap, ValueMapEntry } from "../types";

interface DraftRow {
  key: number;
  from: string;
  to: string;
  display: string;
  color: string;
}

interface Draft {
  id: number;
  name: string;
  rows: DraftRow[];
}

const maps = computed(() => valueMapList());
const loaded = computed(() => valueMaps.loaded);
const busy = ref(false);
const error = ref("");
const draft = ref<Draft | null>(null);
const draftError = ref("");
let nextKey = 1;

function newRow(index: number): DraftRow {
  return { key: nextKey++, from: "", to: "", display: "", color: ENTRY_COLORS[index % ENTRY_COLORS.length] };
}

function create() {
  draftError.value = "";
  draft.value = { id: 0, name: "", rows: [newRow(0), newRow(1)] };
}

function edit(map: ValueMap) {
  draftError.value = "";
  draft.value = {
    id: map.id,
    name: map.name,
    rows: map.entries.map((entry) => ({
      key: nextKey++,
      from: String(entry.from),
      to: entry.from === entry.to ? "" : String(entry.to),
      display: entry.display,
      color: entry.color
    }))
  };
}

function addRow() {
  draft.value?.rows.push(newRow(draft.value.rows.length));
}

// A number as it is typed, with a decimal comma or point; null when it is none
function parseNumber(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "") {
    return null;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** The entries of the draft, or the first problem as text. */
function readEntries(rows: DraftRow[]): ValueMapEntry[] | string {
  const entries: ValueMapEntry[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const name = `Entry ${i + 1}`;
    const from = parseNumber(row.from);
    if (from === null) {
      return `${name}: please enter a number as value.`;
    }
    const to = row.to.trim() === "" ? from : parseNumber(row.to);
    if (to === null) {
      return `${name}: the end of the range is not a number.`;
    }
    if (from > to) {
      return `${name}: the start of the range is above its end.`;
    }
    const display = row.display.trim();
    if (!display) {
      return `${name}: please enter a display value or text.`;
    }
    const entry = { from, to, display, color: row.color };
    const other = entries.findIndex((existing) => entriesOverlap(existing, entry));
    if (other >= 0) {
      return `${name} overlaps entry ${other + 1}.`;
    }
    entries.push(entry);
  }
  return entries;
}

async function run(work: () => Promise<unknown>): Promise<boolean> {
  busy.value = true;
  error.value = "";
  try {
    await work();
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : "The change failed.";
    if (draft.value) {
      draftError.value = message;
    } else {
      error.value = message;
    }
    return false;
  } finally {
    await reloadValueMaps();
    busy.value = false;
  }
}

async function save() {
  const current = draft.value;
  if (!current || !isAdmin.value) {
    return;
  }
  draftError.value = "";
  const entries = readEntries(current.rows);
  if (typeof entries === "string") {
    draftError.value = entries;
    return;
  }
  const body = { name: current.name.trim(), entries };
  if (await run(() => (current.id ? updateValueMap(current.id, body) : createValueMap(body)))) {
    draft.value = null;
  }
}

async function remove(map: ValueMap) {
  if (!window.confirm(`Delete the mapping table ${map.name}?`)) {
    return;
  }
  if (draft.value?.id === map.id) {
    draft.value = null;
  }
  await run(() => deleteValueMap(map.id));
}

onMounted(() => {
  void reloadValueMaps();
});
</script>

<style scoped>
.value-maps-card {
  max-width: 52rem;
}

.value-maps-text {
  margin: 0.6rem 0 0;
}

.value-maps-table {
  width: 100%;
  margin-top: 1rem;
  border-collapse: collapse;
}

.value-maps-table th,
.value-maps-table td {
  padding: 0.35rem 0.5rem 0.35rem 0;
  border-bottom: 1px solid var(--border);
  text-align: left;
  vertical-align: middle;
}

.value-maps-table th {
  color: var(--muted);
  font-weight: 600;
}

.value-maps-table tr.is-edited td {
  background: var(--row-selected);
}

.value-maps-name {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.value-maps-actions {
  display: flex;
  gap: 0.4rem;
  justify-content: flex-end;
}

.danger-text {
  color: var(--danger);
}

/* The entries of a table side by side like the segments of a state trail */
.value-map-trail {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  max-width: 22rem;
}

.value-map-chip {
  max-width: 9rem;
  padding: 0.1rem 0.45rem;
  overflow: hidden;
  border-radius: 3px;
  font-size: 0.78rem;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.value-maps-new {
  margin: 1rem 0 0;
}

.value-map-editor {
  display: grid;
  gap: 0.75rem;
  margin-top: 1.4rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border);
}

.value-map-editor h3 {
  margin: 0;
  font-size: var(--font-section);
}

.value-map-editor .field {
  max-width: 24rem;
}

.value-map-rows {
  display: grid;
  gap: 0.35rem;
}

.value-map-row {
  display: grid;
  grid-template-columns: 7rem 7rem minmax(8rem, 1fr) 3rem 2rem;
  gap: 0.4rem;
  align-items: center;
}

.value-map-head {
  color: var(--muted);
  font-size: var(--font-ui);
}

.value-map-row input {
  min-width: 0;
  height: var(--control-size);
  border: 1px solid var(--border);
  border-radius: var(--radius-field);
  padding: 0 0.6rem;
  background: var(--surface);
  color: var(--text);
  font-size: var(--font-ui);
}

.value-map-row input.value-map-color {
  width: 100%;
  padding: 2px;
  cursor: pointer;
}

.value-map-remove {
  position: static;
}

.value-map-editor-actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.value-map-editor-space {
  flex: 1 1 auto;
}
</style>
