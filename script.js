/**
 * The Other Side of the Journey – My Buddy Mentor Diary
 * Supabase-backed shared diary: public read-only, authenticated admin editing.
 */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://zedohroupkpekpzfacfc.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_c0E6jZeZpS4Mhkkaz4P2QA_EYihfQ79';
  const BUCKET = 'diary-photos';
  const TOTAL_CHAPTERS = 6;
  const STORAGE_KEYS = {
    CHAPTER: 'buddyDiary_activeChapter_v1',
    HINTS: 'buddyDiary_showHints_v1'
  };

  const chapterTabs = Array.from(document.querySelectorAll('.chapter-tab'));
  const chapterPages = Array.from(document.querySelectorAll('.journal-page'));
  const prevBtn = document.getElementById('prevChapterBtn');
  const nextBtn = document.getElementById('nextChapterBtn');
  const progressChapterLabel = document.getElementById('progressChapterLabel');
  const progressPercentLabel = document.getElementById('progressPercentLabel');
  const footerPageStatus = document.getElementById('footerPageStatus');
  const progressBar = document.getElementById('progressBar');
  const progressFill = document.getElementById('progressFill');
  const saveStatus = document.getElementById('saveStatus');
  const saveText = saveStatus ? saveStatus.querySelector('.save-text') : null;
  const saveChangesBtn = document.getElementById('saveChangesBtn');
  const toggleEditHintBtn = document.getElementById('toggleEditHintBtn');
  const printJournalBtn = document.getElementById('printJournalBtn');
  const resetDiaryBtn = document.getElementById('resetDiaryBtn');
  const photoFileInput = document.getElementById('photoFileInput');
  const adminLoginBtn = document.getElementById('adminLoginBtn');
  const adminLogoutBtn = document.getElementById('adminLogoutBtn');
  const editableElements = Array.from(document.querySelectorAll('[data-editable-id]'));
  const photoSlots = Array.from(document.querySelectorAll('.polaroid-photo-slot[data-photo-id]'));

  const defaultTextMap = {};
  editableElements.forEach(el => { defaultTextMap[el.dataset.editableId] = el.innerText; });

  let currentChapter = 1;
  let activePhotoSlotId = null;
  let isAdmin = false;
  let supabase = null;
  let cloudPhotos = {};
  let saveInProgress = false;

  function status(message, warning) {
    if (saveText) saveText.textContent = message;
    if (saveStatus) saveStatus.classList.toggle('is-saving', !!warning);
  }

  function setAdminMode(enabled) {
    isAdmin = !!enabled;
    editableElements.forEach(el => {
      el.contentEditable = isAdmin ? 'true' : 'false';
      el.classList.toggle('is-admin-editable', isAdmin);
    });
    document.querySelectorAll('.photo-actions').forEach(el => {
      el.hidden = !isAdmin;
    });
    if (saveChangesBtn) saveChangesBtn.hidden = !isAdmin;
    if (toggleEditHintBtn) toggleEditHintBtn.hidden = !isAdmin;
    if (resetDiaryBtn) resetDiaryBtn.hidden = !isAdmin;
    if (adminLoginBtn) adminLoginBtn.hidden = isAdmin;
    if (adminLogoutBtn) adminLogoutBtn.hidden = !isAdmin;
    status(isAdmin ? 'Admin mode — edits can be saved to the cloud' : 'Public view — sign in to edit', false);
  }

  function padTwo(num) { return num < 10 ? '0' + num : String(num); }

  function goToChapter(chapterNum, options) {
    const opts = options || {};
    const target = Math.max(1, Math.min(TOTAL_CHAPTERS, Number(chapterNum) || 1));
    currentChapter = target;
    chapterTabs.forEach(tab => {
      const selected = Number(tab.dataset.chapter) === target;
      tab.classList.toggle('is-active', selected);
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    chapterPages.forEach(page => page.classList.toggle('is-active', Number(page.dataset.chapterPage) === target));
    const percent = target / TOTAL_CHAPTERS * 100;
    if (progressFill) progressFill.style.width = percent + '%';
    if (progressBar) progressBar.setAttribute('aria-valuenow', String(target));
    if (progressChapterLabel) progressChapterLabel.textContent = 'Chapter ' + padTwo(target) + ' of ' + padTwo(TOTAL_CHAPTERS);
    if (progressPercentLabel) progressPercentLabel.textContent = 'Page ' + target + ' / ' + TOTAL_CHAPTERS;
    if (footerPageStatus) footerPageStatus.textContent = 'Chapter ' + target + ' of ' + TOTAL_CHAPTERS;
    if (prevBtn) prevBtn.disabled = target <= 1;
    if (nextBtn) nextBtn.disabled = target >= TOTAL_CHAPTERS;
    try { localStorage.setItem(STORAGE_KEYS.CHAPTER, String(target)); } catch (_) {}
    if (opts.scroll !== false) {
      const book = document.getElementById('journalBook');
      if (book && book.getBoundingClientRect().top < 0) book.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function initNavigation() {
    chapterTabs.forEach(tab => tab.addEventListener('click', () => goToChapter(tab.dataset.chapter)));
    if (prevBtn) prevBtn.addEventListener('click', () => goToChapter(currentChapter - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => goToChapter(currentChapter + 1));
    document.addEventListener('keydown', event => {
      const active = document.activeElement;
      if (active && (active.isContentEditable || ['INPUT', 'TEXTAREA'].includes(active.tagName))) return;
      if (event.key === 'ArrowRight' && currentChapter < TOTAL_CHAPTERS) goToChapter(currentChapter + 1);
      if (event.key === 'ArrowLeft' && currentChapter > 1) goToChapter(currentChapter - 1);
    });
    let initial = 1;
    const hash = location.hash.match(/^#chapter-(\d+)$/);
    if (hash) initial = Number(hash[1]);
    else {
      try {
        const saved = Number(localStorage.getItem(STORAGE_KEYS.CHAPTER));
        if (saved >= 1 && saved <= TOTAL_CHAPTERS) initial = saved;
      } catch (_) {}
    }
    goToChapter(initial, { scroll: false });
  }

  function renderPhotoSlot(slot, url) {
    const img = slot.querySelector('.polaroid-img');
    const placeholder = slot.querySelector('.photo-placeholder');
    const removeBtn = slot.querySelector('.remove-photo-btn');
    if (url) {
      img.src = url;
      img.hidden = false;
      if (placeholder) placeholder.hidden = true;
      if (removeBtn) removeBtn.hidden = !isAdmin;
      slot.classList.add('has-photo');
    } else {
      img.removeAttribute('src');
      img.hidden = true;
      if (placeholder) placeholder.hidden = false;
      if (removeBtn) removeBtn.hidden = true;
      slot.classList.remove('has-photo');
    }
  }

  function applyCloudContent(content) {
    const texts = content && content.texts && typeof content.texts === 'object' ? content.texts : {};
    cloudPhotos = content && content.photos && typeof content.photos === 'object' ? content.photos : {};
    editableElements.forEach(el => {
      const id = el.dataset.editableId;
      if (Object.prototype.hasOwnProperty.call(texts, id)) {
        const value = String(texts[id] ?? '');
        if (value.trim() === '') el.innerHTML = '';
        else el.innerText = value;
      }
    });
    photoSlots.forEach(slot => renderPhotoSlot(slot, cloudPhotos[slot.dataset.photoId] || null));
  }

  async function loadCloudDiary() {
    status('Loading shared diary…', true);
    const { data, error } = await supabase
      .from('diary_content')
      .select('content')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw error;
    if (data && data.content) {
      applyCloudContent(data.content);
      status('Shared diary loaded from cloud', false);
    } else {
      status('No cloud diary row found — existing page content shown', true);
    }
  }

  function collectTexts() {
    const texts = {};
    editableElements.forEach(el => {
      const value = el.innerText.replace(/\r\n/g, '\n');
      const normalized = value.trim() === '' ? '' : value;
      const original = (defaultTextMap[el.dataset.editableId] || '').replace(/\r\n/g, '\n');
      if (normalized !== original) texts[el.dataset.editableId] = normalized;
    });
    return texts;
  }

  async function saveCloudDiary() {
    if (!isAdmin || saveInProgress) return;
    saveInProgress = true;
    status('Saving changes to cloud…', true);
    try {
      const content = { texts: collectTexts(), photos: cloudPhotos };
      const { error } = await supabase.from('diary_content').upsert({
        id: 1,
        content,
        updated_at: new Date().toISOString()
      });
      if (error) throw error;
      status('All changes saved to the shared diary', false);
    } catch (error) {
      console.error('Cloud save failed:', error);
      status('Cloud save failed: ' + error.message, true);
      alert('Could not save to Supabase: ' + error.message);
    } finally {
      saveInProgress = false;
    }
  }

  async function login() {
    const email = prompt('Enter your Supabase admin email:');
    if (!email) return;
    const password = prompt('Enter your Supabase admin password:');
    if (!password) return;
    status('Signing in…', true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      status('Login failed', true);
      alert('Login failed: ' + error.message);
      return;
    }
    setAdminMode(true);
    await loadCloudDiary();
    status('Signed in — admin editing enabled', false);
  }

  async function logout() {
    const { error } = await supabase.auth.signOut();
    if (error) console.error(error);
    setAdminMode(false);
    status('Public view — sign in to edit', false);
  }

  async function uploadPhoto(photoId, file) {
    if (!isAdmin) return;
    if (!file || !file.type.startsWith('image/')) {
      alert('Please choose an image file.');
      return;
    }
    status('Uploading photograph…', true);
    try {
      const extension = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = 'diary/' + photoId + '-' + Date.now() + '.' + extension;
      const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
        upsert: false,
        contentType: file.type,
        cacheControl: '3600'
      });
      if (error) throw error;
      const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
      cloudPhotos[photoId] = data.publicUrl;
      const slot = photoSlots.find(s => s.dataset.photoId === photoId);
      if (slot) renderPhotoSlot(slot, data.publicUrl);
      await saveCloudDiary();
    } catch (error) {
      console.error(error);
      status('Photo upload failed', true);
      alert('Photo upload failed: ' + error.message);
    }
  }

  function initPhotoUploads() {
    photoSlots.forEach(slot => {
      const photoId = slot.dataset.photoId;
      const uploadBtn = slot.querySelector('.upload-photo-btn');
      const removeBtn = slot.querySelector('.remove-photo-btn');
      const choose = event => {
        if (!isAdmin) return;
        if (event) event.stopPropagation();
        activePhotoSlotId = photoId;
        if (photoFileInput) { photoFileInput.value = ''; photoFileInput.click(); }
      };
      slot.addEventListener('click', event => {
        if (!isAdmin || event.target.closest('.remove-photo-btn')) return;
        choose(event);
      });
      if (uploadBtn) uploadBtn.addEventListener('click', choose);
      if (removeBtn) removeBtn.addEventListener('click', async event => {
        event.stopPropagation();
        if (!isAdmin) return;
        delete cloudPhotos[photoId];
        renderPhotoSlot(slot, null);
        await saveCloudDiary();
      });
    });
    if (photoFileInput) photoFileInput.addEventListener('change', async () => {
      const file = photoFileInput.files && photoFileInput.files[0];
      if (file && activePhotoSlotId) await uploadPhoto(activePhotoSlotId, file);
      activePhotoSlotId = null;
    });
  }

  function initToolbar() {
    if (saveChangesBtn) saveChangesBtn.addEventListener('click', saveCloudDiary);
    if (adminLoginBtn) adminLoginBtn.addEventListener('click', login);
    if (adminLogoutBtn) adminLogoutBtn.addEventListener('click', logout);

    if (toggleEditHintBtn) {
      let hints = false;
      try { hints = localStorage.getItem(STORAGE_KEYS.HINTS) === 'true'; } catch (_) {}
      const apply = active => {
        document.body.classList.toggle('show-edit-hints', active);
        toggleEditHintBtn.classList.toggle('is-active', active);
        toggleEditHintBtn.textContent = active ? 'Hide Edit Outlines' : 'Highlight Editable';
      };
      apply(hints);
      toggleEditHintBtn.addEventListener('click', () => {
        if (!isAdmin) return;
        hints = !hints;
        apply(hints);
        try { localStorage.setItem(STORAGE_KEYS.HINTS, String(hints)); } catch (_) {}
      });
    }

    if (printJournalBtn) printJournalBtn.addEventListener('click', () => window.print());

    if (resetDiaryBtn) resetDiaryBtn.addEventListener('click', async () => {
      if (!isAdmin) return;
      if (!confirm('Reset all saved diary text and photo references for everyone? This cannot be undone.')) return;
      editableElements.forEach(el => {
        const def = defaultTextMap[el.dataset.editableId] || '';
        if (def.trim() === '') el.innerHTML = '';
        else el.innerText = def;
      });
      cloudPhotos = {};
      photoSlots.forEach(slot => renderPhotoSlot(slot, null));
      await saveCloudDiary();
    });
  }

  async function init() {
    initNavigation();
    initPhotoUploads();
    initToolbar();
    setAdminMode(false);

    if (!window.supabase || !window.supabase.createClient) {
      status('Could not load Supabase library — refresh the page', true);
      return;
    }
    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) console.warn(sessionError);
    if (sessionData && sessionData.session) setAdminMode(true);

    try {
      await loadCloudDiary();
    } catch (error) {
      console.error('Could not load shared diary:', error);
      status('Could not load cloud diary: ' + error.message, true);
    }

    supabase.auth.onAuthStateChange((_event, session) => {
      setAdminMode(!!session);
    });
  }

  init();
})();
