"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { cn } from "./cn";
import { shouldPlayHeroVideo } from "./should-play-hero-video";
import { startVideoPlayback } from "./video-playback";
import { keepVideoPosition } from "./video-position";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
// Below this width the video uses `smallSrc`, when there is one.
const SMALL_VIEWPORT = 768;

// What the component shows. The server and the hydration render always see "pending", so the
// server HTML never has a <video>: it mounts only once the browser has been asked.
const PENDING = "pending";
const STILL = "still";

type Connection = { saveData?: boolean };

function readSaveData(): boolean {
  const { connection } = navigator as Navigator & { connection?: Connection };
  return connection?.saveData === true;
}

// Re-decide when reduced motion is switched on or off, or the window is resized.
function subscribe(onChange: () => void): () => void {
  const motion = window.matchMedia(REDUCED_MOTION);
  motion.addEventListener("change", onChange);
  window.addEventListener("resize", onChange);
  return () => {
    motion.removeEventListener("change", onChange);
    window.removeEventListener("resize", onChange);
  };
}

const getServerSnapshot = () => PENDING;

export type HeroVideoProps = {
  src: string;
  /** Used below 768px when given. */
  smallSrc?: string;
  /** Frame 0 of the video: shown first, so the video starts without a jump. */
  poster: string;
  /** The finished frame: shown instead of the video under reduced motion or Save-Data. */
  still: string;
  /** The images' intrinsic size, so they don't shift the layout. */
  width: number;
  height: number;
  objectPosition: string;
  /** No video below this viewport width. */
  minWidth: number;
  /** Load the poster eagerly at high priority (above the fold); otherwise lazy. */
  eager: boolean;
  /** Playback speed, set on the video after mount (1 is normal speed). Default 1. */
  playbackRate?: number;
  /** Resume from where the video was when it last unmounted in this tab (sessionStorage). Default false. */
  keepPosition?: boolean;
  /** Positioning for the frame (it needs one, for the absolutely placed layers). Default `relative`. */
  className?: string;
};

// A decorative, muted, looping background video over a still image. The images are
// server-rendered; the video is added after hydration only when shouldPlayHeroVideo allows it.
export function HeroVideo({
  src,
  smallSrc,
  poster,
  still,
  width,
  height,
  objectPosition,
  minWidth,
  eager,
  playbackRate = 1,
  keepPosition = false,
  className,
}: HeroVideoProps) {
  const getSnapshot = useCallback(() => {
    const viewportWidth = window.innerWidth;
    const play = shouldPlayHeroVideo({
      viewportWidth,
      minWidth,
      reducedMotion: window.matchMedia(REDUCED_MOTION).matches,
      saveData: readSaveData(),
    });
    if (!play) return STILL;
    return viewportWidth < SMALL_VIEWPORT && smallSrc ? smallSrc : src;
  }, [src, smallSrc, minWidth]);

  const mode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const videoSrc = mode === PENDING || mode === STILL ? null : mode;
  const showStill = mode === STILL;

  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !videoSrc) return;
    // Seek to the saved time first (see video-position.ts), then play: muted, at the given rate,
    // and paused while the tab is hidden (see video-playback.ts).
    const savePosition = keepPosition
      ? keepVideoPosition(el, () => window.sessionStorage, `hero-video-time:${videoSrc}`)
      : null;
    const stopPlayback = startVideoPlayback(el, document, playbackRate);
    return () => {
      stopPlayback();
      savePosition?.();
      // Next keeps a route the user left mounted in a hidden <Activity> (display: none), which
      // runs this cleanup but leaves the element in the page: pause it, so it stops decoding.
      el.pause();
    };
  }, [videoSrc, playbackRate, keepPosition]);

  const layer = "absolute inset-0 size-full object-cover";
  const image = { "aria-hidden": true, width, height, decoding: "async", style: { objectPosition } } as const;

  return (
    <div className={cn("overflow-hidden", className ?? "relative")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a plain, decorative poster frame */}
      <img
        alt=""
        {...image}
        src={poster}
        loading={eager ? "eager" : "lazy"}
        fetchPriority={eager ? "high" : undefined}
        className={cn(layer, showStill ? "hidden" : "motion-reduce:hidden")}
      />
      {/* Lazy even when eager: it's hidden unless the video won't play, so it isn't fetched otherwise. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- a plain, decorative still frame */}
      <img
        alt=""
        {...image}
        src={still}
        loading="lazy"
        className={cn(layer, showStill ? "block" : "hidden motion-reduce:block")}
      />
      {videoSrc && (
        <video
          key={videoSrc}
          ref={videoRef}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          poster={poster}
          aria-hidden="true"
          tabIndex={-1}
          className={layer}
          style={{ objectPosition }}
        >
          <source src={videoSrc} type="video/mp4" />
        </video>
      )}
    </div>
  );
}
