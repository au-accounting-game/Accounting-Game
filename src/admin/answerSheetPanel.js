// Admin Answer Sheet panel: Class/Bank dropdowns, searchable/sortable question table,
// Add/Edit form dialog and Delete confirm dialog. HTML over the Phaser
// canvas, styled with the shared Admin Theme (adminTheme.js).
//
// No DOM access at module top level (Vitest runs this file in node).
// Data is only ever written with textContent / .value, never innerHTML.

import { ADMIN_PAGES } from "./adminPages.js";
import {
  fetchBanks,
  fetchBankForAdmin,
  createQuestion,
  updateQuestion,
  deleteQuestion,
} from "../questions/api.js";
import {
  POINT_VALUES,
  EFFECT_FIELDS,
  EFFECT_VALUES,
  isEffectKind,
  formatAnswer,
  effectParts,
  answerSortValue,
  defaultAnswer,
  CLASS_FILTERS,
  banksForClass,
} from "./answerFormat.js";
import { buildBaseCss, FONT_TITLE, FONT_TABLE, C_WHITE, C_HEADER, C_ZEBRA, TOAST_MS } from "./adminTheme.js";
import { el, button, createDropdown } from "./adminDom.js";

const CLASS_STORAGE_KEY = "answer_sheet_class";

function loadClassChoice() {
  try {
    const v = localStorage.getItem(CLASS_STORAGE_KEY);
    return CLASS_FILTERS.some((c) => c.key === v) ? v : "all";
  } catch {
    return "all";
  }
}

function saveClassChoice(key) {
  try {
    localStorage.setItem(CLASS_STORAGE_KEY, key);
  } catch {
    /* storage unavailable: choice just isn't remembered */
  }
}

const DELETE_BODY = "Students will stop seeing this question right away.\nThis cannot be undone.";

// Pure: message shown inline when a create/update/delete fails.
export function describeSaveError(status, message, action = "save") {
  if (status === 401) return "Not authenticated – log in again";
  if (status === 403) return "Admin access required";
  if (status === 404) return message || "Question not found";
  if (status === 409) return message || "Question already exists in this bank";
  if (status === 422) return message || "Check the question and try again";
  return action === "delete" ? "Delete failed – try again" : "Save failed – try again";
}

// Built at mount time; static text only (no data). Shared base rules come
// first, then the Answer Sheet's own.
function buildCss() {
  return `${buildBaseCss()}
.as-table tbody tr:nth-child(odd) td { background: ${C_ZEBRA}; }
.as-col-num { width: 44px; }
.as-col-answer { width: 250px; }
/* long-text banks (sentence prompts): roomier rows, wider question column */
.as-table.is-long td { padding: 6px 8px; line-height: 1.35; }
.as-table.is-number .as-col-answer { width: 170px; }
.as-table.is-effect .as-col-answer { width: 248px; }
.as-table.is-effect th { padding-bottom: 2px; }
/* effects answer: one fixed slot per element so values line up down the page */
.as-fx { display: grid; grid-template-columns: repeat(4, 52px); column-gap: 8px; align-items: center;
  text-align: center; line-height: 1.2; overflow-wrap: normal; }
.as-fx-head { line-height: 18px; white-space: nowrap; }
.as-fx-val.is-neutral { color: ${C_HEADER}; }
.as-col-points { width: 70px; }
.as-col-btn { width: 1%; white-space: nowrap; }
.as-dialog-quote { font-family: ${FONT_TABLE}; font-size: 14px; color: ${C_WHITE}; overflow-wrap: anywhere;
  line-height: 1.4; text-align: left; background: ${C_ZEBRA}; padding: 8px 12px; }
.as-field { display: flex; flex-direction: column; gap: 4px; text-align: left;
  font-family: ${FONT_TITLE}; font-size: 16px; color: ${C_WHITE}; }
.as-field-row { display: flex; gap: 12px; }
.as-field-row > .as-field { flex: 1; }
.as-field textarea { resize: vertical; min-height: 84px; line-height: 1.3; padding: 6px 10px; }
`;
}

function select(values, current) {
  const s = el("select", "as-input");
  // keep an existing (unexpected) stored value visible rather than silently
  // replacing it with the first option when editing
  const opts = current !== undefined && current !== "" && !values.map(String).includes(String(current))
    ? [current, ...values]
    : values;
  opts.forEach((v) => {
    const o = el("option", "", String(v));
    o.value = String(v);
    s.appendChild(o);
  });
  if (current !== undefined && opts.map(String).includes(String(current))) s.value = String(current);
  return s;
}

