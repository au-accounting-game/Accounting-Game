// Pure helpers for the admin roster's "Showing" filter (class / section).
// No DOM access here.

const TERM_NAMES = { F: "Fall", S: "Spring", U: "Summer" };
// Higher rank sorts first within a year: Fall > Summer > Spring.
const TERM_RANK = { F: 3, U: 2, S: 1 };
const CODE_RE = /^(\d{4})([FSU])_([A-Za-z]+)(\d+)_(\d+)$/;

export const ALL_KEY = "all";
const ALL_OPTION = { key: ALL_KEY, label: "All Students", indent: false };
const OTHER = "Other";

export function parseSectionCode(code) {
  const raw = String(code ?? "").trim();
  const m = CODE_RE.exec(raw);
  if (!m) return { code: raw, course: null, term: null, number: null, label: raw };
  const [, year, letter, dept, courseNo, number] = m;
  const term = `${TERM_NAMES[letter]} ${year}`;
  return {
    code: raw,
    course: `${dept.toUpperCase()} ${courseNo}`,
    term,
    number,
    label: `${term} · ${number}`,
  };
}

function termSortKey(code) {
  const m = CODE_RE.exec(code);
  return { year: Number(m[1]), rank: TERM_RANK[m[2]] };
}

function compareSections(a, b) {
  const ka = termSortKey(a.code);
  const kb = termSortKey(b.code);
  if (ka.year !== kb.year) return kb.year - ka.year;
  if (ka.rank !== kb.rank) return kb.rank - ka.rank;
  return a.number.localeCompare(b.number, undefined, { numeric: true });
}

const sectionOption = (p) => ({ key: `section:${p.code}`, label: p.label, indent: true });

export function buildShowingOptions(sectionCodes) {
  const codes = [...new Set((Array.isArray(sectionCodes) ? sectionCodes : []).map((c) => String(c ?? "").trim()).filter(Boolean))];
  const parsed = codes.map(parseSectionCode);
  const options = [{ ...ALL_OPTION }];

  const byCourse = new Map();
  for (const p of parsed) {
    if (!p.course) continue;
    if (!byCourse.has(p.course)) byCourse.set(p.course, []);
    byCourse.get(p.course).push(p);
  }
  for (const course of [...byCourse.keys()].sort()) {
    options.push({ key: `course:${course}`, label: `${course} — all sections`, indent: false });
    for (const p of byCourse.get(course).sort(compareSections)) options.push(sectionOption(p));
  }

  const others = parsed.filter((p) => !p.course);
  if (others.length) {
    options.push({ key: `course:${OTHER}`, label: OTHER, indent: false });
    for (const p of others) options.push(sectionOption(p));
  }
  return options;
}

export function rowMatchesFilter(row, key) {
  if (key === ALL_KEY) return true;
  const isCourse = typeof key === "string" && key.startsWith("course:");
  const isSection = typeof key === "string" && key.startsWith("section:");
  if (!isCourse && !isSection) return true;
  const codes = String(row?.section ?? "").split(",").map((c) => c.trim()).filter(Boolean);
  if (isSection) {
    const target = key.slice("section:".length);
    return codes.some((c) => c === target);
  }
  const target = key.slice("course:".length);
  return codes.some((c) => (parseSectionCode(c).course ?? OTHER) === target);
}

export function labelForFilter(key, options) {
  const opt = (options || []).find((o) => o.key === key);
  return opt ? opt.label : ALL_OPTION.label;
}
