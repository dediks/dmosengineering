export type UploadErrorCode =
  | 'FILE_REQUIRED'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_TYPE'
  | 'CONTENT_MISMATCH'
  | 'INVALID_IMAGE'
  | 'INVALID_ARCHIVE'
  | 'INVALID_FIELD'
  | 'NOT_FOUND';

const STATUS_BY_CODE: Record<UploadErrorCode, number> = {
  FILE_REQUIRED: 400,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_TYPE: 415,
  CONTENT_MISMATCH: 415,
  INVALID_IMAGE: 422,
  INVALID_ARCHIVE: 422,
  INVALID_FIELD: 400,
  NOT_FOUND: 404,
};

/** Client-safe error: `message` is always generic and never echoes file content or paths. */
export class UploadError extends Error {
  readonly code: UploadErrorCode;
  readonly status: number;

  constructor(code: UploadErrorCode, message: string) {
    super(message);
    this.name = 'UploadError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }
}
