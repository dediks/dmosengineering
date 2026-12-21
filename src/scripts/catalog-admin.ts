/**
 * Progressive-enhancement controls for catalog CMS forms (`/admin/categories/*`,
 * `/admin/products/*`, `/admin/spec-groups`):
 * - Accessible EN / ID locale tabs (all inputs stay in DOM so both locales submit together).
 * - Explicit slug generator button (never overwrites an existing slug implicitly while typing).
 * - Dynamic Spec Builder & Gallery repeaters powered by `<template>` cloning (zero `innerHTML`).
 * - Zero `alert()`, `confirm()`, `prompt()`, or Web Storage usage.
 */

function toSlug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160)
    .replace(/-+$/g, '');
}

function initLocaleTabs(): void {
  const groups = document.querySelectorAll<HTMLElement>('[data-locale-tabs]');
  groups.forEach((group) => {
    if (group.dataset.boundTabs === 'true') return;
    group.dataset.boundTabs = 'true';

    const tabs = Array.from(group.querySelectorAll<HTMLButtonElement>('[role="tab"][data-tab-target]'));
    const panels = Array.from(group.querySelectorAll<HTMLElement>('[role="tabpanel"][data-tab-panel]'));

    const activate = (target: string, focusTab = false): void => {
      tabs.forEach((tab) => {
        const selected = tab.dataset.tabTarget === target;
        tab.setAttribute('aria-selected', selected ? 'true' : 'false');
        tab.tabIndex = selected ? 0 : -1;
        if (selected && focusTab) tab.focus();
      });
      panels.forEach((panel) => {
        panel.hidden = panel.dataset.tabPanel !== target;
      });
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => {
        if (tab.dataset.tabTarget) activate(tab.dataset.tabTarget);
      });
      tab.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        const nextTab = tabs[(index + delta + tabs.length) % tabs.length];
        if (nextTab?.dataset.tabTarget) activate(nextTab.dataset.tabTarget, true);
      });
    });
  });
}

function initSlugGenerators(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-slugify-from][data-slugify-target]');
  buttons.forEach((button) => {
    if (button.dataset.boundSlugify === 'true') return;
    button.dataset.boundSlugify = 'true';

    button.addEventListener('click', () => {
      const sourceId = button.dataset.slugifyFrom;
      const targetId = button.dataset.slugifyTarget;
      if (!sourceId || !targetId) return;
      const source = document.getElementById(sourceId);
      const target = document.getElementById(targetId);
      if (!(source instanceof HTMLInputElement) || !(target instanceof HTMLInputElement)) return;
      const generated = toSlug(source.value);
      if (!generated) return;
      target.value = generated;
      target.focus();
    });
  });
}

function replacePlaceholderToken(root: ParentNode, token: string, replacement: string): void {
  const attrs = ['name', 'id', 'for', 'aria-labelledby', 'aria-describedby'] as const;
  root.querySelectorAll<Element>('*').forEach((el) => {
    attrs.forEach((attr) => {
      const current = el.getAttribute(attr);
      if (current && current.includes(token)) {
        el.setAttribute(attr, current.replaceAll(token, replacement));
      }
    });
  });
}

function bindRowActions(row: HTMLElement, list: HTMLElement, updateEmpty: () => void): void {
  if (row.dataset.rowBound === 'true') return;
  row.dataset.rowBound = 'true';

  const removeBtn = row.querySelector<HTMLButtonElement>('[data-row-remove]');
  removeBtn?.addEventListener('click', () => {
    row.remove();
    updateEmpty();
  });

  const upBtn = row.querySelector<HTMLButtonElement>('[data-row-move="up"]');
  upBtn?.addEventListener('click', () => {
    const prev = row.previousElementSibling;
    if (prev) {
      list.insertBefore(row, prev);
      upBtn.focus();
    }
  });

  const downBtn = row.querySelector<HTMLButtonElement>('[data-row-move="down"]');
  downBtn?.addEventListener('click', () => {
    const next = row.nextElementSibling;
    if (next) {
      list.insertBefore(next, row);
      downBtn.focus();
    }
  });
}

function initRepeaters(): void {
  const containers = document.querySelectorAll<HTMLElement>('[data-repeater]');
  containers.forEach((container) => {
    if (container.dataset.boundRepeater === 'true') return;
    container.dataset.boundRepeater = 'true';

    const list = container.querySelector<HTMLElement>('[data-repeater-list]');
    const template = container.querySelector<HTMLTemplateElement>('template[data-repeater-template]');
    const addButton = container.querySelector<HTMLButtonElement>('[data-repeater-add]');
    const emptyNote = container.querySelector<HTMLElement>('[data-repeater-empty]');
    const countBadge = container.querySelector<HTMLElement>('[data-repeater-count]');
    if (!list || !template) return;

    let nextIndex = Number.parseInt(container.dataset.nextIndex ?? '0', 10);
    if (!Number.isFinite(nextIndex) || nextIndex < 0) nextIndex = list.children.length;

    const updateEmpty = (): void => {
      const total = list.querySelectorAll('[data-repeater-row]').length;
      if (emptyNote) emptyNote.hidden = total > 0;
      if (countBadge) countBadge.textContent = String(total);
    };

    list.querySelectorAll<HTMLElement>('[data-repeater-row]').forEach((row) => {
      bindRowActions(row, list, updateEmpty);
    });
    updateEmpty();

    addButton?.addEventListener('click', () => {
      const fragment = template.content.cloneNode(true) as DocumentFragment;
      replacePlaceholderToken(fragment, '__INDEX__', String(nextIndex));
      nextIndex += 1;

      const row = fragment.querySelector<HTMLElement>('[data-repeater-row]');
      if (!row) return;
      list.appendChild(fragment);
      bindRowActions(row, list, updateEmpty);
      updateEmpty();

      const firstInput = row.querySelector<HTMLElement>('input, select, textarea');
      firstInput?.focus();
    });
  });
}

if (typeof document !== 'undefined') {
  initLocaleTabs();
  initSlugGenerators();
  initRepeaters();
}
