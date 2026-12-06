// Shared form/UX helpers for the Verification and Alt Detection dashboard tabs.
const attr = value =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export const field = (label, inner, hint = '') => `
  <label class="ui-field">
    <span class="ui-field-label">${label}</span>
    ${inner}
    ${hint ? `<span class="ui-field-hint">${hint}</span>` : ''}
  </label>`;

export const check = (name, label, checked, desc = '', opts = {}) => `
  <div class="toggle-row ui-toggle-row"${opts.showWhen ? ` data-show-when="${attr(opts.showWhen)}"` : ''}>
    <div class="toggle-info">
      <div class="toggle-label">${label}${opts.badge ? ` <span class="ui-pill ui-pill-${attr(opts.badgeTone || 'neutral')}">${opts.badge}</span>` : ''}</div>
      ${desc ? `<div class="toggle-desc">${desc}</div>` : ''}
    </div>
    <div class="toggle ${checked ? 'on' : ''}" role="switch" tabindex="0" aria-checked="${checked ? 'true' : 'false'}" data-${opts.rule ? 'rule-toggle' : 'toggle'}="${attr(name)}" data-tooltip="${attr(label)}"></div>
  </div>`;

export const num = (name, value, min, max, fallback, attrs = '') => `
  <input class="input" type="number" data-field="${attr(name)}" min="${min}" max="${max}" value="${value ?? fallback}" ${attrs}>`;

export const text = (name, value, placeholder = '') => `
  <input class="input" type="text" data-field="${attr(name)}" maxlength="2000" value="${attr(value || '')}" placeholder="${attr(placeholder)}">`;

export const area = (name, value, placeholder = '') => `
  <textarea class="input" data-field="${attr(name)}" rows="3" maxlength="2000" placeholder="${attr(placeholder)}">${attr(value || '')}</textarea>`;

export const select = (name, options, selected, attrs = '') => `
  <select class="input" data-field="${attr(name)}" ${attrs}>
    ${options.map(([v, l]) => `<option value="${attr(v)}" ${String(selected) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}
  </select>`;

export const callout = (title, body, tone = 'info', opts = {}) => `
  <div class="ui-callout ui-callout-${attr(tone)}"${opts.showWhen ? ` data-show-when="${attr(opts.showWhen)}"` : ''}>
    ${title ? `<div class="ui-callout-title">${title}</div>` : ''}
    <div class="ui-callout-body">${body}</div>
  </div>`;

export const pill = (label, tone = 'neutral') =>
  `<span class="ui-pill ui-pill-${attr(tone)}">${label}</span>`;

export const group = (title, desc, inner) => `
  <div class="ui-group">
    <div class="ui-group-head">
      <div class="ui-group-title">${title}</div>
      ${desc ? `<div class="ui-group-desc">${desc}</div>` : ''}
    </div>
    ${inner}
  </div>`;

export const saveBar = (label = 'Save settings') => `
  <div class="ui-save-bar">
    <button class="btn btn-primary btn-sm" data-save>${label}</button>
    <span class="ui-save-note">Changes apply after saving.</span>
  </div>`;

function within(scope) {
  return scope && typeof scope.querySelector === 'function' ? scope : document;
}

export function getValue(key, scope = document) {
  const root = within(scope);
  const toggle = root.querySelector(
    `.toggle[data-toggle="${key}"], .toggle[data-rule-toggle="${key}"]`,
  );
  if (toggle) return toggle.classList.contains('on');
  const control = root.querySelector(
    `[data-field="${key}"], [data-rule-field="${key}"]`,
  );
  return control ? control.value : undefined;
}

export function setToggle(name, on, scope = document) {
  const root = within(scope);
  const el = root.querySelector(`.toggle[data-toggle="${name}"]`);
  if (!el) return;
  el.classList.toggle('on', Boolean(on));
  el.setAttribute('aria-checked', Boolean(on) ? 'true' : 'false');
}

export function applyVisibility(scope = document) {
  const root = within(scope);
  root.querySelectorAll('[data-show-when]').forEach(el => {
    const raw = el.dataset.showWhen || '';
    const [key, expected] = raw.split(':');
    const value = getValue(key, el.closest('[data-rule-id]') || root);
    const show = expected === undefined ? Boolean(value) : String(value) === expected;
    el.hidden = !show;
  });
}

export function bindToggles(scope = document) {
  const root = within(scope);
  root.querySelectorAll('.toggle[data-toggle]').forEach(t => {
    if (t.dataset.bound === '1') return;
    t.dataset.bound = '1';
    const flip = () => {
      t.classList.toggle('on');
      t.setAttribute('aria-checked', t.classList.contains('on') ? 'true' : 'false');
      applyVisibility(root);
    };
    t.addEventListener('click', flip);
    t.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        flip();
      }
    });
  });
  root.querySelectorAll('[data-field], [data-rule-field]').forEach(control => {
    if (control.dataset.visBound === '1') return;
    control.dataset.visBound = '1';
    control.addEventListener('change', () => applyVisibility(root));
  });
}

export function showSubtab(group, name) {
  if (!group || !name) return;
  document.querySelectorAll(`[data-subtabs="${group}"] [data-subtab]`).forEach(btn => {
    const active = btn.dataset.subtab === name;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll(
    `[data-subtab-panel][data-subtab-group="${group}"]`,
  ).forEach(panel => {
    panel.hidden = panel.dataset.subtabPanel !== name;
  });
  try {
    localStorage.setItem(`dash-subtab-${group}`, name);
  } catch (err) { void err; }
}

export function bindSubtabs() {
  document.querySelectorAll('[data-subtabs]').forEach(nav => {
    if (nav.dataset.bound === '1') return;
    nav.dataset.bound = '1';
    const group = nav.dataset.subtabs;
    let saved = null;
    try {
      saved = localStorage.getItem(`dash-subtab-${group}`);
    } catch {
      saved = null;
    }
    if (saved && nav.querySelector(`[data-subtab="${saved}"]`)) {
      showSubtab(group, saved);
    } else {
      const first = nav.querySelector('[data-subtab]');
      if (first) showSubtab(group, first.dataset.subtab);
    }
    nav.addEventListener('click', e => {
      const btn = e.target.closest('[data-subtab]');
      if (!btn) return;
      e.preventDefault();
      showSubtab(group, btn.dataset.subtab);
    });
  });
  if (document.documentElement.dataset.altUiGotoBound === '1') return;
  document.documentElement.dataset.altUiGotoBound = '1';
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-goto-subtab]');
    if (!btn) return;
    e.preventDefault();
    showSubtab(btn.dataset.gotoGroup, btn.dataset.gotoSubtab);
  });
}
