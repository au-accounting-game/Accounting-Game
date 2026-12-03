// Admin Theme: colors, fonts and the base stylesheet shared by the admin
// HTML panels (Students, Answer Sheet). Values come from the original
// Phaser AdminDash page.
//
// No DOM access at module top level (Vitest runs this file in node).

export const C_PAGE_BG = "#550000"; // page background rectangle
export const FONT_TITLE = '"Jersey 10", sans-serif';
export const FONT_TABLE = "Courier";
export const C_GOLD = "#dcc89f"; // title, button text, active tab, active header, empty text
export const C_HEADER = "#a89572"; // table header
export const C_WHITE = "#ffffff"; // table cells, inactive tabs, dialog body
export const C_BTN_BG = "#7f1a02"; // small button background
export const C_TAB_ACTIVE = "#333333"; // dropdown main button
export const C_TAB_INACTIVE = "#222222"; // dropdown options
export const C_ZEBRA = "rgba(255,255,255,0.06)";
export const C_DANGER = "#ff4444"; // Clear All Data link / error text
export const C_INPUT_BG = "#eadbb7"; // search box
export const C_INPUT_BORDER = `3px solid ${C_BTN_BG}`;
export const C_INPUT_TEXT = "#6b2a12";
export const C_BACKDROP = "rgba(0,0,0,0.7)"; // dialog overlay
export const C_DIALOG_BG = "#1a1a2e";
export const C_DIALOG_BORDER = `2px solid ${C_GOLD}`;
export const C_CANCEL_BG = "#333";
export const C_CONFIRM_BG = "#7b241c";
export const C_INFO_BG = "#1a5276"; // "Download Statistics First" button
export const C_TOAST = "#00ff00";
export const C_FOOTER_LINE = "rgba(220,200,159,0.4)"; // 0xdcc89f at 0.4
export const TOAST_MS = 2000;

