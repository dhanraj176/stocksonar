import { describe, expect, it, vi } from "vitest";
import { startVideoPlayback, type PlaybackDocument, type PlaybackVideo } from "./video-playback";

function fakeVideo(play: () => Promise<void> = () => Promise.resolve()): PlaybackVideo {
  return { muted: false, playbackRate: 1, defaultPlaybackRate: 1, play: vi.fn(play), pause: vi.fn() };
}

function fakeDocument(visibilityState: DocumentVisibilityState = "visible") {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState,
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === "visibilitychange") listeners.add(listener);
    }),
    removeEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === "visibilitychange") listeners.delete(listener);
    }),
  };
  const setVisibility = (state: DocumentVisibilityState) => {
    doc.visibilityState = state;
    for (const listener of listeners) listener();
  };
  return { doc: doc as PlaybackDocument, setVisibility, listeners };
}

describe("startVideoPlayback", () => {
  it("mutes the video and sets both the current and the default playback rate", () => {
    const video = fakeVideo();
    startVideoPlayback(video, fakeDocument().doc, 0.5);
    expect(video.muted).toBe(true);
    expect(video.playbackRate).toBe(0.5);
    expect(video.defaultPlaybackRate).toBe(0.5);
  });

  it("plays at once when the tab is visible", () => {
    const video = fakeVideo();
    startVideoPlayback(video, fakeDocument("visible").doc, 1);
    expect(video.play).toHaveBeenCalledTimes(1);
  });

  it("doesn't play when the tab starts hidden", () => {
    const video = fakeVideo();
    startVideoPlayback(video, fakeDocument("hidden").doc, 1);
    expect(video.play).not.toHaveBeenCalled();
  });

  it("pauses when the tab is hidden and resumes when it is visible again", () => {
    const video = fakeVideo();
    const { doc, setVisibility } = fakeDocument("visible");
    startVideoPlayback(video, doc, 0.5);

    setVisibility("hidden");
    expect(video.pause).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(video.playbackRate).toBe(0.5);
  });

  it("swallows a rejected play(), such as an autoplay block", async () => {
    const video = fakeVideo(() => Promise.reject(new Error("NotAllowedError")));
    expect(() => startVideoPlayback(video, fakeDocument().doc, 1)).not.toThrow();
    await Promise.resolve();
  });

  it("returns a cleanup that stops listening for visibility changes", () => {
    const video = fakeVideo();
    const { doc, setVisibility, listeners } = fakeDocument("visible");
    const stop = startVideoPlayback(video, doc, 1);
    expect(listeners.size).toBe(1);

    stop();
    expect(listeners.size).toBe(0);
    setVisibility("hidden");
    expect(video.pause).not.toHaveBeenCalled();
  });
});
