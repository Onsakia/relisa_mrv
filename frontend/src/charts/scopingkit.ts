// @ts-nocheck
import { esc } from "./kit";
export const legend = (items) => `<div class="lg">${items.map(([l, c]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join("")}</div>`;
export const sect = (n, t, sub) => `<div class="scsec"><span>${n}</span><div><h2>${esc(t)}</h2><p>${esc(sub)}</p></div></div>`;
