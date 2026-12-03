import { describe, it, expect } from "vitest";
import { formatAnswer, effectParts, answerSortValue, defaultAnswer, banksForClass, CLASS_FILTERS } from "./answerFormat.js";

describe("formatAnswer", () => {
  it("term answers show the category", () => {
    expect(formatAnswer("term", { category: "Assets", points: 200 })).toBe("Assets");
  });

  it("number answers show the value", () => {
    expect(formatAnswer("number", { value: "1500" })).toBe("1500");
  });

  it("effect answers show A/L/SE/NI with a middle dot separator", () => {
    expect(formatAnswer("sign", { Asset: "+", Liability: "No Effect", SE: "+", NI: "+" })).toBe(
      "A: + · L: No Effect · SE: + · NI: +"
    );
    expect(formatAnswer("code", { Asset: "U", Liability: "O", SE: "NE", NI: "NE" })).toBe(
      "A: U · L: O · SE: NE · NI: NE"
    );
  });
});

describe("answerSortValue", () => {
  it("sorts number answers numerically", () => {
    expect(answerSortValue("number", { value: "900" })).toBeLessThan(answerSortValue("number", { value: "1500" }));
  });
});

describe("defaultAnswer", () => {
  it("fills each kind with its first allowed value", () => {
    expect(defaultAnswer("term", ["Debits", "Credits"])).toEqual({ category: "Debits", points: 100 });
    expect(defaultAnswer("number")).toEqual({ value: "" });
    expect(defaultAnswer("sign")).toEqual({ Asset: "+", Liability: "+", SE: "+", NI: "+" });
    expect(defaultAnswer("code")).toEqual({ Asset: "U", Liability: "U", SE: "U", NI: "U" });
  });
});

describe("banksForClass", () => {
  const keys = [
    "normal-balance", "normal-balance-2110", "five-elements", "five-elements-2110",
    "equation-easy", "effects-medium", "effects-hard",
  ];
  const all = keys.map((bank) => ({ bank }));
  const ids = (list) => list.map((b) => b.bank);

  it("lists All classes first", () => {
    expect(CLASS_FILTERS.map((c) => c.key)).toEqual(["all", "2110", "default"]);
  });
  it("all returns every bank", () => {
    expect(ids(banksForClass("all", all))).toEqual(keys);
  });
  it("2110 returns its banks in original order", () => {
    expect(ids(banksForClass("2110", all))).toEqual([
      "normal-balance-2110", "five-elements-2110", "equation-easy", "effects-medium",
    ]);
  });
  it("default returns the other classes' banks in original order", () => {
    expect(ids(banksForClass("default", all))).toEqual([
      "normal-balance", "five-elements", "equation-easy", "effects-medium", "effects-hard",
    ]);
  });
  it("unknown bank keys appear only under all", () => {
    const withNew = [...all, { bank: "brand-new" }];
    expect(ids(banksForClass("all", withNew))).toContain("brand-new");
    expect(ids(banksForClass("2110", withNew))).not.toContain("brand-new");
    expect(ids(banksForClass("default", withNew))).not.toContain("brand-new");
  });
  it("unknown classKey behaves like all", () => {
    expect(ids(banksForClass("nope", all))).toEqual(keys);
    expect(ids(banksForClass(undefined, all))).toEqual(keys);
  });
});

describe("effectParts", () => {
  it("gives one part per account and flags the no-change value", () => {
    expect(effectParts("sign", { Asset: "+", Liability: "No Effect", SE: "-" })).toEqual([
      { key: "Asset", short: "A", value: "+", neutral: false },
      { key: "Liability", short: "L", value: "No Effect", neutral: true },
      { key: "SE", short: "SE", value: "-", neutral: false },
      { key: "NI", short: "NI", value: "?", neutral: false },
    ]);
    expect(effectParts("code", { Asset: "U", Liability: "O", SE: "NE", NI: "NE" }).map((p) => p.neutral)).toEqual([
      false, false, true, true,
    ]);
  });
});
