// Shell, navigation and the order of the talk. The left panel lists the slides, then Project and Team.
// The header has the pager. A slide with a figure has tabs: the speaker picks what the figure shows.
//   ← →  previous / next slide        ↑ ↓  previous / next tab on this slide

import {
  appShell, initAppShell, workspaceSidebar, pageHeader, pageLayout, pageGrid, contentSection,
  badge, banner, iconButton, tabs, listRow, avatar, mount
} from './vendor/sesama-ui/src/index.mjs';
import { icon, esc, facts, sidePanels } from './lib/ui.mjs';
import { SLIDES, REFERENCE } from './lib/slides.mjs';
import { figure } from './lib/scene.mjs';

const PAGES = [...SLIDES, ...REFERENCE];
const app = document.getElementById('app');
const chosen = new Map();           // slide id -> tab key last shown
let current = null;

const wanted = new URLSearchParams(location.search).get('step');
const pageFromHash = () => PAGES.find(page => `#${page.id}` === location.hash) || PAGES[0];
const tabKey = tab => tab.key || tab.id;
const treeItem = (page, active, number) => ({
  id: page.id, label: number ? `${number}  ${page.label}` : page.label, icon: icon(page.icon), active: page === active
});

function sidebar(active) {
  return workspaceSidebar({
    brand: { name: 'Three green lights', badge: 'Team 9' },
    workspaceSelector: '<span hidden></span>',
    headerAction: `<button type="button" class="ibtn" data-shell-toggle aria-expanded="true" aria-label="Hide sidebar">${icon('panel-left')}</button>`,
    navigation: SLIDES.map((page, index) => treeItem(page, active, index + 1)),
    groups: [{ title: 'Project', items: REFERENCE.map(page => treeItem(page, active)) }],
    projects: '',
    projectsTitle: '',
    profile: '<footer class="sb-profile"><span class="sb-profile-info kt-course"><span class="sb-profile-name">94-879 Operationalizing AI</span><span class="sb-profile-role">Carnegie Mellon · Fall 2026</span></span></footer>'
  });
}

function header(page) {
  const index = PAGES.indexOf(page);
  const pager = `<div class="kt-pager">${iconButton({ icon: 'chevron-left', ariaLabel: 'Previous slide', disabled: index === 0, attributes: 'data-goto="prev"' })}<span class="kt-pager-count">${index + 1} / ${PAGES.length}</span>${iconButton({ icon: 'chevron-right', ariaLabel: 'Next slide', disabled: index === PAGES.length - 1, attributes: 'data-goto="next"' })}</div>`;
  return pageHeader({ title: page.title, icon: icon(page.icon), actions: pager });
}

/* ---------- what each kind of page draws ---------- */
const VIEWS = {
  hero: () => `<div class="kt-hero">
      <p class="kt-eyebrow">Fundamentals of Operationalizing AI · Final team presentation · Track B</p>
      <h2>Three green lights that lied</h2>
      <p>A small kitchen that looks fine from the door. Three times the sign said everything was working, and three times it was not. We tell it as a kitchen first, then show what it means in our system.</p>
      <div class="kt-roles">${['Samuel McMillan', 'Shanmukh Rachakunta', 'Rohan Suri', 'Sravana Ravella'].map(name => badge({ label: name, tone: 'neutral' })).join('')}</div>
      <p class="kt-note">→ next slide &nbsp;·&nbsp; ↓ next step on a slide</p>
    </div>`,

  scene: slide => {
    const key = chosen.get(slide.id) || (slide.tabs.some(tab => tabKey(tab) === wanted) ? wanted : tabKey(slide.tabs[0]));
    const row = `<div class="kd-row">${tabs({ ariaLabel: 'Steps on this slide', variant: 'segmented', panelId: 'kd-panel', activeTabId: key, tabs: slide.tabs.map(tab => ({ id: tabKey(tab), label: tab.label })) })}<span class="kt-note">↑ ↓ steps &nbsp;·&nbsp; ← → slides</span></div>`;
    return `${row}<div id="kd-panel" role="tabpanel" class="kd-panel">${pageGrid([
      { html: '<div data-kd-figure></div>', span: 8 },
      { html: '<div class="kt-stack" data-kd-side></div>', span: 4 }
    ])}</div>`;
  },

  lights: slide => pageGrid([
    ...slide.lights.map(light => ({
      html: contentSection({ variant: 'bordered', content: `<div class="kt-light"><h3><span class="kt-bulb"></span>${esc(light.name)}</h3><p class="kt-said">${esc(light.said)}</p><p class="kt-truth">${esc(light.truth)}</p><p class="kt-do">${esc(light.todo)}</p></div>` }),
      span: 4
    })),
    { html: `<p class="kt-lede kt-close">Four of us ran all three challenges separately, on four laptops, and reached the same three causes.</p>`, span: 12 }
  ]),

  project: page => pageGrid([
    { html: `<div class="kt-stack">${contentSection({ title: 'Course', content: facts(page.course), variant: 'bordered' })}${contentSection({ title: 'The system we were given', content: facts(page.system), variant: 'bordered' })}</div>`, span: 7 },
    { html: contentSection({ title: 'The method, for every challenge', content: facts(page.method), variant: 'bordered' }), span: 5 }
  ]),

  team: page => pageGrid([
    { html: contentSection({ title: 'Team 9', description: 'Section D2', variant: 'bordered', content: `<ul class="kt-people">${page.people.map(name => `<li>${listRow({ variant: 'plain', title: name, leading: avatar({ name, size: 28 }) })}</li>`).join('')}</ul>` }), span: 7 }
  ])
};

