import { NEWSREEL_CATALOG, type NewsreelId } from "./newsreel.ts";

export interface NewsreelDomAdapter {
  createElement(tag: string): HTMLElement;
  appendToBody(element: HTMLElement): void;
  addKeydownListener(listener: (event: KeyboardEvent) => void): void;
  removeKeydownListener(listener: (event: KeyboardEvent) => void): void;
}

export interface PlayNewsreelOptions {
  dom?: NewsreelDomAdapter;
  probeClip?: (src: string) => Promise<boolean>;
  maxDurationMs?: number;
}

const DEFAULT_MAX_DURATION_MS = 10000;

function createBrowserDomAdapter(): NewsreelDomAdapter {
  return {
    createElement: (tag: string) => document.createElement(tag),
    appendToBody: (element: HTMLElement) => {
      document.body.appendChild(element);
    },
    addKeydownListener: (listener) => {
      window.addEventListener("keydown", listener);
    },
    removeKeydownListener: (listener) => {
      window.removeEventListener("keydown", listener);
    },
  };
}

async function defaultProbeClip(src: string): Promise<boolean> {
  if (typeof fetch !== "function") {
    return false;
  }
  try {
    const response = await fetch(src, { method: "HEAD" });
    if (!response.ok) {
      return false;
    }
    const contentType = response.headers?.get?.("content-type")?.toLowerCase() ?? "";
    if (contentType.includes("text/html")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Plays a triggered Newsreel as an edge-to-edge silent full-screen video with
 * zero overlaid narrative text, a corner Skip button (plus Space/Esc), and
 * silent bypass whenever the clip file is missing or cannot play.
 */
export async function playNewsreel(
  clipId: NewsreelId,
  options: PlayNewsreelOptions = {},
): Promise<void> {
  const clip = NEWSREEL_CATALOG[clipId];
  if (!clip) return;

  const dom = options.dom ?? (typeof document !== "undefined" ? createBrowserDomAdapter() : null);
  if (!dom) return;

  const probeClip = options.probeClip ?? defaultProbeClip;
  const available = await probeClip(clip.src);
  if (!available) {
    return;
  }

  const maxDurationMs = options.maxDurationMs ?? DEFAULT_MAX_DURATION_MS;

  await new Promise<void>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const overlay = dom.createElement("div");
    overlay.className = "newsreel-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Newsreel");

    const video = dom.createElement("video") as HTMLVideoElement;
    video.className = "newsreel-video";
    video.src = clip.src;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("autoplay", "");

    const skipButton = dom.createElement("button");
    skipButton.className = "newsreel-skip-btn";
    skipButton.setAttribute("type", "button");
    skipButton.textContent = "Skip";

    const cleanup = () => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      dom.removeKeydownListener(onKeydown);
      video.removeEventListener("ended", cleanup);
      video.removeEventListener("error", cleanup);
      skipButton.removeEventListener("click", cleanup);
      try {
        video.pause();
      } catch {
        // Ignore pause errors on detached media elements.
      }
      overlay.remove();
      resolve();
    };

    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === " " || event.key === "Spacebar" || event.key === "Escape") {
        event.preventDefault?.();
        cleanup();
      }
    };

    video.addEventListener("ended", cleanup);
    video.addEventListener("error", cleanup);
    skipButton.addEventListener("click", cleanup);
    dom.addKeydownListener(onKeydown);

    overlay.appendChild(video);
    overlay.appendChild(skipButton);
    dom.appendToBody(overlay);

    timer = setTimeout(cleanup, maxDurationMs);

    try {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          cleanup();
        });
      }
    } catch {
      cleanup();
    }
  });
}
