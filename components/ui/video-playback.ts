export type PlaybackVideo = Pick<HTMLVideoElement, "muted" | "playbackRate" | "defaultPlaybackRate" | "play" | "pause">;
export type PlaybackDocument = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

// Starts a decorative background video: muted (set as a property before play(), so autoplay
// policies always see a muted video), at the given rate, and only while the tab is visible. It
// pauses when the tab is hidden and resumes when it is shown again. The default rate is set too,
// so a reload by the browser keeps the rate. Returns a cleanup that stops listening.
export function startVideoPlayback(video: PlaybackVideo, doc: PlaybackDocument, playbackRate: number): () => void {
  video.muted = true;
  video.defaultPlaybackRate = playbackRate;
  video.playbackRate = playbackRate;

  const play = () => {
    video.play().catch(() => {});
  };
  const onVisibilityChange = () => {
    if (doc.visibilityState === "hidden") video.pause();
    else play();
  };

  if (doc.visibilityState !== "hidden") play();
  doc.addEventListener("visibilitychange", onVisibilityChange);
  return () => doc.removeEventListener("visibilitychange", onVisibilityChange);
}