function field(label, control) {
  const wrap = el("label", "as-field");
  wrap.appendChild(el("span", "", label));
  wrap.appendChild(control);
  return wrap;
}

export function mountAnswerSheet(parent, { onBack, onNavigate } = {}) {
  const state = {
    banks: [], // [{bank, label, kind, categories, count}]
    current: null, // bank meta
    rows: [], // Question[]
    loadingRows: false,
    classKey: loadClassChoice(),
    query: "",
    sortKey: "num",
    sortDir: 1,
    loadToken: 0,
    unmounted: false,
  };
  const timers = new Set();

  const root = el("div", "as-root");
  const style = el("style");
  style.textContent = buildCss();
  root.appendChild(style);

  // Keep typing (and Escape etc.) from reaching Phaser's window key listeners.
  const stopKeys = (e) => {
    if (e.type === "keydown" && e.key === "Escape") {
      closeDropdowns();
      closeDialog();
    }
    e.stopPropagation();
  };
  ["keydown", "keyup", "keypress"].forEach((evt) => root.addEventListener(evt, stopKeys));

  // --- one toolbar row (where AdminDash has its own): Class + Bank dropdowns
  // at the left, search box + Add button at the right ---
  const search = el("input", "as-input as-search");
  search.type = "text";
  search.placeholder = "Search question text...";
  search.addEventListener("input", () => {
    state.query = search.value || "";
    renderTable();
  });

  const addBtn = button("Add Question", "", () => openForm(null));
  addBtn.disabled = true;

  // page tabs (Students / Top Scores / Answer Sheet), same spot as AdminDash's
  const pageTabs = el("div", "as-pagetabs");
  ADMIN_PAGES.forEach((page) => {
    const t = el("button", "as-pagetab", page.label);
    t.type = "button";
    const active = page.key === "answers";
    if (active) t.classList.add("is-active");
    t.addEventListener("click", () => {
      if (active) return;
      if (onNavigate) onNavigate(page);
    });
    pageTabs.appendChild(t);
  });
  const pageLine = el("div", "as-pageline");

  // Themed dropdowns (shared factory); opening one closes the others.
  const dropdowns = [];
  function dropdown(width, onSelect) {
    const dd = createDropdown(width, onSelect, { beforeOpen: closeDropdowns });
    dropdowns.push(dd);
    return dd;
  }
  function closeDropdowns() {
    dropdowns.forEach((d) => d.close());
  }
  // clicking anywhere outside an open dropdown closes it
  root.addEventListener("pointerdown", (e) => {
    dropdowns.forEach((d) => {
      if (!d.node.contains(e.target)) d.close();
    });
  });

  const classLabelFor = (key) => (CLASS_FILTERS.find((c) => c.key === key) || CLASS_FILTERS[0]).label;
  const classDd = dropdown(140, (key) => {
    if (state.classKey === key) return;
    state.classKey = key;
    saveClassChoice(key);
    applyClassFilter();
  });
  classDd.set([], null, classLabelFor(state.classKey)); // enabled once the banks have loaded
  const bankDd = dropdown(310, (key) => {
    const b = state.banks.find((x) => x.bank === key);
    if (b && (!state.current || state.current.bank !== b.bank)) selectBank(b);
  });
  bankDd.set([], null, "–");
  const countText = el("div", "as-count");
  const scroll = el("div", "as-scroll");

  // --- footer: same line + centered button as AdminDash ---
  const footerLine = el("div", "as-footer-line");
  const backBtn = button("Return to Student View", "as-back", () => onBack && onBack());

  const toolbar = el("div", "as-toolbar");
  toolbar.append(
    el("span", "as-toolbar-label", "Class:"),
    classDd.node,
    el("span", "as-toolbar-label is-second", "Bank:"),
    bankDd.node,
    el("div", "as-spacer"),
    search,
    addBtn
  );
  root.append(pageLine, pageTabs, toolbar, scroll, footerLine, countText, backBtn);
  parent.appendChild(root);

  let dialog = null;

  // ---------------------------------------------------------------- data
  async function loadBanks() {
    bankDd.set([], null, "–");
    countText.textContent = "";
    showMessage("Loading question banks...");
    let banks;
    try {
      banks = await fetchBanks();
    } catch (err) {
      if (state.unmounted) return;
      console.error("Answer Sheet: could not load banks", err);
      showLoadError();
      return;
    }
    if (state.unmounted) return;
    state.banks = Array.isArray(banks) ? banks : [];
    if (state.banks.length === 0) {
      showMessage("No question banks found.");
      return;
    }
    // fresh banks: reload rows for the kept bank (as before), via the filter
    const prev = state.current && state.banks.find((b) => b.bank === state.current.bank);
    state.current = null;
    if (prev && banksForClass(state.classKey, state.banks).includes(prev)) {
      renderClassRow();
      selectBank(prev);
    } else applyClassFilter();
  }

  // Select the current bank if the filter still shows it, else the first visible one.
  function applyClassFilter() {
    renderClassRow();
    const visible = banksForClass(state.classKey, state.banks);
    if (visible.length === 0) {
      state.current = null;
      state.rows = [];
      state.loadToken++;
      state.loadingRows = false;
      addBtn.disabled = true;
      countText.textContent = "";
      renderTabs();
      showMessage("No question banks for this class.");
      return;
    }
    const keep = state.current && visible.find((b) => b.bank === state.current.bank);
    if (keep) {
      state.current = keep;
      renderTabs();
      renderTable();
    } else selectBank(visible[0]);
  }

  function renderClassRow() {
    classDd.set(
      CLASS_FILTERS.map((c) => ({ key: c.key, label: c.label })),
      state.classKey,
      classLabelFor(state.classKey)
    );
  }

  async function loadRows() {
    const token = ++state.loadToken;
    const meta = state.current;
    state.loadingRows = true;
    renderTable();
    let rows;
    try {
      rows = await fetchBankForAdmin(meta.bank);
    } catch (err) {
      if (state.unmounted || token !== state.loadToken) return;
      console.error("Answer Sheet: could not load questions", err);
      state.loadingRows = false;
      state.rows = [];
      showRowsError();
      return;
    }
    if (state.unmounted || token !== state.loadToken) return;
    state.loadingRows = false;
    state.rows = Array.isArray(rows) ? rows.slice().sort((a, b) => a.sort_order - b.sort_order || a.id - b.id) : [];
    meta.count = state.rows.length;
    renderTabs();
    renderTable();
  }

  function selectBank(meta) {
    state.current = meta;
    state.rows = [];
    state.sortKey = "num";
    state.sortDir = 1;
    addBtn.disabled = false;
    renderTabs();
    loadRows();
  }

  // ---------------------------------------------------------------- render
  function showMessage(text, isError = false) {
    const msg = el("div", isError ? "as-msg is-error" : "as-msg", text);
    scroll.replaceChildren(msg);
    return msg;
  }

  function showRowsError() {
    const msg = showMessage("Couldn't load questions – check the server and try again.", true);
    const retry = button("Retry", "", () => loadRows());
    const wrap = el("div", "as-msg");
    wrap.appendChild(retry);
    msg.after(wrap);
  }

  function showLoadError() {
    addBtn.disabled = true;
    const msg = showMessage("Couldn't load question banks – check the server and try again.", true);
    const retry = button("Retry", "", () => loadBanks());
    const wrap = el("div", "as-msg");
    wrap.appendChild(retry);
    msg.after(wrap);
  }

  // the Bank dropdown (one option per bank the Class filter shows)
  function renderTabs() {
    bankDd.set(
      banksForClass(state.classKey, state.banks).map((b) => ({ key: b.bank, label: `${b.label} (${b.count})` })),
      state.current ? state.current.bank : null,
      "–"
    );
  }

  function columnsFor(kind) {
    const cols = [
      { key: "num", label: "#", cls: "as-col-num", get: (r) => String(r.num), sort: (r) => r.num },
      { key: "prompt", label: "Question", cls: "as-col-prompt", get: (r) => r.q.prompt, sort: (r) => String(r.q.prompt).toLowerCase() },
      {
        key: "answer",
        label: "Correct answer",
        cls: "as-col-answer",
        // keep each "A: No Effect" pair together; wrap only between pairs
        get: (r) => formatAnswer(kind, r.q.answer).split(" · ").map((p) => p.replace(/ /g, "\u00a0")).join(" · "),
        sort: (r) => answerSortValue(kind, r.q.answer),
        // effect banks: A / L / SE / NI sub-labels under the header, and one
        // aligned slot per element in each row instead of a run-on string
        head: isEffectKind(kind)
          ? () => {
              const grid = el("div", "as-fx as-fx-head");
              effectParts(kind, null).forEach((p) => grid.appendChild(el("span", "", p.short)));
              return grid;
            }
          : null,
        cell: isEffectKind(kind)
          ? (r) => {
              const grid = el("div", "as-fx");
              effectParts(kind, r.q.answer).forEach((p) => {
                const v = el("span", p.neutral ? "as-fx-val is-neutral" : "as-fx-val", p.value);
                v.title = `${p.key}: ${p.value}`;
                grid.appendChild(v);
              });
              return grid;
            }
          : null,
      },
    ];
    if (kind === "term") {
      cols.push({
        key: "points",
        label: "Points",
        cls: "as-col-points",
        get: (r) => String(r.q.answer?.points ?? ""),
        sort: (r) => Number(r.q.answer?.points) || 0,
      });
    }
    return cols;
  }

  function renderTable() {
    const meta = state.current;
    if (!meta) return;
    if (state.loadingRows) {
      countText.textContent = "";
      showMessage("Loading questions...");
      return;
    }

    const kind = meta.kind;
    const cols = columnsFor(kind);
    const q = state.query.trim().toLowerCase();
    const numbered = state.rows.map((question, i) => ({ q: question, num: i + 1 }));
    const filtered = q ? numbered.filter((r) => String(r.q.prompt).toLowerCase().includes(q)) : numbered;
    const sortCol = cols.find((c) => c.key === state.sortKey) || cols[0];
    filtered.sort((a, b) => {
      const va = sortCol.sort(a);
      const vb = sortCol.sort(b);
      if (va < vb) return -state.sortDir;
      if (va > vb) return state.sortDir;
      return 0;
    });

    countText.textContent = q
      ? `${filtered.length} of ${state.rows.length} questions`
      : `${state.rows.length} question${state.rows.length === 1 ? "" : "s"}`;

    const kindCls = kind === "term" ? "" : ` is-long ${isEffectKind(kind) ? "is-effect" : kind === "number" ? "is-number" : ""}`;
    const table = el("table", `as-table${kindCls}`.trim());
    const headRow = el("tr");
    cols.forEach((c) => {
      const isActive = c.key === sortCol.key;
      const arrow = isActive ? (state.sortDir === 1 ? " ▲" : " ▼") : "";
      const th = el("th", [c.cls, isActive ? "is-sorted" : ""].filter(Boolean).join(" "), c.label + arrow);
      if (c.head) th.appendChild(c.head());
      th.addEventListener("click", () => {
        if (state.sortKey === c.key) state.sortDir *= -1;
        else {
          state.sortKey = c.key;
          state.sortDir = 1;
        }
        renderTable();
      });
      headRow.appendChild(th);
    });
    headRow.append(el("th", "as-col-btn no-sort", "Edit"), el("th", "as-col-btn no-sort", "Delete"));
    const thead = el("thead");
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el("tbody");
    filtered.forEach((r) => {
      const tr = el("tr");
      cols.forEach((c) => {
        if (c.cell) {
          const td = el("td", c.cls);
          td.appendChild(c.cell(r));
          tr.appendChild(td);
        } else tr.appendChild(el("td", c.cls, c.get(r)));
      });
      const editTd = el("td", "as-col-btn");
      editTd.appendChild(button("Edit", "", () => openForm(r.q)));
      const delTd = el("td", "as-col-btn");
      delTd.appendChild(button("Delete", "as-btn-delete", () => openDelete(r.q)));
      tr.append(editTd, delTd);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroll.replaceChildren(table);

    if (filtered.length === 0) {
      const empty = q
        ? "No questions match your search."
        : "No questions found – the bank is empty or couldn't be loaded.";
      scroll.appendChild(el("div", "as-msg", empty));
    }
  }

  // ---------------------------------------------------------------- dialogs
  function openDialog(titleText, { danger = false } = {}) {
    closeDialog();
    closeDropdowns();
    const backdrop = el("div", "as-backdrop");
    const box = el("div", "as-dialog");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const title = el("h2", danger ? "as-dialog-title is-danger" : "as-dialog-title", titleText);
    box.appendChild(title);
    backdrop.appendChild(box);
    root.appendChild(backdrop);
    dialog = backdrop;
    return box;
  }

  function closeDialog() {
    if (dialog) {
      dialog.remove();
      dialog = null;
    }
  }

  function openForm(question) {
    const meta = state.current;
    if (!meta) return;
    const kind = meta.kind;
    const isEdit = !!question;
    const answer = { ...defaultAnswer(kind, meta.categories), ...(question?.answer || {}) };
    const box = openDialog(isEdit ? "Edit Question" : "Add Question");
    const mine = dialog; // the dialog this form's requests belong to
    box.appendChild(el("div", "as-dialog-body", meta.label));

    const promptInput = kind === "term" ? el("input", "as-input") : el("textarea", "as-input");
    if (kind === "term") promptInput.type = "text";
    promptInput.value = question ? question.prompt : "";
    box.appendChild(field(kind === "term" ? "Term" : "Question", promptInput));

    // answer controls by kind; readAnswer() collects their current values
    let readAnswer;
    const row = el("div", "as-field-row");
    if (kind === "term") {
      const cats = Array.isArray(meta.categories) ? meta.categories : [];
      const catSel = select(cats, answer.category);
      const ptsSel = select(POINT_VALUES, answer.points);
      row.append(field("Category", catSel), field("Points", ptsSel));
      readAnswer = () => ({ category: catSel.value, points: Number(ptsSel.value) });
    } else if (kind === "number") {
      const num = el("input", "as-input");
      num.type = "text";
      num.inputMode = "numeric";
      num.value = String(answer.value ?? "");
      row.appendChild(field("Correct answer", num));
      readAnswer = () => ({ value: num.value.trim() });
    } else if (isEffectKind(kind)) {
      const sels = EFFECT_FIELDS.map((f) => {
        const s = select(EFFECT_VALUES[kind], answer[f.key]);
        row.appendChild(field(f.key, s));
        return [f.key, s];
      });
      readAnswer = () => Object.fromEntries(sels.map(([k, s]) => [k, s.value]));
    } else {
      readAnswer = () => answer;
    }
    box.appendChild(row);

    const error = el("div", "as-dialog-error");
    box.appendChild(error);

    const actions = el("div", "as-dialog-actions");
    const cancel = button("Cancel", "as-btn-dialog as-btn-cancel", closeDialog);
    const save = button("Save", "", async () => {
      error.textContent = "";
      save.disabled = true;
      const payload = { prompt: promptInput.value, answer: readAnswer() };
      try {
        if (isEdit) await updateQuestion(question.id, payload);
        else await createQuestion(meta.bank, payload);
      } catch (err) {
        if (state.unmounted) return;
        if (err?.status === 404) loadRows(); // stale row: refresh the table
        if (dialog !== mine) return;
        save.disabled = false;
        error.textContent = describeSaveError(err?.status, err?.message);
        return; // keep the form filled
      }
      if (state.unmounted) return;
      if (dialog === mine) {
        closeDialog();
        showToast("✓ Question saved");
      }
      loadRows();
    });
    actions.append(cancel, save);
    box.appendChild(actions);
    promptInput.focus();
  }

  function openDelete(question) {
    const box = openDialog("⚠ Delete Question?", { danger: true });
    const mine = dialog; // the dialog this request belongs to
    box.appendChild(el("div", "as-dialog-body", DELETE_BODY));
    box.appendChild(el("div", "as-dialog-quote", question.prompt));
    const error = el("div", "as-dialog-error");
    box.appendChild(error);

    const actions = el("div", "as-dialog-actions");
    const cancel = button("Cancel", "as-btn-dialog as-btn-cancel", closeDialog);
    const confirm = button("Confirm Delete", "as-btn-dialog as-btn-confirm", async () => {
      error.textContent = "";
      confirm.disabled = true;
      try {
        await deleteQuestion(question.id);
      } catch (err) {
        if (state.unmounted) return;
        if (err?.status === 404) loadRows(); // stale row: refresh the table
        if (dialog !== mine) return;
        confirm.disabled = false;
        error.textContent = describeSaveError(err?.status, err?.message, "delete");
        return;
      }
      if (state.unmounted) return;
      if (dialog === mine) {
        closeDialog();
        showToast("✓ Question deleted");
      }
      loadRows();
    });
    actions.append(cancel, confirm);
    box.appendChild(actions);
  }

  function showToast(text) {
    const toast = el("div", "as-toast", text);
    root.appendChild(toast);
    const t = setTimeout(() => {
      timers.delete(t);
      toast.remove();
    }, TOAST_MS);
    timers.add(t);
  }

  loadBanks();

  return function unmount() {
    state.unmounted = true;
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    root.remove();
  };
}
