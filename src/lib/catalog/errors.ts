export type CatalogErrorCode =
  | 'VALIDATION'
  | 'DUPLICATE'
  | 'NOT_FOUND'
  | 'IN_USE'
  | 'INVALID_REFERENCE'
  | 'STATUS_REVIEW_REQUIRED';

/** Client-safe domain error. `fieldErrors` maps form field paths to short messages. */
export class CatalogError extends Error {
  readonly code: CatalogErrorCode;
  readonly fieldErrors: Readonly<Record<string, string>>;

  constructor(code: CatalogErrorCode, message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = 'CatalogError';
    this.code = code;
    this.fieldErrors = fieldErrors;
  }

  get status(): number {
    switch (this.code) {
      case 'NOT_FOUND':
        return 404;
      case 'DUPLICATE':
      case 'IN_USE':
      case 'STATUS_REVIEW_REQUIRED':
        return 409;
      default:
        return 422;
    }
  }
}
