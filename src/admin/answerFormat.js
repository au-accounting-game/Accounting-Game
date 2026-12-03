// Pure helpers for the Answer Sheet: how each bank kind's answer is shown in
// the table and which values its form controls offer. No DOM access here.

export const POINT_VALUES = [100, 200, 300];

// Effect banks store one value per account; the table shows short labels.
export const EFFECT_FIELDS = [
  { key: "Asset", short: "A" },
  { key: "Liability", short: "L" },
  { key: "SE", short: "SE" },
  { key: "NI", short: "NI" },
];

export const EFFECT_VALUES = {
  sign: ["+", "-", "No Effect"],
  code: ["U", "O", "NE"],
};

export const isEffectKind = (kind) => kind === "sign" || kind === "code";

// Text for the "Correct answer" column.
export function formatAnswer(kind, answer) {
  const a = answer || {};
  if (kind === "term") return String(a.category ?? "");
  if (kind === "number") return String(a.value ?? "");
  if (isEffectKind(kind)) {
    return EFFECT_FIELDS.map((f) => `${f.short}: ${a[f.key] ?? "?"}`).join(" · ");
  }
  return JSON.stringify(a);
}

// Effect answers as one part per account, for the table's aligned slots.
// "neutral" marks the no-change value so the real changes stand out.
const NEUTRAL_EFFECTS = ["No Effect", "NE"];
export function effectParts(kind, answer) {
  const a = answer || {};
  return EFFECT_FIELDS.map((f) => {
    const value = String(a[f.key] ?? "?");
    return { key: f.key, short: f.short, value, neutral: NEUTRAL_EFFECTS.includes(value) };
  });
}

// Value used when sorting the "Correct answer" column.
export function answerSortValue(kind, answer) {
  if (kind === "number") {
    const n = Number(answer?.value);
    return Number.isFinite(n) ? n : -Infinity;
  }
  return formatAnswer(kind, answer).toLowerCase();
}

// Starting answer for the Add form.
export function defaultAnswer(kind, categories = []) {
  if (kind === "term") return { category: categories[0] ?? "", points: POINT_VALUES[0] };
  if (kind === "number") return { value: "" };
  if (isEffectKind(kind)) {
    const first = EFFECT_VALUES[kind][0];
    return Object.fromEntries(EFFECT_FIELDS.map((f) => [f.key, first]));
  }
  return {};
}

// Class filter for the Answer Sheet: which banks each class's students play
// (mirrors SettingScene "Class", MainMenuScene/EffectsSelect, MainScene.termSource).
// banks === null means "no filtering" (also shows banks the mapping doesn't know).
export const CLASS_FILTERS = [
  { key: "all", label: "All classes", banks: null },
  {
    key: "2110",
    label: "ACCT 2110",
    banks: ["normal-balance-2110", "five-elements-2110", "equation-easy", "effects-medium"],
  },
  {
    key: "default",
    label: "ACCT 5110",
    banks: ["normal-balance", "five-elements", "equation-easy", "effects-medium", "effects-hard"],
  },
];

// Banks visible for a class, in their original order. Unknown classKey = all.
export function banksForClass(classKey, allBanks) {
  const list = Array.isArray(allBanks) ? allBanks : [];
  const entry = CLASS_FILTERS.find((c) => c.key === classKey);
  if (!entry || !entry.banks) return list.slice();
  return list.filter((b) => entry.banks.includes(b.bank));
}
