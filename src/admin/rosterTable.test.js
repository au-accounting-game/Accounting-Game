import { describe, it, expect } from "vitest";
import {
  STUDENT_COLUMNS,
  truncateText,
  filterSortRows,
  groupRows,
  cellText,
  formatCount,
  emptyMessage,
  buildCsv,
  csvFileName,
} from "./rosterTable.js";
import { buildShowingOptions } from "./rosterFilters.js";

const row = (name, section, game, extra = {}) => ({
  name, section, game, rounds: 3, avg: 1500.4, top: 2000, bottom: 900, total_time: 120, ...extra,
});

const DATA = [
  row("Brooke Nguyen", "2026S_ACCT2110_001", "game3-3"),
  row("Alex Ramirez", "2026F_ACCT2110_001", "game1", { avg: 1103.6, total_time: 945 }),
  row("Alex Ramirez", "2026F_ACCT2110_001", "game2"),
  row("Chase Patel", "2026F_ACCT5110_001", "game3-2", { total_time: null }),
];

describe("columns", () => {
  it("keeps today's columns in order", () => {
    expect(STUDENT_COLUMNS.map((c) => c.label)).toEqual(["Section", "Name", "Game", "Rounds", "Avg", "Top", "Bottom", "Time"]);
  });
  it("formats cells like the Phaser page", () => {
    const get = (key, s) => STUDENT_COLUMNS.find((c) => c.key === key).get(s);
    expect(get("game", DATA[1])).toBe("Db. vs. Cr.");
    expect(get("game", row("x", "y", "game9"))).toBe("game9");
    expect(get("avg", DATA[1])).toBe("1104");
    expect(get("time", DATA[1])).toBe("945s");
    expect(get("time", DATA[3])).toBe("0s");
    expect(get("name", row("Bartholomew Montgomery", "S", "game1"))).toBe("Bartholomew Mont…");
    expect(get("section", row("x", "2026F_ACCT2110_001,2026S_ACCT2110_001", "game1"))).toBe("2026F_ACCT2110_001,…");
  });
});

describe("truncateText", () => {
  it("adds an ellipsis only past max", () => {
    expect(truncateText("abcdef", 6)).toBe("abcdef");
    expect(truncateText("abcdefg", 6)).toBe("abcde…");
    expect(truncateText(null, 6)).toBe("");
  });
});

describe("filterSortRows", () => {
  it("sorts by name ascending by default without mutating the input", () => {
    const copy = DATA.slice();
    const { rows, base } = filterSortRows(DATA);
    expect(rows.map((r) => r.name)).toEqual(["Alex Ramirez", "Alex Ramirez", "Brooke Nguyen", "Chase Patel"]);
    expect(base).toHaveLength(4);
    expect(DATA).toEqual(copy);
  });
  it("applies the Showing filter before search", () => {
    const { base, rows } = filterSortRows(DATA, { filterKey: "course:ACCT 2110", query: "alex" });
    expect(base).toHaveLength(3);
    expect(rows.map((r) => r.game)).toEqual(["game1", "game2"]);
  });
  it("searches name or section, trimmed and case-insensitive", () => {
    expect(filterSortRows(DATA, { query: "  BROOKE " }).rows).toHaveLength(1);
    expect(filterSortRows(DATA, { query: "5110" }).rows.map((r) => r.name)).toEqual(["Chase Patel"]);
  });
  it("sorts descending and by numeric columns", () => {
    const { rows } = filterSortRows(DATA, { sortKey: "time", sortDir: -1 });
    expect(rows.map((r) => r.total_time)).toEqual([945, 120, 120, null]);
  });
  it("falls back to the first column for an unknown sort key", () => {
    const res = filterSortRows(DATA, { sortKey: "nope", sortDir: -1 });
    expect(res.sortKey).toBe("section");
    expect(res.sortDir).toBe(1);
    expect(res.rows[0].section).toBe("2026F_ACCT2110_001");
  });
});

describe("groupRows / cellText", () => {
  it("shows Section and Name on a student's first row only", () => {
    const entries = groupRows(filterSortRows(DATA).rows);
    expect(entries.map((e) => [e.isFirstInGroup, e.groupIndex])).toEqual([[true, 0], [false, 0], [true, 1], [true, 2]]);
    const name = STUDENT_COLUMNS.find((c) => c.key === "name");
    const game = STUDENT_COLUMNS.find((c) => c.key === "game");
    expect(cellText(name, entries[0])).toBe("Alex Ramirez");
    expect(cellText(name, entries[1])).toBe("");
    expect(cellText(game, entries[1])).toBe("Elements");
  });
});

describe("formatCount / emptyMessage", () => {
  it("counts distinct students", () => {
    const { base, rows } = filterSortRows(DATA);
    expect(formatCount(base, rows, "")).toBe("3 students");
    const s = filterSortRows(DATA, { query: "alex" });
    expect(formatCount(s.base, s.rows, "alex")).toBe("1 of 3 students");
    const one = filterSortRows([DATA[0]]);
    expect(formatCount(one.base, one.rows, " ")).toBe("1 student");
  });
  it("picks the empty message", () => {
    expect(emptyMessage([], "")).toBe("No students in this class or section yet.");
    expect(emptyMessage([], "zz")).toBe("No students match your search.");
    expect(emptyMessage(DATA, "zz")).toBe("No students match your search.");
  });
});

describe("buildCsv", () => {
  it("writes the header and every row's values (no group blanking)", () => {
    const csv = buildCsv(filterSortRows(DATA, { query: "alex" }).rows);
    expect(csv).toBe(
      "Section,Name,Game,Rounds,Avg,Top,Bottom,Time\n" +
      "2026F_ACCT2110_001,Alex Ramirez,Db. vs. Cr.,3,1104,2000,900,945s\n" +
      "2026F_ACCT2110_001,Alex Ramirez,Elements,3,1500,2000,900,120s"
    );
  });
  it("escapes commas and quotes", () => {
    const csv = buildCsv([row('Smith, "Jo"', "S1", "game1")]);
    expect(csv.split("\n")[1]).toBe('S1,"Smith, ""Jo""",Db. vs. Cr.,3,1500,2000,900,120s');
  });
});

describe("csvFileName", () => {
  const options = buildShowingOptions(["2026F_ACCT2110_001"]);
  it("uses the section code for a section", () => {
    expect(csvFileName("section:2026F_ACCT2110_001", options)).toBe("2026f_acct2110_001.csv");
  });
  it("uses the label otherwise", () => {
    expect(csvFileName("all", options)).toBe("all_students.csv");
    expect(csvFileName("course:ACCT 2110", options)).toBe("acct_2110_all_sections.csv");
    expect(csvFileName("course:Gone", options)).toBe("all_students.csv");
  });
});
