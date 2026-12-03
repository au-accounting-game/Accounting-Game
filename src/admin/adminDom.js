// DOM helpers shared by the admin HTML panels. Text is only ever written
// with textContent, never innerHTML.
//
// No DOM access at module top level (Vitest runs files importing this in node).

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(label, className, onClick) {
  const b = el("button", `as-btn ${className || ""}`.trim(), label);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

// Themed dropdown (button + option list). set() replaces its options.
// Options: { key, label, indent?, error? }. An `error` option is shown in
// red and can't be picked. beforeOpen() runs before the list opens (panels
// use it to close their other dropdowns).
export function createDropdown(width, onSelect, { beforeOpen } = {}) {
  const node = el("div", "as-dd");
  node.style.width = `${width}px`;
  const btn = el("button", "as-dd-btn");
  btn.type = "button";
  btn.setAttribute("aria-haspopup", "listbox");
  node.appendChild(btn);
  let list = null;
  let options = [];
  let activeKey = null;
  const close = () => {
    if (!list) return;
    list.remove();
    list = null;
    btn.setAttribute("aria-expanded", "false");
  };
  const open = () => {
    list = el("div", "as-dd-list");
    list.setAttribute("role", "listbox");
    options.forEach((o) => {
      if (o.error) {
        list.appendChild(el("div", "as-dd-opt is-error", o.label));
        return;
      }
      let cls = o.key === activeKey ? "as-dd-opt is-active" : "as-dd-opt";
      if (o.indent) cls += " is-indent";
      const opt = el("button", cls, o.label);
      opt.type = "button";
      opt.setAttribute("role", "option");
      opt.addEventListener("click", () => {
        close();
        onSelect(o.key);
      });
      list.appendChild(opt);
    });
    node.appendChild(list);
    btn.setAttribute("aria-expanded", "true");
  };
  btn.addEventListener("click", () => {
    if (list) close();
    else {
      if (beforeOpen) beforeOpen();
      open();
    }
  });
  return {
    node,
    close,
    // no options = disabled, showing fallbackLabel
    set(nextOptions, key, fallbackLabel = "") {
      close();
      options = nextOptions;
      activeKey = key;
      const cur = options.find((o) => o.key === key && !o.error);
      btn.textContent = `${cur ? cur.label : fallbackLabel} ▼`;
      btn.disabled = options.length === 0;
    },
  };
}
