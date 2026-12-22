// Small helpers shared by every slide. Shell, cards and controls come from Sesama UI.
import { runeIcon } from '../vendor/sesama-ui/src/icons/rune-icons.mjs';
import { contentSection } from '../vendor/sesama-ui/src/index.mjs';

export const icon = (name, size = 16) => runeIcon(name, size);
export const esc = value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const chips = list => (list?.length ? `<div class="kt-chips">${list.map(text => `<span class="kt-chip">${esc(text)}</span>`).join('')}</div>` : '');
export const cost = pair => (pair ? `<p class="kt-cost"><b>${esc(pair[0])}</b> ${esc(pair[1])}</p>` : '');
export const paragraphs = text => [].concat(text || []).map(t => `<p class="kt-lede">${esc(t)}</p>`).join('');
export const facts = rows => `<dl class="kt-facts">${rows.map(([key, value]) => `<dt>${esc(key)}</dt><dd>${esc(value)}</dd>`).join('')}</dl>`;

// The two panels beside every figure: the kitchen in grey, our project in maroon.
const rows = tab => (tab.rows ? `<p class="kt-rows-title">${esc(tab.rowsTitle || '')}</p><dl class="kt-rows">${tab.rows.map(([who, before, after]) => `<dt>${esc(who)}</dt><dd>${esc(before)} → <b>${esc(after)}</b></dd>`).join('')}</dl>${tab.rowsNote ? `<p class="kt-note">${esc(tab.rowsNote)}</p>` : ''}` : '');
const terms = list => (list?.length ? `<dl class="kt-terms">${list.map(([plain, name, meaning]) => `<dt>${esc(plain)} <code>${esc(name)}</code></dt><dd>${esc(meaning)}</dd>`).join('')}</dl>` : '');
const points = list => (list?.length ? `<ul class="kt-points">${list.map(text => `<li>${esc(text)}</li>`).join('')}</ul>` : '');

export function sidePanels(tab) {
  return (tab.headline ? `<h3 class="kt-headline">${esc(tab.headline)}</h3>` : '')
    + `<div class="kt-kitchen">${contentSection({ variant: 'bordered', title: 'In the kitchen', content: paragraphs(tab.kitchen) })}</div>`
    + `<div class="kt-project">${contentSection({ variant: 'bordered', title: 'In our project', content: paragraphs(tab.project) + terms(tab.terms) + points(tab.points) + rows(tab) + chips(tab.chips) + cost(tab.cost) })}</div>`;
}
