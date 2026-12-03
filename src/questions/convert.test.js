import { describe, it, expect, vi, afterEach } from "vitest";
import {
  questionsToTermColumns,
  questionsToEasyRows,
  questionsToEffectRows,
  termColumnsFor,
} from "./convert.js";
import { fetchBank } from "./api.js";

const termRows = [
  { prompt: "Cash", answer: { category: "Assets", points: 100 } },
  { prompt: "Accrued Rent", answer: { category: "Liabilities", points: 200 } },
];

describe("questionsToTermColumns", () => {
  it("groups rows by category", () => {
    expect(questionsToTermColumns(termRows)).toEqual({
      Assets: [{ name: "Cash", points: 100 }],
      Liabilities: [{ name: "Accrued Rent", points: 200 }],
    });
  });
  it("builds tutorial names", () => {
    const cols = questionsToTermColumns(termRows, { tutorial: true });
    expect(cols.Assets[0].name).toBe("Cash - Assets");
  });
  it("returns null for empty or null", () => {
    expect(questionsToTermColumns([])).toBeNull();
    expect(questionsToTermColumns(null)).toBeNull();
  });
});

describe("questionsToEasyRows", () => {
  it("maps answer.value to correctAnswer", () => {
    expect(
      questionsToEasyRows([{ prompt: "Q?", answer: { value: "1500" } }])
    ).toEqual([{ question: "Q?", correctAnswer: "1500" }]);
  });
});

describe("questionsToEffectRows", () => {
  const rows = [
    {
      prompt: "Buy",
      answer: { Asset: "+", Liability: "-", SE: "No Effect", NI: "No Effect" },
    },
  ];
  it("drops NI when withNetIncome is false", () => {
    const [r] = questionsToEffectRows(rows, { withNetIncome: false });
    expect(r).toEqual({
      question: "Buy",
      correct: { Asset: "+", Liability: "-", SE: "No Effect" },
    });
    expect("NI" in r.correct).toBe(false);
  });
  it("keeps NI when withNetIncome is true", () => {
    const [r] = questionsToEffectRows(rows, { withNetIncome: true });
    expect(r.correct.NI).toBe("No Effect");
  });
});

describe("fetchBank", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("returns null when fetch rejects", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    expect(await fetchBank("five-elements")).toBeNull();
  });
  it("returns null on 500", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
    expect(await fetchBank("five-elements")).toBeNull();
  });
  it("returns null on empty array", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }));
    expect(await fetchBank("five-elements")).toBeNull();
  });
});

describe("termColumnsFor", () => {
  const sheet = { Assets: [{ name: "Sheet Cash", points: 100 }] };
  it("returns the converted bank when rows exist", () => {
    expect(termColumnsFor(termRows, sheet)).toEqual(questionsToTermColumns(termRows));
  });
  it("passes the tutorial option through", () => {
    expect(termColumnsFor(termRows, sheet, { tutorial: true }).Assets[0].name).toBe("Cash - Assets");
  });
  it("falls back to the sheet columns when the bank is null, undefined or empty", () => {
    expect(termColumnsFor(null, sheet)).toBe(sheet);
    expect(termColumnsFor(undefined, sheet)).toBe(sheet);
    expect(termColumnsFor([], sheet)).toBe(sheet);
  });
});
