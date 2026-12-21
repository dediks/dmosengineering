import sharp from 'sharp';
import { UploadError } from './errors.ts';

// VPS safeguards (PRD §11.3): single libvips worker, no operation cache.
sharp.concurrency(1);
sharp.cache(false);

export const IMAGE_MAX_WIDTH = 1920;
export const IMAGE_WEBP_QUALITY = 82;
export const IMAGE_LIMIT_INPUT_PIXELS = 64_000_000;

export interface OptimizedImage {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
}

/**
 * Re-encodes an uploaded PNG/JPEG/WebP to WebP: applies EXIF orientation, then drops ALL metadata
 * (EXIF/GPS/ICC are not copied unless `withMetadata` is requested), caps width at 1920 px,
 * and reports final dimensions to prevent layout shift.
 */
export async function optimizeImageToWebp(input: Buffer): Promise<OptimizedImage> {
  try {
    const { data, info } = await sharp(input, {
      limitInputPixels: IMAGE_LIMIT_INPUT_PIXELS,
      failOn: 'error',
      animated: false,
    })
      .rotate()
      .resize({ width: IMAGE_MAX_WIDTH, withoutEnlargement: true, fit: 'inside' })
      .webp({ quality: IMAGE_WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });

    return { data, width: info.width, height: info.height, sizeBytes: data.byteLength };
  } catch {
    throw new UploadError('INVALID_IMAGE', 'The image is corrupted or exceeds the allowed dimensions.');
  }
}