// Shared base stylesheet (static text only, no data). Panels append their
// own rules after it.
export function buildBaseCss() {
  return `
.as-root { position: absolute; inset: 0; display: flex; flex-direction: column; padding: 12px 20px 44px;
  color: ${C_WHITE}; font-family: ${FONT_TITLE}; }
.as-root * { box-sizing: border-box; }
.as-btn { font-family: ${FONT_TITLE}; font-size: 18px; line-height: 1; color: ${C_GOLD};
  background: ${C_BTN_BG}; padding: 4px 8px; border: none; border-radius: 0; cursor: pointer; }
.as-btn:disabled { cursor: default; opacity: 0.6; }
.as-btn-delete { color: ${C_DANGER}; background: ${C_TAB_INACTIVE}; }
.as-btn-dialog { padding: 8px; }
.as-btn-cancel { background: ${C_CANCEL_BG}; }
.as-btn-confirm { background: ${C_CONFIRM_BG}; color: ${C_WHITE}; }
.as-input { font-family: ${FONT_TITLE}; font-size: 16px; color: ${C_INPUT_TEXT};
  background: ${C_INPUT_BG}; border: ${C_INPUT_BORDER}; border-radius: 8px; padding: 4px 8px; outline: none; }
.as-pagetabs { flex: none; display: flex; justify-content: center; gap: 6px; margin: 0 -20px 15px; }
.as-pagetab { font-family: ${FONT_TITLE}; font-size: 18px; line-height: 1; height: 32px; padding: 0 12px; border: none;
  border-radius: 0; cursor: pointer; background: ${C_TAB_INACTIVE}; color: ${C_WHITE}; white-space: nowrap; }
.as-pagetab.is-active { background: ${C_TAB_ACTIVE}; color: ${C_GOLD}; cursor: default; }
.as-pageline { position: absolute; left: 0; right: 0; top: 50px; height: 1px; background: ${C_GOLD}; opacity: 0.4; pointer-events: none; }
/* one toolbar row: dropdowns at the left, search + button at the right */
.as-toolbar { flex: none; display: flex; align-items: center; gap: 10px; height: 28px; margin-bottom: 7px; }
.as-toolbar-label { font-family: ${FONT_TITLE}; font-size: 18px; color: ${C_GOLD}; margin-right: -2px; }
.as-toolbar-label.is-second { margin-left: 8px; }
.as-spacer { flex: 1; }
.as-search { flex: none; width: 202px; height: 28px; padding: 2px 8px; }
/* themed dropdown (button + option list) */
.as-dd { position: relative; flex: none; }
.as-dd-btn { display: block; width: 100%; height: 28px; padding: 0 10px; border: none; border-radius: 0; cursor: pointer;
  font-family: ${FONT_TITLE}; font-size: 18px; line-height: 1; text-align: center; background: ${C_TAB_ACTIVE};
  color: ${C_GOLD}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-dd-btn:disabled { cursor: default; opacity: 0.6; }
.as-dd-list { position: absolute; left: 0; top: 30px; width: 100%; z-index: 5; display: flex; flex-direction: column;
  gap: 2px; max-height: 380px; overflow-y: auto; background: ${C_PAGE_BG}; scrollbar-color: ${C_BTN_BG} transparent; }
.as-dd-opt { flex: none; height: 30px; padding: 0 12px; border: none; border-radius: 0; cursor: pointer;
  font-family: ${FONT_TITLE}; font-size: 18px; line-height: 1; text-align: left; background: ${C_TAB_INACTIVE};
  color: ${C_WHITE}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.as-dd-opt.is-active { color: ${C_GOLD}; }
/* row count sits at the footer's left */
.as-count { position: absolute; left: 20px; bottom: 20px; transform: translateY(50%);
  font-family: ${FONT_TABLE}; font-size: 14px; color: ${C_GOLD}; }
.as-scroll { flex: 1; min-height: 0; overflow-y: auto; scrollbar-color: ${C_BTN_BG} transparent; }
.as-msg { font-family: ${FONT_TABLE}; font-size: 14px; color: ${C_GOLD}; text-align: center; padding: 7px 0; }
.as-msg.is-error { color: ${C_DANGER}; }
.as-table { width: 100%; border-collapse: collapse; font-family: ${FONT_TABLE}; font-size: 14px; color: ${C_WHITE}; }
.as-table th { font-weight: bold; color: ${C_HEADER}; text-align: left; height: 28px; padding: 0 8px;
  position: sticky; top: 0; z-index: 1; background: ${C_PAGE_BG}; cursor: pointer; white-space: nowrap;
  user-select: none; vertical-align: bottom; line-height: 28px; }
.as-table th.is-sorted { color: ${C_GOLD}; }
.as-table th.no-sort { cursor: default; }
.as-table td { height: 28px; padding: 3px 8px; vertical-align: middle; overflow-wrap: anywhere; line-height: 1.3; }
.as-footer-line { position: absolute; left: 0; right: 0; bottom: 40px; height: 1px; background: ${C_FOOTER_LINE}; }
.as-back { position: absolute; left: 50%; bottom: 20px; transform: translate(-50%, 50%); }
.as-backdrop { position: absolute; inset: 0; background: ${C_BACKDROP}; display: flex;
  align-items: center; justify-content: center; z-index: 10; }
.as-dialog { background: ${C_DIALOG_BG}; border: ${C_DIALOG_BORDER}; width: 500px; max-height: 500px;
  overflow-y: auto; padding: 18px 24px; display: flex; flex-direction: column; gap: 10px; text-align: center; }
.as-dialog-title { font-family: ${FONT_TITLE}; font-size: 28px; color: ${C_GOLD}; margin: 0; font-weight: normal; }
.as-dialog-title.is-danger { color: ${C_DANGER}; }
.as-dialog-body { font-family: ${FONT_TITLE}; font-size: 16px; color: ${C_WHITE}; white-space: pre-line; }
.as-dialog-error { font-family: ${FONT_TITLE}; font-size: 16px; color: ${C_DANGER}; min-height: 16px; }
.as-dialog-actions { display: flex; justify-content: center; gap: 40px; margin-top: 4px; }
.as-toast { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 20;
  font-family: ${FONT_TITLE}; font-size: 24px; color: ${C_TOAST}; background: ${C_DIALOG_BG};
  padding: 12px; pointer-events: none; white-space: nowrap; }
`;
}
