// Tiny DOM helpers shared across the app.

export const $ = (id) => document.getElementById(id);

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k === "value") el.value = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

export const str = (v, max) => String(v == null ? "" : v).trim().slice(0, max || 200);
export const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const rid = () => Math.random().toString(36).slice(2, 10);

let toastEl, toastT;
export function toast(msg) {
  if (!toastEl) {
    toastEl = h("div", { id: "toast", role: "status" });
    document.body.append(toastEl);
  }
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.hidden = true; }, 4500);
}
