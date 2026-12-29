const MAX_TAG_CONTENT = 1000;

export async function init(ctx) {
  const { guildId, api, esc, showMsg, toast, confirmAsync } = ctx;
  const tagList = document.getElementById('tag-list');

  async function loadTags() {
    const data = await api(`/api/data/guild-tags?guildId=${guildId}`);
    if (!data.ok) { showMsg('Failed to load tags.'); return; }

    if (data.tags.length === 0) {
      tagList.innerHTML = '<div class="empty-state"><div class="empty-title">No tags yet</div><div class="empty-desc">Create your first tag using the form above.</div></div>';
      return;
    }

    let html = '';
    for (const tag of data.tags) {
      const date = new Date(tag.createdAt).toLocaleDateString();
      html += `<div class="tag-card" data-name="${esc(tag.name)}">
        <div class="tag-header">
          <div class="tag-name">${esc(tag.name)}</div>
          <div class="tag-meta">${tag.uses} uses · Created ${date}</div>
        </div>
        <div class="tag-content">${esc(tag.content)}</div>
        <div class="tag-actions">
          <button class="btn btn-sm btn-ghost" data-action="edit" data-tooltip="Edit this tag's content.">Edit</button>
          <button class="btn btn-sm btn-danger" data-action="delete" data-tooltip="Permanently delete this tag.">Delete</button>
        </div>
      </div>`;
    }
    tagList.innerHTML = html;
  }

  // One delegated listener keeps tag names out of inline handlers and selectors.
  tagList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    const card = button?.closest('.tag-card');
    if (!card) return;
    const name = card.dataset.name;
    const action = button.dataset.action;
    if (action === 'edit') editTag(card);
    else if (action === 'save') saveTagEdit(card, name);
    else if (action === 'cancel') loadTags();
    else if (action === 'delete') deleteTag(name);
  });

  function validContent(content) {
    if (!content) { toast('Tag content cannot be empty.', 'error'); return false; }
    if (content.length > MAX_TAG_CONTENT) { toast(`Tag content must be ${MAX_TAG_CONTENT} characters or less.`, 'error'); return false; }
    return true;
  }

  window._createTag = async function() {
    const name = document.getElementById('tag-name').value.trim();
    const content = document.getElementById('tag-content').value.trim();
    if (!name) { toast('Tag name cannot be empty.', 'error'); return; }
    if (!validContent(content)) return;
    const data = await api('/api/data/guild-tags-create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, name, content }),
    });
    if (data.ok) {
      document.getElementById('tag-name').value = '';
      document.getElementById('tag-content').value = '';
      toast(`Tag "${data.tag?.name || name}" created`, 'success');
      loadTags();
    } else {
      toast(data.error || 'Failed to create tag.', 'error');
    }
  };

  function editTag(card) {
    const contentEl = card.querySelector('.tag-content');
    if (contentEl.querySelector('textarea')) return;
    const currentText = contentEl.textContent;
    contentEl.innerHTML = `<div class="tag-edit-area"><textarea maxlength="${MAX_TAG_CONTENT}" data-tooltip="Edit the response sent when this tag is invoked.">${esc(currentText)}</textarea></div>
      <button class="btn btn-sm btn-primary" data-action="save" data-tooltip="Save the updated tag content.">Save</button>
      <button class="btn btn-sm btn-ghost" data-action="cancel" data-tooltip="Discard changes and reload tags.">Cancel</button>`;
  }

  async function saveTagEdit(card, name) {
    const content = card.querySelector('.tag-edit-area textarea').value.trim();
    if (!validContent(content)) return;
    const data = await api('/api/data/guild-tag-update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, name, content }),
    });
    if (data.ok) {
      toast('Tag updated', 'success');
      loadTags();
    } else {
      toast(data.error || 'Failed to update tag.', 'error');
    }
  }

  async function deleteTag(name) {
    if (!(await confirmAsync('Delete Tag', `Remove tag <code style="background:var(--bg-0);padding:2px 6px;border-radius:var(--r-sm);font-size:var(--text-xs)">${esc(name)}</code> permanently?`))) return;
    const data = await api('/api/data/guild-tags-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guildId, name }),
    });
    if (data.ok) {
      toast('Tag deleted', 'success');
      loadTags();
    } else {
      toast(data.error || 'Failed to delete tag.', 'error');
      loadTags();
    }
  }

  await loadTags();
}
