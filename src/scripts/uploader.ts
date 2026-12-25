/**
 * Admin drag-and-drop file uploader (XHR).
 * UX & Security Invariants:
 * - Dropping or selecting a file ONLY stages & previews it locally — NEVER auto-uploads.
 * - Local image preview uses `FileReader.readAsDataURL()` strictly for allow-listed raster
 *   MIME types (`image/png`, `image/jpeg`, `image/webp`) within the size limit so it works
 *   under strict CSP (`img-src 'self' data:`) without adding `blob:` or rendering SVGs.
 * - Deterministic `%` progress bar while bytes are being sent (known total).
 * - Indeterminate linear activity bar while the server validates/optimizes (never both at once).
 * - Zero spinners, zero `alert()`/`confirm()`, zero `innerHTML`; status written via `textContent`.
 * - CSRF token travels in `X-CSRF-Token` header; nothing is stored in Web Storage.
 */

import { pushAdminToast } from './admin-toasts';

type StatusTone = 'info' | 'success' | 'error';

const ALLOWED_PREVIEW_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;

function query<T extends Element>(root: ParentNode, selector: string): T | null {
  return root.querySelector<T>(selector);
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function setStatus(form: HTMLFormElement, message: string, tone: StatusTone): void {
  const status = query<HTMLElement>(form, '[data-upload-status]');
  if (!status) return;
  status.textContent = message;
  status.dataset.tone = tone;
}

function setProgress(form: HTMLFormElement, percent: number, state: string): void {
  const wrapper = query<HTMLElement>(form, '[data-upload-progress]');
  if (!wrapper) return;
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  wrapper.hidden = false;
  const track = query<HTMLElement>(wrapper, '[data-progress-track]');
  if (track) track.dataset.progressState = state;
  const bar = query<HTMLProgressElement>(wrapper, 'progress');
  if (bar) {
    bar.value = clamped;
    bar.setAttribute('aria-valuenow', String(clamped));
    bar.textContent = `${clamped}%`;
  }
  const label = query<HTMLElement>(wrapper, '[data-progress-percent]');
  if (label) label.textContent = `${clamped}%`;
}

function showProcessing(form: HTMLFormElement, visible: boolean): void {
  const processing = query<HTMLElement>(form, '[data-upload-processing]');
  if (processing) processing.hidden = !visible;
  const progress = query<HTMLElement>(form, '[data-upload-progress]');
  if (progress && visible) progress.hidden = true;
}

function parseError(xhr: XMLHttpRequest): string {
  try {
    const parsed = JSON.parse(xhr.responseText) as { error?: { message?: unknown } };
    const message = parsed.error?.message;
    if (typeof message === 'string' && message.length > 0 && message.length < 200) return message;
  } catch {
    // Non-JSON error bodies fall through to the generic message.
  }
  return 'Upload failed. Please try again.';
}

function bindForm(form: HTMLFormElement): void {
  if (form.dataset.uploadBound === 'true') return;
  form.dataset.uploadBound = 'true';

  const fileInput = query<HTMLInputElement>(form, 'input[type="file"]');
  const dropzone = query<HTMLElement>(form, '[data-upload-dropzone="true"]');
  const previewBox = query<HTMLElement>(form, '[data-upload-preview="true"]');
  const previewImg = query<HTMLImageElement>(form, '[data-upload-preview-img="true"]');
  const previewBadge = query<HTMLElement>(form, '[data-upload-preview-badge="true"]');
  const previewName = query<HTMLElement>(form, '[data-upload-preview-name="true"]');
  const previewMeta = query<HTMLElement>(form, '[data-upload-preview-meta="true"]');
  const clearBtn = query<HTMLButtonElement>(form, '[data-upload-clear="true"]');

  let previewSeq = 0;
  let stagedFileSizeLabel = '';

  const showFallbackBadge = (ext: string): void => {
    if (previewImg) {
      previewImg.hidden = true;
      previewImg.removeAttribute('src');
    }
    if (previewBadge) {
      previewBadge.textContent = ext.slice(0, 5);
      previewBadge.hidden = false;
    }
  };

  previewImg?.addEventListener('load', () => {
    if (previewMeta && previewImg.naturalWidth > 0 && previewImg.naturalHeight > 0) {
      previewMeta.textContent = `${previewImg.naturalWidth} × ${previewImg.naturalHeight} px · ${stagedFileSizeLabel} · Ready — click upload to send`;
    }
  });

  previewImg?.addEventListener('error', () => {
    const ext = previewBadge?.textContent?.trim() || 'IMG';
    showFallbackBadge(ext);
  });

  const renderStagedPreview = (file: File | null): void => {
    const currentSeq = ++previewSeq;
    if (!previewBox) return;

    if (!file) {
      stagedFileSizeLabel = '';
      previewBox.hidden = true;
      showFallbackBadge('FILE');
      return;
    }

    stagedFileSizeLabel = formatFileSize(file.size);
    previewBox.hidden = false;
    if (previewName) previewName.textContent = file.name;
    const ext = file.name.includes('.') ? file.name.split('.').pop()?.toUpperCase() ?? 'FILE' : 'FILE';
    if (previewMeta) {
      previewMeta.textContent = `${stagedFileSizeLabel} · Ready — click upload to send`;
    }

    const maxBytes = Number(form.dataset.maxBytes ?? '0');
    const withinLimit = maxBytes <= 0 || file.size <= maxBytes;
    const canPreviewRaster =
      form.dataset.uploadKind === 'media' &&
      ALLOWED_PREVIEW_MIMES.has(file.type.toLowerCase()) &&
      file.size > 0 &&
      withinLimit;

    showFallbackBadge(ext);

    if (canPreviewRaster && previewImg && typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        if (currentSeq !== previewSeq) return;
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (!SAFE_IMAGE_DATA_URL_RE.test(result)) return;
        previewImg.src = result;
        previewImg.alt = file.name;
        previewImg.hidden = false;
        if (previewBadge) previewBadge.hidden = true;
      });
      reader.readAsDataURL(file);
    }

    if (!withinLimit) {
      setStatus(form, 'This file exceeds the maximum allowed size.', 'error');
    } else {
      setStatus(form, '', 'info');
    }
  };

  fileInput?.addEventListener('change', () => {
    renderStagedPreview(fileInput.files?.[0] ?? null);
  });

  clearBtn?.addEventListener('click', () => {
    if (fileInput) fileInput.value = '';
    renderStagedPreview(null);
    setStatus(form, '', 'info');
  });

  if (dropzone && fileInput) {
    const setDragActive = (active: boolean): void => {
      dropzone.dataset.dragActive = active ? 'true' : 'false';
    };

    dropzone.addEventListener('dragenter', (event) => {
      event.preventDefault();
      setDragActive(true);
    });

    dropzone.addEventListener('dragover', (event) => {
      event.preventDefault();
      setDragActive(true);
    });

    dropzone.addEventListener('dragleave', (event) => {
      if (event.relatedTarget instanceof Node && dropzone.contains(event.relatedTarget)) return;
      setDragActive(false);
    });

    dropzone.addEventListener('drop', (event) => {
      event.preventDefault();
      setDragActive(false);
      const droppedFile = event.dataTransfer?.files?.[0];
      if (!droppedFile) return;

      // Stage file into the native `<input type="file">` without triggering an automatic upload.
      if (typeof DataTransfer !== 'undefined') {
        const dt = new DataTransfer();
        dt.items.add(droppedFile);
        fileInput.files = dt.files;
      }
      renderStagedPreview(droppedFile);
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const file = fileInput?.files?.[0];
    if (!file) {
      setStatus(form, 'Select a file first.', 'error');
      return;
    }
    const maxBytes = Number(form.dataset.maxBytes ?? '0');
    if (maxBytes > 0 && file.size > maxBytes) {
      setStatus(form, 'This file exceeds the maximum allowed size.', 'error');
      return;
    }

    const csrfInput = query<HTMLInputElement>(form, 'input[name="csrf_token"]');
    const submit = query<HTMLButtonElement>(form, 'button[type="submit"]');
    const xhr = new XMLHttpRequest();
    xhr.open('POST', form.dataset.uploadEndpoint ?? '/api/admin/upload');
    xhr.setRequestHeader('X-CSRF-Token', csrfInput?.value ?? '');
    xhr.setRequestHeader('Accept', 'application/json');

    const finish = (): void => {
      if (submit) submit.disabled = false;
    };

    xhr.upload.addEventListener('progress', (progressEvent) => {
      if (!progressEvent.lengthComputable) return;
      const percent = (progressEvent.loaded / progressEvent.total) * 100;
      setProgress(form, percent, 'uploading');
      setStatus(form, `Uploading… ${Math.round(percent)}%`, 'info');
    });

    xhr.upload.addEventListener('load', () => {
      setProgress(form, 100, 'complete');
      showProcessing(form, true);
      setStatus(form, 'Upload received. Validating and processing on the server…', 'info');
    });

    xhr.addEventListener('load', () => {
      showProcessing(form, false);
      finish();
      if (xhr.status === 201) {
        setProgress(form, 100, 'complete');
        setStatus(form, 'Upload complete. Refreshing the list…', 'success');
        pushAdminToast({ tone: 'success', message: 'Upload complete. Refreshing list…' });
        window.setTimeout(() => window.location.reload(), 900);
      } else {
        const message = parseError(xhr);
        setProgress(form, 0, 'error');
        setStatus(form, message, 'error');
        pushAdminToast({ tone: 'error', message });
      }
    });

    xhr.addEventListener('error', () => {
      showProcessing(form, false);
      finish();
      setProgress(form, 0, 'error');
      const message = 'Network error. The upload was not completed.';
      setStatus(form, message, 'error');
      pushAdminToast({ tone: 'error', message });
    });

    if (submit) submit.disabled = true;
    setProgress(form, 0, 'uploading');
    setStatus(form, 'Uploading… 0%', 'info');
    xhr.send(new FormData(form));
  });
}

export function initUploadForms(): void {
  document.querySelectorAll<HTMLFormElement>('form[data-upload-form]').forEach(bindForm);
}

if (typeof document !== 'undefined') {
  initUploadForms();
}
