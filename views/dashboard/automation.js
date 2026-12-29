import { mountPanels } from './panels.js';

export async function init(ctx) {
  await mountPanels(ctx, document.getElementById('wp-host'), 'automation');
}
