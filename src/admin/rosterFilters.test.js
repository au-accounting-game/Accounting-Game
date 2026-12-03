import { describe, it, expect } from "vitest";
import {
  parseSectionCode,
  buildShowingOptions,
  rowMatchesFilter,
  labelForFilter,
} from "./rosterFilters.js";
import { ADMIN_PAGES } from "./adminPages.js";

const CODES = [
  "2026F_ACCT2110_001",
  "2026F_ACCT5110_001",
  "2026F_ACCT5110_006",
  "2026S_ACCT2110_001",
  "2026S_ACCT5110_002",
];

describe("parseSectionCode", () => {
  it("parses Fall, Spring and Summer", () => {
    expect(parseSectionCode("2026F_ACCT2110_001")).toEqual({
      code: "2026F_ACCT2110_001", course: "ACCT 2110", term: "Fall 2026", number: "001", label: "Fall 2026 · 001",
    });
    expect(parseSectionCode("2026S_ACCT5110_002").label).toBe("Spring 2026 · 002");
    expect(parseSectionCode("2025U_ACCT2110_003").label).toBe("Summer 2025 · 003");
  });
  it("handles unparseable codes", () => {
    expect(parseSectionCode("TEST")).toMatchObject({ code: "TEST", course: null, label: "TEST" });
    expect(parseSectionCode("2026X_ACCT2110_1").course).toBeNull();
  });
});

describe("buildShowingOptions", () => {
  it("orders courses, terms and sections", () => {
    const out = buildShowingOptions(CODES).map((o) => (o.indent ? "  " : "") + o.label);
    expect(out).toEqual([
      "All Students",
      "ACCT 2110 — all sections",
      "  Fall 2026 · 001",
      "  Spring 2026 · 001",
      "ACCT 5110 — all sections",
      "  Fall 2026 · 001",
      "  Fall 2026 · 006",
      "  Spring 2026 · 002",
    ]);
    const opts = buildShowingOptions(CODES);
    expect(opts[0]).toEqual({ key: "all", label: "All Students", indent: false });
    expect(opts[1].key).toBe("course:ACCT 2110");
    expect(opts[2].key).toBe("section:2026F_ACCT2110_001");
  });
  it("sorts newest term first, Fall > Summer > Spring", () => {
    const out = buildShowingOptions(["2025F_ACCT2110_001", "2026S_ACCT2110_001", "2026U_ACCT2110_001", "2026F_ACCT2110_001"]).map((o) => o.label);
    expect(out.slice(2)).toEqual(["Fall 2026 · 001", "Summer 2026 · 001", "Spring 2026 · 001", "Fall 2025 · 001"]);
  });
  it("returns only All Students for empty input", () => {
    expect(buildShowingOptions([])).toEqual([{ key: "all", label: "All Students", indent: false }]);
  });
  it("ignores duplicates", () => {
    const opts = buildShowingOptions(["2026F_ACCT2110_001", "2026F_ACCT2110_001"]);
    expect(opts.filter((o) => o.key.startsWith("section:"))).toHaveLength(1);
  });
  it("adds Other group last for odd codes", () => {
    const opts = buildShowingOptions(["TEST", "2026F_ACCT2110_001"]);
    expect(opts.slice(-2)).toEqual([
      { key: "course:Other", label: "Other", indent: false },
      { key: "section:TEST", label: "TEST", indent: true },
    ]);
  });
});

describe("rowMatchesFilter", () => {
  it("matches all, course, section", () => {
    const row = { section: "2026F_ACCT2110_001" };
    expect(rowMatchesFilter(row, "all")).toBe(true);
    expect(rowMatchesFilter(row, "course:ACCT 2110")).toBe(true);
    expect(rowMatchesFilter(row, "course:ACCT 5110")).toBe(false);
    expect(rowMatchesFilter(row, "section:2026F_ACCT2110_001")).toBe(true);
    expect(rowMatchesFilter(row, "section:2026F_ACCT5110_006")).toBe(false);
  });
  it("handles multi-section rows with whitespace", () => {
    const row = { section: "2026F_ACCT2110_001 , 2026S_ACCT5110_002" };
    expect(rowMatchesFilter(row, "course:ACCT 2110")).toBe(true);
    expect(rowMatchesFilter(row, "course:ACCT 5110")).toBe(true);
    expect(rowMatchesFilter(row, "section:2026F_ACCT2110_001")).toBe(true);
    expect(rowMatchesFilter(row, "section:2026S_ACCT5110_002")).toBe(true);
    expect(rowMatchesFilter(row, "section:2026F_ACCT5110_006")).toBe(false);
  });
  it("matches Other against unparseable codes", () => {
    expect(rowMatchesFilter({ section: "TEST" }, "course:Other")).toBe(true);
    expect(rowMatchesFilter({ section: "2026F_ACCT2110_001" }, "course:Other")).toBe(false);
  });
  it("tolerates missing section and unknown keys", () => {
    expect(rowMatchesFilter({}, "course:ACCT 2110")).toBe(false);
    expect(rowMatchesFilter({ section: "x" }, "bogus")).toBe(true);
  });
});

describe("labelForFilter", () => {
  it("returns label or All Students", () => {
    const opts = buildShowingOptions(CODES);
    expect(labelForFilter("section:2026F_ACCT5110_006", opts)).toBe("Fall 2026 · 006");
    expect(labelForFilter("nope", opts)).toBe("All Students");
  });
});

describe("ADMIN_PAGES", () => {
  it("lists the two pages", () => {
    expect(ADMIN_PAGES.map((p) => p.label)).toEqual(["Students", "Answer Sheet"]);
    expect(ADMIN_PAGES.find((p) => p.key === "students").scene).toBe("AdminDash");
    expect(ADMIN_PAGES.find((p) => p.key === "answers").scene).toBe("AdminAnswerSheet");
  });
});
