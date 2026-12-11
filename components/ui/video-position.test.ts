import { describe, expect, it, vi } from "vitest";
import { keepVideoPosition, type PositionStorage, type PositionVideo } from "./video-position";

const KEY = "hero-video-time:/hero/a.mp4";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: PositionStorage = {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void data.set(key, value)),
  };
  return { storage, data };
}

function throwingStorage(): PositionStorage {
  return {
    getItem: () => {
      throw new DOMException("denied", "SecurityError");
    },
    setItem: () => {
      throw new DOMException("full", "QuotaExceededError");
    },
  };
}

// A video whose metadata is loaded (readyState 1+) unless `loading` is set; then it fires
// loadedmetadata when `finishLoading` is called.
function fakeVideo({ loading = false, duration = 8 } = {}) {
  const listeners = new Map<string, () => void>();
  const video = {
    currentTime: 0,
    duration: loading ? Number.NaN : duration,
    readyState: loading ? 0 : 1,
    addEventListener: vi.fn((type: string, listener: () => void) => void listeners.set(type, listener)),
    removeEventListener: vi.fn((type: string) => void listeners.delete(type)),
  };
  const finishLoading = () => {
    video.readyState = 1;
    video.duration = duration;
    listeners.get("loadedmetadata")?.();
  };
  return { video: video as PositionVideo & typeof video, finishLoading, listeners };
}

describe("keepVideoPosition", () => {
  it("resumes from the saved time when the metadata is already loaded", () => {
    const { storage } = fakeStorage({ [KEY]: "3.25" });
    const { video } = fakeVideo();
    keepVideoPosition(video, () => storage, KEY);
    expect(video.currentTime).toBe(3.25);
  });

  it("waits for loadedmetadata before seeking when the video is still loading", () => {
    const { storage } = fakeStorage({ [KEY]: "5" });
    const { video, finishLoading } = fakeVideo({ loading: true });
    keepVideoPosition(video, () => storage, KEY);
    expect(video.currentTime).toBe(0);
    finishLoading();
    expect(video.currentTime).toBe(5);
  });

  it("wraps a saved time past the end into the loop", () => {
    const { storage } = fakeStorage({ [KEY]: "9.5" });
    const { video } = fakeVideo({ duration: 8 });
    keepVideoPosition(video, () => storage, KEY);
    expect(video.currentTime).toBe(1.5);
  });

  it("starts from 0 when nothing is saved or the saved value isn't a time", () => {
    for (const saved of [undefined, "abc", "-2", "Infinity", ""]) {
      const { storage } = fakeStorage(saved === undefined ? {} : { [KEY]: saved });
      const { video } = fakeVideo();
      keepVideoPosition(video, () => storage, KEY);
      expect(video.currentTime).toBe(0);
    }
  });

  it("saves the current time on cleanup (unmount)", () => {
    const { storage, data } = fakeStorage();
    const { video } = fakeVideo();
    const save = keepVideoPosition(video, () => storage, KEY);
    video.currentTime = 4.5;
    save();
    expect(data.get(KEY)).toBe("4.5");
  });

  it("keeps the saved time when cleaned up before the seek happened (an unmount, or React Strict Mode's remount, before the metadata loads)", () => {
    const { storage, data } = fakeStorage({ [KEY]: "2.96" });
    const { video } = fakeVideo({ loading: true });
    const save = keepVideoPosition(video, () => storage, KEY);
    save();
    expect(data.get(KEY)).toBe("2.96");

    // The remount then still resumes from it.
    const second = fakeVideo({ loading: true });
    keepVideoPosition(second.video, () => storage, KEY);
    second.finishLoading();
    expect(second.video.currentTime).toBe(2.96);
  });

  it("stops waiting for loadedmetadata on cleanup", () => {
    const { storage } = fakeStorage({ [KEY]: "5" });
    const { video, listeners } = fakeVideo({ loading: true });
    const save = keepVideoPosition(video, () => storage, KEY);
    save();
    expect(listeners.has("loadedmetadata")).toBe(false);
  });

  it("never throws when storage is blocked or full", () => {
    const { video } = fakeVideo();
    const save = keepVideoPosition(video, throwingStorage, KEY);
    expect(video.currentTime).toBe(0);
    expect(() => save()).not.toThrow();
  });

  it("never throws when reaching sessionStorage itself throws", () => {
    const { video } = fakeVideo();
    const blocked = () => {
      throw new DOMException("denied", "SecurityError");
    };
    const save = keepVideoPosition(video, blocked, KEY);
    expect(() => save()).not.toThrow();
  });
});
