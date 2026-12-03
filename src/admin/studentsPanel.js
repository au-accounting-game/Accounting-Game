// Admin Students panel: page tabs, Restore Data / Clear All Data links,
// Showing filter, searchable/sortable roster table, CSV export, and the
// Clear All Data and Restore Data dialogs. HTML over the Phaser canvas,
// styled with the shared Admin Theme so it matches the Answer Sheet.
//
// No DOM access at module top level (Vitest runs files importing this in node).
// Data is only ever written with textContent, never innerHTML.

import { ADMIN_PAGES } from "./adminPages.js";
import { buildShowingOptions, labelForFilter } from "./rosterFilters.js";
import {
  STUDENT_COLUMNS,
  filterSortRows,
  groupRows,
  cellText,
  formatCount,
  emptyMessage,
  buildCsv,
  csvFileName,
  DEFAULT_SORT_KEY,
} from "./rosterTable.js";
import { formatBackupDate, formatBackupLine, formatRestoredLine, describeBackupError } from "./backupFormat.js";
import { clearAllData, fetchBackup, restoreBackup } from "./adminApi.js";
import { buildBaseCss, C_GOLD, C_DANGER, C_ZEBRA, C_INFO_BG, TOAST_MS } from "./adminTheme.js";
import { el, button, createDropdown } from "./adminDom.js";

const SHOWING_STORAGE_KEY = "admin_showing";

const CLEAR_BODY = "This will permanently delete all\nstudent profiles and game analytics.";
const CLEAR_BACKUP_NOTE = "A backup is saved first; you can restore it from Restore Data.";
const NO_BACKUP = "No backup yet — one is saved each time you clear data.";
const RESTORE_CONFIRM = "This adds the backed-up students and games back. Anything played since stays.";

function readShowing() {
  try {
    return localStorage.getItem(SHOWING_STORAGE_KEY) || "all";
  } catch {
    return "all";
  }
}

function writeShowing(key) {
  try {
    localStorage.setItem(SHOWING_STORAGE_KEY, key);
  } catch {
    // storage unavailable (private mode etc.) - the filter just won't persist
  }
}

// Students-only rules, appended after the shared base stylesheet.
function buildCss() {
  return `${buildBaseCss()}
.as-dd-opt.is-indent { padding-left: 28px; }
.as-dd-opt.is-error { color: ${C_DANGER}; cursor: default; }
/* Restore Data + Clear All Data, right end of the tab row */
.ss-links { position: absolute; right: 20px; top: 12px; height: 32px; display: flex; align-items: center; gap: 16px; }
.ss-link { font-family: inherit; font-size: 16px; line-height: 1; background: none; border: none; padding: 0;
  cursor: pointer; white-space: nowrap; }
.ss-link-restore { color: ${C_GOLD}; }
.ss-link-clear { color: ${C_DANGER}; }
.ss-table td { white-space: nowrap; overflow-wrap: normal; }
.ss-table tr.is-zebra td { background: ${C_ZEBRA}; }
.ss-table tr.ss-gap td { height: 6px; padding: 0; }
.ss-col-section { width: 200px; }
.ss-col-name { width: 180px; }
.ss-col-game { width: 140px; }
.ss-col-rounds { width: 90px; }
.ss-col-avg, .ss-col-top { width: 80px; }
.ss-col-bottom { width: 90px; }
.as-btn-info { background: ${C_INFO_BG}; }
.ss-dialog-clear { min-height: 300px; justify-content: center; gap: 20px; }
.as-toast.is-error { color: ${C_DANGER}; }
`;
}

