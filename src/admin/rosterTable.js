// Pure helpers for the admin Students table: columns, Showing filter +
// search + sort, per-student grouping, footer count and CSV export.
// Ported from the Phaser AdminDash page; render and CSV share
// filterSortRows so both always show/export the same rows in the same order.
// No DOM access here.

import { rowMatchesFilter, labelForFilter } from "./rosterFilters.js";

// game names for the 6 games, coming from spreadsheet
export const GAME_NAMES = {
  "game1": "Db. vs. Cr.",
  "game2": "Elements",
  "game3-1": "Balance",
  "game3-2": "Effects + NI",
  "game3-3": "Errors",
  "game3-4": "Effects",
};

export const DEFAULT_SORT_KEY = "name";
export const EMPTY_SEARCH_MESSAGE = "No students match your search.";
export const EMPTY_FILTER_MESSAGE = "No students in this class or section yet.";

// string truncation with ellipsis for column values
export function truncateText(str, max) {
  return (str && str.length > max) ? str.slice(0, max - 1) + "…" : (str || "");
}

const gameName = (s) => GAME_NAMES[s.game] || s.game;

// isGroupLabel columns (Section, Name) are shown only on a student's first row
export const STUDENT_COLUMNS = [
  { key: "section", label: "Section", isGroupLabel: true, get: (s) => truncateText(String(s.section), 20), sortValue: (s) => String(s.section).toLowerCase() },
  { key: "name", label: "Name", isGroupLabel: true, get: (s) => truncateText(s.name, 17), sortValue: (s) => (s.name || "").toLowerCase() },
  { key: "game", label: "Game", get: (s) => gameName(s), sortValue: (s) => gameName(s).toLowerCase() },
  { key: "rounds", label: "Rounds", get: (s) => String(s.rounds), sortValue: (s) => s.rounds },
  { key: "avg", label: "Avg", get: (s) => s.avg.toFixed(0), sortValue: (s) => s.avg },
  { key: "top", label: "Top", get: (s) => String(s.top), sortValue: (s) => s.top },
  { key: "bottom", label: "Bottom", get: (s) => String(s.bottom), sortValue: (s) => s.bottom },
  { key: "time", label: "Time", get: (s) => `${s.total_time || 0}s`, sortValue: (s) => s.total_time || 0 },
];

export const groupKey = (s) => `${s.name}|${s.section}`;

export function matchesSearch(s, q) {
  return (s.name || "").toLowerCase().includes(q) || String(s.section).toLowerCase().includes(q);
}

// The sort column for sortKey; an unknown key falls back to the first
// column, ascending.
export function resolveSort(sortKey, sortDir, columns = STUDENT_COLUMNS) {
  const col = columns.find((c) => c.key === sortKey);
  return col ? { column: col, sortKey, sortDir } : { column: columns[0], sortKey: columns[0].key, sortDir: 1 };
}

// base: rows the Showing filter keeps (before search).
// rows: base, searched (trimmed, case-insensitive) and sorted; rawData is
// never mutated. sortKey/sortDir are the ones actually applied.
export function filterSortRows(rawData, { filterKey = "all", query = "", sortKey = DEFAULT_SORT_KEY, sortDir = 1 } = {}) {
  const data = Array.isArray(rawData) ? rawData : [];
  const base = data.filter((row) => rowMatchesFilter(row, filterKey));
  const q = String(query || "").trim().toLowerCase();
  const rows = q ? base.filter((item) => matchesSearch(item, q)) : base.slice();
  const sort = resolveSort(sortKey, sortDir);
  rows.sort((a, b) => {
    const va = sort.column.sortValue(a);
    const vb = sort.column.sortValue(b);
    if (va < vb) return -1 * sort.sortDir;
    if (va > vb) return 1 * sort.sortDir;
    return 0;
  });
  return { base, rows, sortKey: sort.sortKey, sortDir: sort.sortDir };
}

// One entry per table row. A new group starts whenever the student
// changes; groupIndex counts groups (zebra shading on even groups).
export function groupRows(rows) {
  let prev = Symbol("initial");
  let groupIndex = -1;
  return rows.map((item) => {
    const key = groupKey(item);
    const isFirstInGroup = key !== prev;
    if (isFirstInGroup) {
      groupIndex++;
      prev = key;
    }
    return { item, isFirstInGroup, groupIndex };
  });
}

// Cell text for a row; group-label columns are blank after the first row.
export function cellText(column, entry) {
  return column.isGroupLabel && !entry.isFirstInGroup ? "" : column.get(entry.item);
}

// "12 students" / "3 of 12 students" - counts distinct students
export function formatCount(base, rows, query) {
  const count = (list) => new Set(list.map(groupKey)).size;
  const total = count(base);
  const noun = total === 1 ? "student" : "students";
  return String(query || "").trim() ? `${count(rows)} of ${total} ${noun}` : `${total} ${noun}`;
}

export function emptyMessage(base, query) {
  return base.length === 0 && !String(query || "").trim() ? EMPTY_FILTER_MESSAGE : EMPTY_SEARCH_MESSAGE;
}

function csvEscape(val) {
  const s = String(val);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// CSV text: header of column labels, then each row's column values
// (the same values the table shows on a row, without group blanking).
export function buildCsv(rows, columns = STUDENT_COLUMNS) {
  const lines = [columns.map((c) => csvEscape(c.label)).join(",")];
  rows.forEach((item) => {
    lines.push(columns.map((c) => csvEscape(c.get(item))).join(","));
  });
  return lines.join("\n");
}

// A section filter exports as the section code; anything else as its label.
export function csvFileName(filterKey, options) {
  const label = labelForFilter(filterKey, options);
  const name = filterKey.startsWith("section:") ? filterKey.slice("section:".length) : label;
  return `${(name || label).replace(/[^a-z0-9]+/gi, "_").toLowerCase()}.csv`;
}
