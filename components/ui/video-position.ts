export type PositionVideo = Pick<
  HTMLVideoElement,
  "currentTime" | "duration" | "readyState" | "addEventListener" | "removeEventListener"
>;
export type PositionStorage = Pick<Storage, "getItem" | "setItem">;

// HTMLMediaElement.HAVE_METADATA: the duration is known and seeking works.
const HAVE_METADATA = 1;

// Reaching sessionStorage can throw (blocked storage, sandboxed frames), and so can setItem
// (quota). A lost position only means the loop starts from 0, so every failure is ignored.
function readTime(getStorage: () => PositionStorage, key: string): number | null {
  try {
    const value = getStorage().getItem(key);
    const time = value === null || value === "" ? Number.NaN : Number(value);
    return Number.isFinite(time) && time >= 0 ? time : null;
  } catch {
    return null;
  }
}

function writeTime(getStorage: () => PositionStorage, key: string, time: number): void {
  try {
    getStorage().setItem(key, String(time));
  } catch {
    // Ignored: see readTime.
  }
}

// Keeps a looping background video's place across remounts, such as AppShell remounting when
// the user moves to another section: resumes from the time saved under `key` (wrapped into the
// loop, once the metadata is loaded), and returns a cleanup that saves the current time.
export function keepVideoPosition(video: PositionVideo, getStorage: () => PositionStorage, key: string): () => void {
  const saved = readTime(getStorage, key);
  let seeked = false;
  const seek = () => {
    seeked = true;
    if (saved === null) return;
    video.currentTime = Number.isFinite(video.duration) && video.duration > 0 ? saved % video.duration : saved;
  };

  if (video.readyState >= HAVE_METADATA) seek();
  else video.addEventListener("loadedmetadata", seek, { once: true });

  return () => {
    video.removeEventListener("loadedmetadata", seek);
    // Cleaned up before the seek (an unmount, or React Strict Mode's remount, before the metadata
    // loaded): currentTime is still 0, so keep the saved time instead of overwriting it.
    if (seeked) writeTime(getStorage, key, video.currentTime);
  };
}
