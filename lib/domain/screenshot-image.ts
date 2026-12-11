export type ImageType = "image/png" | "image/jpeg" | "image/webp";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((value, i) => bytes[offset + i] === value);
}

/**
 * The type comes from the file's own bytes. File.type and the file name are chosen by the
 * browser, so they are never used.
 */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, PNG)) return "image/png";
  if (startsWith(bytes, JPEG)) return "image/jpeg";
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8)) return "image/webp";
  return null;
}

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** Checked from File.size so an oversized upload is never read into memory. Null means fine. */
export function checkImageSize(size: number): string | null {
  if (size <= 0) return "Choose a screenshot.";
  if (size > MAX_IMAGE_BYTES) return "The screenshot is too large: the limit is 3 MB.";
  return null;
}
