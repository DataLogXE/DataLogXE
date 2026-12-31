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

// The same rules as DataTagNameFilter.cs and EventTextFilter.cs: case-insensitive "contains", * and ? as wildcards,
// a ^ at the start or the end anchors the text there ("^motor", "current^", "^motor.current^").
export type TextFilter =
  | { kind: "none" }
  | { kind: "contains"; needle: string; anchorStart: boolean; anchorEnd: boolean }
  | { kind: "wildcard"; pattern: string; anchorStart: boolean; anchorEnd: boolean };

export function parseTextFilter(query: string): TextFilter {
  let text = query.trim().replaceAll("\"", "");
  const anchorStart = text.startsWith("^");
  if (anchorStart) {
    text = text.slice(1);
  }

  const anchorEnd = text.endsWith("^");
  if (anchorEnd) {
    text = text.slice(0, -1);
  }

  if (text.length === 0) {
    return { kind: "none" };
  }

  if (hasWildcard(text)) {
    return { kind: "wildcard", pattern: text.toLowerCase(), anchorStart, anchorEnd };
  }

  return { kind: "contains", needle: text.toLowerCase(), anchorStart, anchorEnd };
}

export function anyTextMatches(filter: TextFilter, values: Array<string | null | undefined>): boolean {
  if (filter.kind === "none") {
    return true;
  }

  for (const value of values) {
    if (textMatches(filter, value)) {
      return true;
    }
  }

  return false;
}

function textMatches(filter: TextFilter, value: string | null | undefined): boolean {
  const text = (value ?? "").toLowerCase();
  if (filter.kind === "contains") {
    if (filter.anchorStart && filter.anchorEnd) {
      return text === filter.needle;
    }

    if (filter.anchorStart) {
      return text.startsWith(filter.needle);
    }

    if (filter.anchorEnd) {
      return text.endsWith(filter.needle);
    }

    return text.includes(filter.needle);
  }

  if (filter.kind === "wildcard") {
    const head = filter.anchorStart ? "" : "*";
    const tail = filter.anchorEnd ? "" : "*";
    return globMatch(text, `${head}${filter.pattern}${tail}`);
  }

  return true;
}

function hasWildcard(query: string): boolean {
  return query.includes("*") || query.includes("?");
}

function globMatch(text: string, pattern: string): boolean {
  let textIndex = 0;
  let patternIndex = 0;
  let starPatternIndex = -1;
  let starTextIndex = -1;

  while (textIndex < text.length) {
    const patternChar = pattern[patternIndex];
    if (patternIndex < pattern.length && (patternChar === "?" || patternChar === text[textIndex])) {
      textIndex += 1;
      patternIndex += 1;
      continue;
    }

    if (patternIndex < pattern.length && patternChar === "*") {
      starPatternIndex = patternIndex;
      starTextIndex = textIndex;
      patternIndex += 1;
      continue;
    }

    if (starPatternIndex >= 0) {
      patternIndex = starPatternIndex + 1;
      starTextIndex += 1;
      textIndex = starTextIndex;
      continue;
    }

    return false;
  }

  while (patternIndex < pattern.length && pattern[patternIndex] === "*") {
    patternIndex += 1;
  }

  return patternIndex === pattern.length;
}