function paint(markup) {
  const shell = app.querySelector('[data-sui-app-shell]');
  if (!shell) {
    app.innerHTML = markup;
    initAppShell(app.querySelector('[data-sui-app-shell]'));
    mount(app.querySelector('[data-sui-workspace-sidebar]'));
    return;
  }
  const template = document.createElement('template');
  template.innerHTML = markup;
  shell.querySelector('.sb-main').replaceWith(template.content.querySelector('.sb-main'));
}

// Draw the figure and the two panels for one tab, and start its motion.
function showTab(main, slide, key) {
  const tab = slide.tabs.find(candidate => tabKey(candidate) === key) || slide.tabs[0];
  chosen.set(slide.id, tabKey(tab));
  current?.stopFigure?.();
  const stage = main.querySelector('[data-kd-figure]');
  const fig = figure(slide.scene, tab.id);
  stage.innerHTML = fig.html;
  main.querySelector('[data-kd-side]').innerHTML = sidePanels(tab);
  const stop = fig.start(stage);
  if (current) current.stopFigure = stop;
  return stop;
}

function show(page) {
  current?.dispose();
  current = null;
  let content;
  try {
    content = VIEWS[page.kind](page);
  } catch (error) {
    content = banner({ title: 'This slide could not be drawn', description: esc(error.message), tone: 'error' });
  }
  paint(appShell({ sidebar: sidebar(page), header: header(page), content: pageLayout(content, { variant: 'data' }) }));
  const main = app.querySelector('.sb-main');
  const session = mount(main);
  current = { page, stopFigure: null, dispose() { this.stopFigure?.(); session.destroy(); } };
  if (page.kind === 'scene') {
    try {
      current.stopFigure = showTab(main, page, chosen.get(page.id) || (page.tabs.some(tab => tabKey(tab) === wanted) ? wanted : tabKey(page.tabs[0])));
    } catch (error) {
      main.querySelector('[data-kd-figure]').innerHTML = banner({ title: 'This figure could not be drawn', description: esc(error.message), tone: 'error' });
      console.error(error);
    }
    main.addEventListener('sui:tab:change', event => { if (event.detail?.id) showTab(main, page, event.detail.id); });
  }
  for (const item of app.querySelectorAll('[data-sui-workspace-sidebar] [data-sel]')) {
    const active = item.dataset.treeKey === page.id;
    item.classList.toggle('on', active);
    item.toggleAttribute('data-active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  document.title = `${page.label} · Three green lights`;
  main.querySelector('.sb-content, .sx-page-layout')?.scrollTo?.(0, 0);
}

function go(target) {
  const here = pageFromHash();
  const index = PAGES.indexOf(here);
  const page = target === 'next' ? PAGES[index + 1] : target === 'prev' ? PAGES[index - 1] : PAGES.find(p => p.id === target);
  if (page && page !== here) location.hash = `#${page.id}`;
}

function stepTab(direction) {
  const buttons = [...app.querySelectorAll('.sb-main [role="tab"]')];
  if (!buttons.length) return false;
  const at = buttons.findIndex(button => button.getAttribute('aria-selected') === 'true');
  const next = buttons[at + direction];
  if (!next) return false;
  next.click();
  return true;
}

document.addEventListener('click', event => {
  const link = event.target.closest('[data-goto]');
  if (link) { event.preventDefault(); go(link.dataset.goto); return; }
  const item = event.target.closest('[data-sui-workspace-sidebar] [data-tree-key]');
  if (item && PAGES.some(page => page.id === item.dataset.treeKey)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    go(item.dataset.treeKey);
  }
}, true);

// One rule for the keys, wherever the focus is: left and right change the slide, up and down
// change the tab. Page Up / Page Down (a presenter clicker) walk through every tab, then the next slide.
document.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable], dialog')) return;
  const moves = {
    ArrowRight: () => go('next'), ArrowLeft: () => go('prev'),
    ArrowDown: () => stepTab(1), ArrowUp: () => stepTab(-1),
    PageDown: () => stepTab(1) || go('next'), PageUp: () => stepTab(-1) || go('prev'),
    ' ': () => stepTab(1) || go('next')
  };
  const move = moves[event.key];
  if (!move) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  move();
}, true);

window.addEventListener('hashchange', () => show(pageFromHash()));
show(pageFromHash());
