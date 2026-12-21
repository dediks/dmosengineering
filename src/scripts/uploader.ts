/**
 * Admin file uploader (XHR). UX invariants:
 * - Deterministic `%` progress bar while bytes are being sent (known total).
 * - Indeterminate linear activity bar while the server validates/optimizes (never both at once).
 * - No spinner, no alert()/confirm(), no innerHTML; status text is written via `textContent`.
 * - The CSRF token travels in the `X-CSRF-Token` header; nothing is stored in Web Storage.
 */

type StatusTone = 'info' | 'success' | 'error';

function query<T extends Element>(root: ParentNode, selector: string): T | null {
  return root.querySelector<T>(selector);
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

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const fileInput = query<HTMLInputElement>(form, 'input[type="file"]');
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
        window.setTimeout(() => window.location.reload(), 900);
      } else {
        setProgress(form, 0, 'error');
        setStatus(form, parseError(xhr), 'error');
      }
    });

    xhr.addEventListener('error', () => {
      showProcessing(form, false);
      finish();
      setProgress(form, 0, 'error');
      setStatus(form, 'Network error. The upload was not completed.', 'error');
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
