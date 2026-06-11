const searchInput = document.getElementById('search-bar'); 
const noteListContainer = document.getElementById('note-list');

const newNoteBtn = document.getElementById('new-note-btn');
const saveBtn = document.getElementById('save-btn');
const saveAsBtn = document.getElementById('save-as-btn');
const openFileBtn = document.getElementById('open-file-btn');
const pinBtn = document.getElementById('pin-btn');
const fontIncBtn = document.getElementById('font-inc-btn');
const fontDecBtn = document.getElementById('font-dec-btn');
const darkModeToggle = document.getElementById('dark-mode-toggle');

const textarea = document.getElementById('editor-textarea');
const titleInput = document.getElementById('note-title-input');
const saveStatus = document.getElementById('save-status');
const wordCountEl = document.getElementById('word-count');

const categoryInput = document.getElementById('note-category'); //
const categoryFilterEl = document.getElementById('category-filter'); //

let notes = [];
let activeNoteId = null;
let appSettings = { fontSize: 16, darkMode: false };
let debounceTimer = null;

let lastSavedText = '';
let lastSavedTitle = '';
let lastSavedCategory = '';

function getCategoryColor(category) {
  if (!category) return '#888888'; //
  let hash = 0; //
  for (let i = 0; i < category.length; i++) { //
    hash = category.charCodeAt(i) + ((hash << 5) - hash); //
  } //
  const hue = Math.abs(hash) % 360; //
  return `hsl(${hue}, 60%, 40%)`; //
}

