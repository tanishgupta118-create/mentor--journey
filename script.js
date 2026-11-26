/**
 * The Other Side of the Journey – My Buddy Mentor Diary
 * Interactive Chapter Navigation, Editable Reflections, Polaroid Upload & Local Persistence
 */
(function () {
  'use strict';

  const TOTAL_CHAPTERS = 6;
  const STORAGE_KEYS = {
    TEXTS: 'buddyDiary_texts_v2',
    PHOTOS: 'buddyDiary_photos_v1',
    CHAPTER: 'buddyDiary_activeChapter_v1',
    HINTS: 'buddyDiary_showHints_v1'
  };

  // DOM References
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

  const editableElements = Array.from(document.querySelectorAll('[data-editable-id]'));
  const photoSlots = Array.from(document.querySelectorAll('.polaroid-photo-slot[data-photo-id]'));

  let currentChapter = 1;
  let activePhotoSlotId = null;
  let saveTimer = null;

  // Store initial HTML defaults for clean Reset without losing starter prompts
  const defaultTextMap = {};
  editableElements.forEach((el) => {
    defaultTextMap[el.dataset.editableId] = el.innerText;
  });

  /* ========================================================================
     Safe localStorage Helpers
     ======================================================================== */

  function readJsonStorage(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function writeJsonStorage(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
        updateSaveStatus('Storage full — try smaller photos', true);
        window.alert(
          'Browser storage is full. Please remove an older photo or use a smaller image file.'
        );
      } else {
        updateSaveStatus('Could not save locally', true);
      }
      return false;
    }
  }

  function updateSaveStatus(message, isWarning) {
    if (!saveStatus || !saveText) return;
    saveText.textContent = message;
    saveStatus.classList.toggle('is-saving', Boolean(isWarning));
  }

  /* ========================================================================
     Chapter Navigation & Progress
     ======================================================================== */

  function padTwo(num) {
    return num < 10 ? '0' + num : String(num);
  }

  function goToChapter(chapterNum, options) {
    const opts = options || {};
    const target = Math.max(1, Math.min(TOTAL_CHAPTERS, Number(chapterNum) || 1));
    currentChapter = target;

    chapterTabs.forEach((tab) => {
      const tabChapter = Number(tab.dataset.chapter);
      const isSelected = tabChapter === target;
      tab.classList.toggle('is-active', isSelected);
      tab.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    });

    chapterPages.forEach((page) => {
      const pageChapter = Number(page.dataset.chapterPage);
      const isActive = pageChapter === target;
      page.classList.toggle('is-active', isActive);
    });

    // Update progress ribbon & footer buttons
    const percent = (target / TOTAL_CHAPTERS) * 100;
    if (progressFill) progressFill.style.width = percent + '%';
    if (progressBar) progressBar.setAttribute('aria-valuenow', String(target));
    if (progressChapterLabel) {
      progressChapterLabel.textContent = 'Chapter ' + padTwo(target) + ' of ' + padTwo(TOTAL_CHAPTERS);
    }
    if (progressPercentLabel) {
      progressPercentLabel.textContent = 'Page ' + target + ' / ' + TOTAL_CHAPTERS;
    }
    if (footerPageStatus) {
      footerPageStatus.textContent = 'Chapter ' + target + ' of ' + TOTAL_CHAPTERS;
    }

    if (prevBtn) prevBtn.disabled = target <= 1;
    if (nextBtn) nextBtn.disabled = target >= TOTAL_CHAPTERS;

    try {
      window.localStorage.setItem(STORAGE_KEYS.CHAPTER, String(target));
    } catch (err) {
      // Ignore storage error for active tab
    }

    if (opts.scroll !== false) {
      const bookEl = document.getElementById('journalBook');
      if (bookEl && typeof bookEl.scrollIntoView === 'function') {
        const rect = bookEl.getBoundingClientRect();
        if (rect.top < 0 || rect.top > window.innerHeight * 0.6) {
          bookEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
  }

  function initNavigation() {
    chapterTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        goToChapter(tab.dataset.chapter);
      });
    });

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (currentChapter > 1) goToChapter(currentChapter - 1);
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (currentChapter < TOTAL_CHAPTERS) goToChapter(currentChapter + 1);
      });
    }

    // Keyboard navigation when not typing inside an editable field
    document.addEventListener('keydown', (event) => {
      const activeEl = document.activeElement;
      const isEditing =
        activeEl &&
        (activeEl.isContentEditable ||
          activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA');
      if (isEditing) return;

      if (event.key === 'ArrowRight' && currentChapter < TOTAL_CHAPTERS) {
        goToChapter(currentChapter + 1);
      } else if (event.key === 'ArrowLeft' && currentChapter > 1) {
        goToChapter(currentChapter - 1);
      }
    });

    // Determine initial chapter from URL hash or saved state
    let initialChapter = 1;
    const hashMatch = window.location.hash.match(/^#chapter-(\d+)$/);
    if (hashMatch) {
      initialChapter = Number(hashMatch[1]);
    } else {
      try {
        const savedChapter = Number(window.localStorage.getItem(STORAGE_KEYS.CHAPTER));
        if (savedChapter >= 1 && savedChapter <= TOTAL_CHAPTERS) {
          initialChapter = savedChapter;
        }
      } catch (err) {
        initialChapter = 1;
      }
    }

    goToChapter(initialChapter, { scroll: false });
  }

  /* ========================================================================
     Editable Text Persistence
     ======================================================================== */

  function sanitizeEmptyEditable(el) {
    // Browsers often leave a trailing <br> when clearing contenteditable;
    // clearing it allows CSS :empty::before placeholder text to reappear.
    if (el.innerText.trim() === '') {
      el.innerHTML = '';
    }
  }

  const LEGACY_DEFAULTS = {
    'ch2-date': 'Buddy Profile · Click to add date',
    'ch2-caption': 'My Buddy — Click to add caption'
  };

  function saveAllTexts() {
    const savedTexts = {};
    editableElements.forEach((el) => {
      const id = el.dataset.editableId;
      const value = el.innerText.replace(/\r\n/g, '\n');
      const normalized = value.trim() === '' ? '' : value;
      const def = (defaultTextMap[id] || '').replace(/\r\n/g, '\n');
      if (normalized !== def) {
        savedTexts[id] = normalized;
      }
    });

    if (writeJsonStorage(STORAGE_KEYS.TEXTS, savedTexts)) {
      updateSaveStatus('All changes saved locally', false);
    }
  }

  function restoreSavedTexts() {
    const savedTexts = readJsonStorage(STORAGE_KEYS.TEXTS, {});
    editableElements.forEach((el) => {
      const id = el.dataset.editableId;
      if (Object.prototype.hasOwnProperty.call(savedTexts, id)) {
        const val = savedTexts[id];
        if (LEGACY_DEFAULTS[id] && val === LEGACY_DEFAULTS[id]) {
          return;
        }
        if (!val || val.trim() === '') {
          el.innerHTML = '';
        } else {
          el.innerText = val;
        }
      }
    });
  }

  function initTextEditing() {
    restoreSavedTexts();

    editableElements.forEach((el) => {
      const isInline = el.classList.contains('editable-inline');

      el.addEventListener('input', () => {
        updateSaveStatus('Saving...', true);
        window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(saveAllTexts, 350);
      });

      el.addEventListener('blur', () => {
        sanitizeEmptyEditable(el);
        window.clearTimeout(saveTimer);
        saveAllTexts();
      });

      // Keep single-line inline fields (dates, captions, titles) tidy on Enter
      if (isInline) {
        el.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            el.blur();
          }
        });
      }
    });
  }

  /* ========================================================================
     Polaroid Photo Upload, Compression & Persistence
     ======================================================================== */

  function renderPhotoSlot(slotEl, dataUrl) {
    const img = slotEl.querySelector('.polaroid-img');
    const placeholder = slotEl.querySelector('.photo-placeholder');
    const removeBtn = slotEl.querySelector('.remove-photo-btn');

    if (dataUrl) {
      img.src = dataUrl;
      img.hidden = false;
      if (placeholder) placeholder.hidden = true;
      if (removeBtn) removeBtn.hidden = false;
      slotEl.classList.add('has-photo');
    } else {
      img.removeAttribute('src');
      img.hidden = true;
      if (placeholder) placeholder.hidden = false;
      if (removeBtn) removeBtn.hidden = true;
      slotEl.classList.remove('has-photo');
    }
  }

  function restoreSavedPhotos() {
    const savedPhotos = readJsonStorage(STORAGE_KEYS.PHOTOS, {});
    photoSlots.forEach((slot) => {
      const photoId = slot.dataset.photoId;
      renderPhotoSlot(slot, savedPhotos[photoId] || null);
    });
  }

  function compressImageFile(file, maxDimension, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const rawDataUrl = reader.result;
        const img = new Image();
        img.onerror = () => resolve(rawDataUrl);
        img.onload = () => {
          const width = img.naturalWidth || img.width;
          const height = img.naturalHeight || img.height;
          if (!width || !height) {
            resolve(rawDataUrl);
            return;
          }

          let targetWidth = width;
          let targetHeight = height;
          if (width > maxDimension || height > maxDimension) {
            if (width >= height) {
              targetWidth = maxDimension;
              targetHeight = Math.round((height / width) * maxDimension);
            } else {
              targetHeight = maxDimension;
              targetWidth = Math.round((width / height) * maxDimension);
            }
          }

          try {
            const canvas = document.createElement('canvas');
            canvas.width = targetWidth;
            canvas.height = targetHeight;
            const ctx = canvas.getContext('2d');
            // Paint warm cream background behind transparent PNGs
            ctx.fillStyle = '#fbf6eb';
            ctx.fillRect(0, 0, targetWidth, targetHeight);
            ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
            const compressed = canvas.toDataURL('image/jpeg', quality);
            resolve(compressed);
          } catch (err) {
            resolve(rawDataUrl);
          }
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function savePhoto(photoId, dataUrl) {
    const savedPhotos = readJsonStorage(STORAGE_KEYS.PHOTOS, {});
    if (dataUrl) {
      savedPhotos[photoId] = dataUrl;
    } else {
      delete savedPhotos[photoId];
    }

    if (writeJsonStorage(STORAGE_KEYS.PHOTOS, savedPhotos)) {
      updateSaveStatus(dataUrl ? 'Photo saved locally' : 'Photo removed', false);
      return true;
    }
    return false;
  }

  function initPhotoUploads() {
    restoreSavedPhotos();

    photoSlots.forEach((slot) => {
      const photoId = slot.dataset.photoId;
      const uploadBtn = slot.querySelector('.upload-photo-btn');
      const removeBtn = slot.querySelector('.remove-photo-btn');

      const triggerPicker = (event) => {
        event.stopPropagation();
        activePhotoSlotId = photoId;
        if (photoFileInput) {
          photoFileInput.value = '';
          photoFileInput.click();
        }
      };

      slot.addEventListener('click', (event) => {
        if (event.target.closest('.remove-photo-btn')) return;
        triggerPicker(event);
      });

      if (uploadBtn) {
        uploadBtn.addEventListener('click', triggerPicker);
      }

      if (removeBtn) {
        removeBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          renderPhotoSlot(slot, null);
          savePhoto(photoId, null);
        });
      }
    });

    if (photoFileInput) {
      photoFileInput.addEventListener('change', async () => {
        const file = photoFileInput.files && photoFileInput.files[0];
        if (!file || !activePhotoSlotId) return;

        if (!file.type.startsWith('image/')) {
          window.alert('Please choose an image file (JPG, PNG, WebP, etc.).');
          return;
        }

        updateSaveStatus('Processing photo...', true);
        try {
          const compressedUrl = await compressImageFile(file, 1100, 0.82);
          const targetSlot = photoSlots.find(
            (s) => s.dataset.photoId === activePhotoSlotId
          );
          if (targetSlot && savePhoto(activePhotoSlotId, compressedUrl)) {
            renderPhotoSlot(targetSlot, compressedUrl);
          }
        } catch (err) {
          updateSaveStatus('Could not load image', true);
        } finally {
          activePhotoSlotId = null;
        }
      });
    }
  }

  /* ========================================================================
     Toolbar Actions (Highlight Editable, Print / PDF, Reset)
     ======================================================================== */

  function initToolbar() {
    // Manual Save Changes button. Text is saved here; photos are persisted
    // immediately when selected, replaced, or removed.
    if (saveChangesBtn) {
      saveChangesBtn.addEventListener('click', () => {
        window.clearTimeout(saveTimer);
        saveAllTexts();
        const savedAt = new Date().toLocaleString();
        updateSaveStatus('All your changes have been saved! · Last saved: ' + savedAt, false);
      });
    }

    // Highlight Editable toggle
    if (toggleEditHintBtn) {
      let showHints = false;
      try {
        showHints = window.localStorage.getItem(STORAGE_KEYS.HINTS) === 'true';
      } catch (err) {
        showHints = false;
      }

      const applyHintState = (active) => {
        document.body.classList.toggle('show-edit-hints', active);
        toggleEditHintBtn.classList.toggle('is-active', active);
        toggleEditHintBtn.textContent = active ? 'Hide Edit Outlines' : 'Highlight Editable';
      };

      applyHintState(showHints);

      toggleEditHintBtn.addEventListener('click', () => {
        showHints = !showHints;
        applyHintState(showHints);
        try {
          window.localStorage.setItem(STORAGE_KEYS.HINTS, String(showHints));
        } catch (err) {
          // Ignore storage error
        }
      });
    }

    // Print / Save as PDF
    if (printJournalBtn) {
      printJournalBtn.addEventListener('click', () => {
        saveAllTexts();
        window.print();
      });
    }

    // Reset Diary
    if (resetDiaryBtn) {
      resetDiaryBtn.addEventListener('click', () => {
        const confirmed = window.confirm(
          'Reset all your written entries, captions, and uploaded photos back to the original empty diary template?'
        );
        if (!confirmed) return;

        try {
          window.localStorage.removeItem(STORAGE_KEYS.TEXTS);
          window.localStorage.removeItem(STORAGE_KEYS.PHOTOS);
        } catch (err) {
          // Ignore
        }

        editableElements.forEach((el) => {
          const def = defaultTextMap[el.dataset.editableId] || '';
          if (def.trim() === '') {
            el.innerHTML = '';
          } else {
            el.innerText = def;
          }
        });

        photoSlots.forEach((slot) => renderPhotoSlot(slot, null));
        updateSaveStatus('Diary reset to defaults', false);
      });
    }
  }

  /* ========================================================================
     Initialize Application
     ======================================================================== */

  initNavigation();
  initTextEditing();
  initPhotoUploads();
  initToolbar();
})();