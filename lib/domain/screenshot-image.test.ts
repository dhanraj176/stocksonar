import { describe, expect, it } from "vitest";
import { checkImageSize, detectImageType, MAX_IMAGE_BYTES } from "./screenshot-image";

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));

describe("detectImageType", () => {
  it("accepts PNG, JPEG and WebP by their magic bytes", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0);
    const jpeg = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10);
    const webp = bytes(...ascii("RIFF"), 0x24, 0, 0, 0, ...ascii("WEBP"), ...ascii("VP8 "));

    expect(detectImageType(png)).toBe("image/png");
    expect(detectImageType(jpeg)).toBe("image/jpeg");
    expect(detectImageType(webp)).toBe("image/webp");
  });

  it("rejects GIF, SVG, PDF and any other bytes, whatever the file name says", () => {
    const gif = bytes(...ascii("GIF89a"), 1, 0);
    const svg = bytes(...ascii("<svg xmlns="));
    const pdf = bytes(...ascii("%PDF-1.7"));
    const namedPng = bytes(...ascii("not really a png.png"));
    const riffNotWebp = bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WAVE"));

    for (const body of [gif, svg, pdf, namedPng, riffNotWebp, bytes()]) {
      expect(detectImageType(body)).toBeNull();
    }
  });
});

describe("checkImageSize", () => {
  it("accepts up to 3 MiB", () => {
    expect(checkImageSize(1)).toBeNull();
    expect(checkImageSize(MAX_IMAGE_BYTES)).toBeNull();
    expect(MAX_IMAGE_BYTES).toBe(3 * 1024 * 1024);
  });

  it("rejects an empty file and one over 3 MiB", () => {
    expect(checkImageSize(0)).toBe("Choose a screenshot.");
    expect(checkImageSize(MAX_IMAGE_BYTES + 1)).toBe("The screenshot is too large: the limit is 3 MB.");
  });
});