document.addEventListener('DOMContentLoaded', async () => {
  notes = await window.electronAPI.getNotes();
  appSettings = await window.electronAPI.getSettings();

  applySettingsUI();
  
  if (notes.length > 0) {
    sortNotes();
    loadNote(notes[0].id);
  } else {
    initBlankNote();
  }

  function updateWordCount() {
    const text = textarea.value.trim();
    const chars = text.length;
    const words = text === '' ? 0 : text.split(/\s+/).length;
    wordCountEl.textContent = `Words: ${words} | Characters: ${chars}`;
  }

  function hasUnsavedChanges() {
    return textarea.value !== lastSavedText || 
           titleInput.value !== lastSavedTitle ||
           categoryInput.value !== lastSavedCategory;
  }

  function updateSaveAnchors() {
    lastSavedText = textarea.value;
    lastSavedTitle = titleInput.value;
    lastSavedCategory = categoryInput.value;
  }

  function renderNoteList(filter = '') {
    noteListContainer.innerHTML = ''; //
    const categoryFilter = categoryFilterEl.value; 

    let filtered = notes.filter(note => {
      // Search matching logic
      const matchesSearch = filter.trim() === '' ||
        (note.title || '').toLowerCase().includes(filter.toLowerCase()) ||
        (note.content || '').toLowerCase().includes(filter.toLowerCase());

      // Category matching logic 
      const matchesCategory = categoryFilter === '' ||
        (note.category || '') === categoryFilter;

      return matchesSearch && matchesCategory; //
    });

    // Sort: pinned notes first, then by updatedAt timestamp 
    filtered.sort((a, b) => {
      if (a.pinned && !b.pinned) return -1; //
      if (!a.pinned && b.pinned) return 1; //
      return new Date(b.updatedAt) - new Date(a.updatedAt); //
    });

    // Create note list layout item nodes 
    filtered.forEach(note => {
      const categoryColor = getCategoryColor(note.category); //
      const badgeHtml = note.category 
        ? `<span class="category-badge" style="background:${categoryColor}">${note.category}</span>`
        : ''; //

      const item = document.createElement('div'); //
      item.className = 'note-item' + (note.id === activeNoteId ? ' active' : ''); //
      
      // Structural alignment with class references in CSS (.note-title-text and .note-meta)
      item.innerHTML = `
        <button class="note-item-delete" data-id="${note.id}">×</button>
        <button class="note-item-pin" data-id="${note.id}">${note.pinned ? '📌' : '📌'}</button>
        <div class="note-title-text">${note.pinned ? '📌 ' : ''}${note.title || 'Untitled'}</div>
        ${badgeHtml}
        <div class="note-meta">${new Date(note.updatedAt).toLocaleDateString()}</div>
      `; //

      // Pin button listener inside the rendering block 
      item.querySelector('.note-item-pin').addEventListener('click', async (e) => {
        e.stopPropagation(); //
        const result = await window.electronAPI.togglePin(note.id); //
        if (result.success) { //
          const index = notes.findIndex(n => n.id === note.id); //
          if (index !== -1) notes[index].pinned = result.pinned; //
          renderNoteList(searchInput.value); //
        }
      });

      // Item context selection selection listener
      item.addEventListener('click', (e) => {
        if (e.target.classList.contains('note-item-delete') || e.target.classList.contains('note-item-pin')) return;
        switchNoteHandle(note.id);
      });

      // Delete action dynamic target trigger context
      item.querySelector('.note-item-delete').addEventListener('click', async (e) => {
        e.stopPropagation();
        await deleteNoteRecord(note.id);
      });

      noteListContainer.appendChild(item); //
    });

  
    updateCategoryFilter();
  }

  function sortNotes() {
    notes.sort((a, b) => {
      if (a.pinned && !b.pinned) return -1; //
      if (!a.pinned && b.pinned) return 1; //
      return new Date(b.updatedAt) - new Date(a.updatedAt); //
    });
  }

  function loadNote(id) {
    const note = notes.find(n => n.id === id);
    if (!note) return;

    activeNoteId = id;
    titleInput.value = note.title || '';
    textarea.value = note.content || '';
    categoryInput.value = note.category || ''; // Added loading line 
    
    updateSaveAnchors();
    updateWordCount();
    saveStatus.textContent = "No changes - already saved";
    renderNoteList(searchInput.value);
  }

  function initBlankNote() {
    activeNoteId = 'note_' + Date.now();
    titleInput.value = '';
    categoryInput.value = '';
    textarea.value = '';
    updateSaveAnchors();
    updateWordCount();
    saveStatus.textContent = "New blank note created";
    renderNoteList(searchInput.value);
  }

  async function switchNoteHandle(targetId) {
    if (hasUnsavedChanges()) {
      const discardAllowed = await window.electronAPI.confirmNewNote();
      if (!discardAllowed) return;
    }
    loadNote(targetId);
  }

  async function saveCurrentNoteState() {
    if (!activeNoteId) return; //

    const index = notes.findIndex(n => n.id === activeNoteId);
    
    const note = {
      id: activeNoteId, //
      title: titleInput.value || 'Untitled', //
      content: textarea.value, //
      category: categoryInput.value.trim() || '' // Added category tracking parameters directly
    };

    // Ensure stateful properties (pinned, updatedAt) are kept safe during push/updates
    if (index !== -1) {
      note.pinned = notes[index].pinned;
      note.updatedAt = new Date().toISOString();
      notes[index] = note;
    } else {
      note.pinned = false;
      note.updatedAt = new Date().toISOString();
      notes.push(note);
    }

    sortNotes();
    await window.electronAPI.saveNotes(notes);
    updateSaveAnchors();
    
    const displayTime = new Date().toLocaleTimeString();
    saveStatus.textContent = `Auto-saved at ${displayTime}`;
    renderNoteList(searchInput.value);
  }

  function updateCategoryFilter() {
    const currentValue = categoryFilterEl.value; //
    const categories = [...new Set(notes.map(n => n.category).filter(Boolean))]; //

    categoryFilterEl.innerHTML = '<option value="">All Categories</option>'; //
    categories.forEach(cat => {
      const option = document.createElement('option'); //
      option.value = cat; //
      option.textContent = cat; //
      if (cat === currentValue) option.selected = true; //
      categoryFilterEl.appendChild(option); //
    });
  }

  categoryFilterEl.addEventListener('change', () => {
    renderNoteList(searchInput.value); //
  });

  async function deleteNoteRecord(id) {
    notes = notes.filter(n => n.id !== id);
    await window.electronAPI.saveNotes(notes);
    
    if (activeNoteId === id) {
      if (notes.length > 0) {
        loadNote(notes[0].id);
      } else {
        initBlankNote();
      }
    } else {
      renderNoteList(searchInput.value);
    }
  }

  function triggerChangeDebounce() {
    saveStatus.textContent = "Typing...";
    updateWordCount();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(saveCurrentNoteState, 5000);
  }

  textarea.addEventListener('input', triggerChangeDebounce);
  titleInput.addEventListener('input', triggerChangeDebounce);
  categoryInput.addEventListener('input', triggerChangeDebounce);

  saveBtn.addEventListener('click', async () => {
    await saveCurrentNoteState();
    new Notification('Note Saved Successfully', {
      body: `"${titleInput.value || 'Untitled'}" written securely to storage array.`
    });
  });

  saveAsBtn.addEventListener('click', async () => {
    const rawContent = `Title: ${titleInput.value}\nCategory: ${categoryInput.value}\n\n${textarea.value}`;
    const targetExportPath = await window.electronAPI.saveAs(rawContent);
    if (targetExportPath) {
      saveStatus.textContent = `Successfully exported directly to external node path: ${targetExportPath}`;
    }
  });

  openFileBtn.addEventListener('click', async () => {
    const fileData = await window.electronAPI.openFile();
    if (fileData) {
      if (hasUnsavedChanges()) {
        const discardAllowed = await window.electronAPI.confirmNewNote();
        if (!discardAllowed) return;
      }
      activeNoteId = 'note_' + Date.now();
      titleInput.value = "Imported: " + fileData.filePath.split(/[\\/]/).pop();
      categoryInput.value = "External Drive File";
      textarea.value = fileData.content;
      updateSaveAnchors();
      updateWordCount();
      saveStatus.textContent = `Loaded file: ${fileData.filePath}`;
      await saveCurrentNoteState();
    }
  });

  newNoteBtn.addEventListener('click', async () => {
    if (hasUnsavedChanges()) {
      const discardAllowed = await window.electronAPI.confirmNewNote();
      if (!discardAllowed) return;
    }
    initBlankNote();
  });

  pinBtn.addEventListener('click', async () => {
    const index = notes.findIndex(n => n.id === activeNoteId);
    if (index !== -1) {
      notes[index].pinned = !notes[index].pinned;
      sortNotes();
      await window.electronAPI.saveNotes(notes);
      renderNoteList(searchInput.value);
    }
  });

  searchInput.addEventListener('input', () => {
    renderNoteList(searchInput.value);
  });

  fontIncBtn.addEventListener('click', () => adjustFontSize(2));
  fontDecBtn.addEventListener('click', () => adjustFontSize(-2));

  async function adjustFontSize(delta) {
    let targetSize = appSettings.fontSize + delta;
    appSettings.fontSize = Math.min(102, Math.max(10, targetSize));
    
    textarea.style.fontSize = `${appSettings.fontSize}px`;
    await window.electronAPI.saveSettings(appSettings);
  }

  darkModeToggle.addEventListener('click', async () => {
    appSettings.darkMode = !appSettings.darkMode;
    applySettingsUI();
    await window.electronAPI.saveSettings(appSettings);
  });

  function applySettingsUI() {
    textarea.style.fontSize = `${appSettings.fontSize}px`;
    if (appSettings.darkMode) {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
  }

  window.electronAPI.onMenuNewNote(() => { initBlankNote(); });
  window.electronAPI.onMenuOpenFile(async () => { openFileBtn.click(); });
  window.electronAPI.onMenuSave(async () => { saveBtn.click(); });
  window.electronAPI.onMenuSaveAs(async () => { saveAsBtn.click(); });
});