export function mountStudentsPanel(parent, { apiBase = "", onNavigate, onExit } = {}) {
  const state = {
    rosterData: null,
    rosterLoading: false,
    sectionCodes: null,
    sectionsError: false,
    showingOptions: buildShowingOptions([]),
    showing: readShowing(),
    query: "",
    sortKey: DEFAULT_SORT_KEY,
    sortDir: 1,
    loadToken: 0, // bumped by reloads so late results from an older load are ignored
    unmounted: false,
  };
  const timers = new Set();
  let dialog = null; // { node, busy }

  const root = el("div", "as-root");
  const style = el("style");
  style.textContent = buildCss();
  root.appendChild(style);

  // Keep typing (and Escape etc.) from reaching Phaser's window key listeners.
  // Escape closes an open dropdown and the dialog, unless a request is in flight.
  const stopKeys = (e) => {
    if (e.type === "keydown" && e.key === "Escape") {
      closeDropdowns();
      if (dialog && !dialog.busy) closeDialog();
    }
    e.stopPropagation();
  };
  ["keydown", "keyup", "keypress"].forEach((evt) => root.addEventListener(evt, stopKeys));

  // --- top row: page tabs, then Restore Data / Clear All Data at the right ---
  const pageTabs = el("div", "as-pagetabs");
  ADMIN_PAGES.forEach((page) => {
    const t = el("button", "as-pagetab", page.label);
    t.type = "button";
    const active = page.key === "students";
    if (active) t.classList.add("is-active");
    t.addEventListener("click", () => {
      if (active) return;
      if (onNavigate) onNavigate(page);
    });
    pageTabs.appendChild(t);
  });
  const pageLine = el("div", "as-pageline");

  const links = el("div", "ss-links");
  const restoreLink = el("button", "ss-link ss-link-restore", "Restore Data");
  restoreLink.type = "button";
  restoreLink.addEventListener("click", () => openRestore());
  const clearLink = el("button", "ss-link ss-link-clear", "Clear All Data ⚠");
  clearLink.type = "button";
  clearLink.addEventListener("click", () => openClearConfirm());
  links.append(restoreLink, clearLink);

  // --- toolbar: Showing dropdown at the left, search + CSV at the right ---
  const showingDd = createDropdown(260, (key) => selectShowing(key));
  function closeDropdowns() {
    showingDd.close();
  }
  // clicking anywhere outside the open dropdown closes it
  root.addEventListener("pointerdown", (e) => {
    if (!showingDd.node.contains(e.target)) showingDd.close();
  });

  const search = el("input", "as-input as-search");
  search.type = "text";
  search.placeholder = "Search name or section...";
  search.addEventListener("input", () => {
    state.query = search.value || "";
    renderTable();
  });

  const csvBtn = button("CSV", "", () => exportCsv());

  const toolbar = el("div", "as-toolbar");
  toolbar.append(el("span", "as-toolbar-label", "Showing:"), showingDd.node, el("div", "as-spacer"), search, csvBtn);

  const scroll = el("div", "as-scroll");

  // --- footer: student count at the left, centered Return button ---
  const footerLine = el("div", "as-footer-line");
  const countText = el("div", "as-count");
  const backBtn = button("Return to Student View", "as-back", () => onExit && onExit());

  root.append(pageLine, pageTabs, links, toolbar, scroll, footerLine, countText, backBtn);
  parent.appendChild(root);

  // ---------------------------------------------------------------- Showing filter
  // the stored filter only applies if it's one of the current options
  // (e.g. a section that no longer exists, or the sections list failed);
  // the stored value itself is left alone
  function effectiveShowing() {
    return state.showingOptions.some((o) => o.key === state.showing) ? state.showing : "all";
  }

  function updateDropdown() {
    const key = effectiveShowing();
    const opts = state.sectionsError
      ? [...state.showingOptions, { key: "__sections_error", label: "Couldn't load sections", error: true }]
      : state.showingOptions;
    showingDd.set(opts, key, labelForFilter(key, state.showingOptions));
  }

  function selectShowing(key) {
    state.showing = key;
    writeShowing(key);
    updateDropdown();
    if (state.rosterData) renderTable();
  }

  // ---------------------------------------------------------------- data
  async function fetchJson(endpoint) {
    const response = await fetch(`${apiBase}${endpoint}`);
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${endpoint}`);
    return response.json();
  }

  // roster + sections, fetched in parallel
  async function loadStudents() {
    showMessage("Loading students...");
    if (state.rosterLoading) return; // already in flight - it renders when it lands
    state.rosterLoading = true;
    const token = state.loadToken;

    const [rosterRes, sectionsRes] = await Promise.allSettled([
      fetchJson("/stats/admin/all-students"),
      state.sectionCodes ? Promise.resolve(state.sectionCodes) : fetchJson("/stats/sections/list"),
    ]);
    if (state.unmounted || token !== state.loadToken) return;
    state.rosterLoading = false;

    if (sectionsRes.status === "fulfilled" && Array.isArray(sectionsRes.value)) {
      state.sectionCodes = sectionsRes.value;
      state.sectionsError = false;
    } else {
      console.error("Failed to fetch sections", sectionsRes.reason);
      state.sectionsError = true;
    }
    state.showingOptions = buildShowingOptions(state.sectionCodes || []);
    updateDropdown();

    if (rosterRes.status === "fulfilled" && Array.isArray(rosterRes.value)) {
      state.rosterData = rosterRes.value;
    } else {
      console.error("Failed to fetch students", rosterRes.reason);
    }

    if (state.rosterData) renderTable();
    else showLoadError();
  }

  // fresh search + default sort, then the roster (fetched when not loaded)
  function showView() {
    closeDropdowns();
    state.query = "";
    search.value = "";
    state.sortKey = DEFAULT_SORT_KEY;
    state.sortDir = 1;
    if (state.rosterData) renderTable();
    else loadStudents();
  }

  // after a clear/restore: drop cached data and refetch roster + sections
  function reloadAll() {
    // invalidate any in-flight earlier fetch so it can't repaint old data
    state.loadToken++;
    state.rosterLoading = false;
    state.sectionCodes = null;
    state.rosterData = null;
    showView();
  }

  // ---------------------------------------------------------------- render
  function showMessage(text, isError = false) {
    countText.textContent = "";
    const msg = el("div", isError ? "as-msg is-error" : "as-msg", text);
    scroll.replaceChildren(msg);
    return msg;
  }

  function showLoadError() {
    const msg = showMessage("Couldn't load students", true);
    const wrap = el("div", "as-msg");
    wrap.appendChild(button("Retry", "", () => loadStudents()));
    msg.after(wrap);
  }

  function currentRows() {
    const result = filterSortRows(state.rosterData, {
      filterKey: effectiveShowing(),
      query: state.query,
      sortKey: state.sortKey,
      sortDir: state.sortDir,
    });
    state.sortKey = result.sortKey;
    state.sortDir = result.sortDir;
    return result;
  }

  function renderTable() {
    if (!state.rosterData) return;
    const { base, rows } = currentRows();

    const table = el("table", "as-table ss-table");
    const headRow = el("tr");
    STUDENT_COLUMNS.forEach((c) => {
      const isActive = c.key === state.sortKey;
      const arrow = isActive ? (state.sortDir === 1 ? " ▲" : " ▼") : "";
      const th = el("th", `ss-col-${c.key}${isActive ? " is-sorted" : ""}`, c.label + arrow);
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
    const thead = el("thead");
    thead.appendChild(headRow);
    table.appendChild(thead);

    // one block of rows per student: Section/Name on the first row only,
    // a small gap between students and zebra shading on every other student
    const tbody = el("tbody");
    groupRows(rows).forEach((entry) => {
      if (entry.isFirstInGroup && entry.groupIndex > 0) {
        const gap = el("tr", "ss-gap");
        const td = el("td");
        td.colSpan = STUDENT_COLUMNS.length;
        gap.appendChild(td);
        tbody.appendChild(gap);
      }
      const tr = el("tr", entry.groupIndex % 2 === 0 ? "is-zebra" : "");
      STUDENT_COLUMNS.forEach((c) => {
        const td = el("td", `ss-col-${c.key}`, cellText(c, entry));
        if (c.isGroupLabel && entry.isFirstInGroup) {
          const full = c.key === "name" ? entry.item.name : entry.item.section;
          if (String(full ?? "") !== td.textContent) td.title = String(full ?? "");
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    scroll.replaceChildren(table);
    if (rows.length === 0) scroll.appendChild(el("div", "as-msg", emptyMessage(base, state.query)));
    scroll.scrollTop = 0; // back to the top on every filter/sort change

    countText.textContent = formatCount(base, rows, state.query);
  }

  // same rows, order and columns as the table
  function exportCsv() {
    if (!state.rosterData) return;
    const { rows } = currentRows();
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = csvFileName(effectiveShowing(), state.showingOptions);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---------------------------------------------------------------- dialogs
  function openDialog(titleText, { danger = false, className = "" } = {}) {
    closeDialog();
    closeDropdowns();
    // keep typing from reaching the search box behind the dialog
    if (root.contains(document.activeElement)) document.activeElement.blur();
    const backdrop = el("div", "as-backdrop");
    const box = el("div", `as-dialog ${className}`.trim());
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    // focusable so keys (Escape) land inside the panel, not on document.body
    box.tabIndex = -1;
    box.style.outline = "none";
    box.appendChild(el("h2", danger ? "as-dialog-title is-danger" : "as-dialog-title", titleText));
    backdrop.appendChild(box);
    root.appendChild(backdrop);
    dialog = { node: backdrop, busy: false };
    box.focus({ preventScroll: true });
    return box;
  }

  function closeDialog() {
    if (dialog) {
      dialog.node.remove();
      dialog = null;
    }
  }

  function openClearConfirm() {
    const box = openDialog("⚠ Clear All Data?", { danger: true, className: "ss-dialog-clear" });
    const mine = dialog; // the dialog this request belongs to
    const body = el("div", "as-dialog-body", `${CLEAR_BODY}\n${CLEAR_BACKUP_NOTE}`);
    box.appendChild(body);

    // name the backup this clear will replace, when there is one
    fetchBackup(apiBase)
      .then((backup) => {
        if (state.unmounted || dialog !== mine || !backup) return;
        body.textContent = `${CLEAR_BODY}\n${CLEAR_BACKUP_NOTE}\nThis replaces the backup from ${formatBackupDate(backup.cleared_at)}.`;
      })
      .catch(() => {
        // no backup info: keep just the backup sentence
      });

    const downloadRow = el("div");
    downloadRow.appendChild(
      button("Download Statistics First", "as-btn-dialog as-btn-info", () => {
        window.open(`${apiBase}/stats/admin/all-students/csv`, "_blank");
      })
    );
    box.appendChild(downloadRow);

    const actions = el("div", "as-dialog-actions");
    const cancel = button("Cancel", "as-btn-dialog as-btn-cancel", closeDialog);
    const confirm = button("Confirm Delete", "as-btn-dialog as-btn-confirm", async () => {
      mine.busy = true;
      box.focus({ preventScroll: true }); // disabling the focused button would drop focus to document.body
      cancel.disabled = true;
      confirm.disabled = true;
      let ok = true;
      try {
        await clearAllData(apiBase);
      } catch (e) {
        console.error("Clear data failed", e);
        ok = false;
      }
      if (state.unmounted) return;
      if (dialog === mine) {
        closeDialog();
        showToast(ok ? "✓ Data cleared successfully" : "✗ Failed to clear data", !ok);
      }
      // refetch roster + sections so the page shows what the server now has
      reloadAll();
    });
    actions.append(cancel, confirm);
    box.appendChild(actions);
  }

  function openRestore() {
    const box = openDialog("Restore Data");
    const mine = dialog; // the dialog this request belongs to
    const body = el("div", "as-dialog-body", "Loading backup...");
    const error = el("div", "as-dialog-error");
    const actions = el("div", "as-dialog-actions");
    const close = button("Close", "as-btn-dialog as-btn-cancel", closeDialog);
    actions.appendChild(close);
    box.append(body, error, actions);

    fetchBackup(apiBase)
      .then((backup) => {
        if (state.unmounted || dialog !== mine) return;
        if (!backup) {
          body.textContent = NO_BACKUP;
        } else if (backup.restored_at) {
          body.textContent = formatRestoredLine(backup);
        } else {
          body.textContent = formatBackupLine(backup);
          actions.appendChild(button("Restore", "as-btn-dialog", () => showRestoreConfirm(box, mine)));
        }
      })
      .catch((err) => {
        if (state.unmounted || dialog !== mine) return;
        body.textContent = "";
        // only 401/403 get a specific message; anything else (0 = network/CORS, 500, ...) is a failed lookup
        error.textContent = (err?.status === 401 || err?.status === 403)
          ? describeBackupError(err.status, err.detail)
          : "Couldn't load backup – try again";
      });
  }

  // second step of the Restore dialog
  function showRestoreConfirm(box, mine) {
    if (dialog !== mine) return;
    const title = box.firstChild;
    const body = el("div", "as-dialog-body", RESTORE_CONFIRM);
    const error = el("div", "as-dialog-error");
    const actions = el("div", "as-dialog-actions");
    const cancel = button("Cancel", "as-btn-dialog as-btn-cancel", closeDialog);
    const confirm = button("Confirm Restore", "as-btn-dialog", async () => {
      error.textContent = "";
      mine.busy = true;
      box.focus({ preventScroll: true }); // disabling the focused button would drop focus to document.body
      cancel.disabled = true;
      confirm.disabled = true;
      try {
        await restoreBackup(apiBase);
      } catch (err) {
        if (state.unmounted || dialog !== mine) return;
        mine.busy = false;
        cancel.disabled = false;
        confirm.disabled = false;
        error.textContent = describeBackupError(err?.status, err?.detail);
        return; // the dialog stays open
      }
      if (state.unmounted) return;
      if (dialog === mine) {
        closeDialog();
        showToast("✓ Data restored");
      }
      reloadAll();
    });
    actions.append(cancel, confirm);
    box.replaceChildren(title, body, error, actions);
    box.focus({ preventScroll: true }); // the clicked Restore button is gone; keep focus inside the panel
  }

  function showToast(text, isError = false) {
    const toast = el("div", isError ? "as-toast is-error" : "as-toast", text);
    root.appendChild(toast);
    const t = setTimeout(() => {
      timers.delete(t);
      toast.remove();
    }, TOAST_MS);
    timers.add(t);
  }

  updateDropdown();
  showView();

  return function unmount() {
    state.unmounted = true;
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    root.remove();
  };
}
