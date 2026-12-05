import { afterEach, describe, expect, it, vi } from "vitest";
import { playNewsreel, type NewsreelDomAdapter } from "./newsreelPlayer.ts";

type Listener = (event?: { key?: string; preventDefault?: () => void }) => void;

class FakeElement {
  tagName: string;
  className = "";
  textContent: string | null = "";
  children: FakeElement[] = [];
  attributes = new Map<string, string>();
  listeners = new Map<string, Set<Listener>>();
  removed = false;

  // Video-like properties
  src = "";
  muted = false;
  playsInline = false;
  autoplay = false;
  playCalls = 0;
  playResult: Promise<void> | (() => Promise<void>) = Promise.resolve();
  pauseCalls = 0;

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  appendChild(child: FakeElement): FakeElement {
    this.children.push(child);
    return child;
  }

  addEventListener(type: string, listener: Listener): void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(listener);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string, event?: { key?: string; preventDefault?: () => void }): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  play(): Promise<void> {
    this.playCalls += 1;
    return typeof this.playResult === "function" ? this.playResult() : this.playResult;
  }

  pause(): void {
    this.pauseCalls += 1;
  }

  remove(): void {
    this.removed = true;
  }
}

function createFakeDom() {
  const created: FakeElement[] = [];
  const rootListeners = new Map<string, Set<Listener>>();
  const body = new FakeElement("body");

  const adapter: NewsreelDomAdapter = {
    createElement: (tag: string) => {
      const el = new FakeElement(tag);
      created.push(el);
      return el as unknown as HTMLElement;
    },
    appendToBody: (el: HTMLElement) => {
      body.appendChild(el as unknown as FakeElement);
    },
    addKeydownListener: (listener) => {
      if (!rootListeners.has("keydown")) {
        rootListeners.set("keydown", new Set());
      }
      rootListeners.get("keydown")!.add(listener as unknown as Listener);
    },
    removeKeydownListener: (listener) => {
      rootListeners.get("keydown")?.delete(listener as unknown as Listener);
    },
  };

  return {
    adapter,
    body,
    created,
    dispatchKeydown: (key: string) => {
      let prevented = false;
      for (const listener of rootListeners.get("keydown") ?? []) {
        listener({
          key,
          preventDefault: () => {
            prevented = true;
          },
        });
      }
      return prevented;
    },
    keydownListenerCount: () => rootListeners.get("keydown")?.size ?? 0,
  };
}

describe("playNewsreel", () => {
  it("plays a muted, full-screen video with zero overlaid narrative text, corner Skip button, Space/Esc skip, and auto-advance on ended", async () => {
    // 1. Auto-advance on video ended
    const dom1 = createFakeDom();
    const p1 = playNewsreel("inauguration", {
      dom: dom1.adapter,
      probeClip: async () => true,
      maxDurationMs: 10000,
    });

    await Promise.resolve();
    const overlay1 = dom1.body.children[0];
    expect(overlay1).toBeDefined();
    const video1 = dom1.created.find((el) => el.tagName === "video")!;
    const skipBtn1 = dom1.created.find((el) => el.tagName === "button")!;

    expect(video1.src).toBe("/newsreels/inauguration.mp4");
    expect(video1.muted).toBe(true);
    expect(video1.playsInline).toBe(true);
    expect(video1.autoplay).toBe(true);
    expect(skipBtn1.textContent).toBe("Skip");
    // Only overlay, video, and skip button — no narrative text elements
    expect(dom1.created.map((e) => e.tagName)).toEqual(["div", "video", "button"]);

    video1.dispatch("ended");
    await p1;
    expect(overlay1.removed).toBe(true);
    expect(dom1.keydownListenerCount()).toBe(0);

    // 2. Corner Skip button skips immediately
    const dom2 = createFakeDom();
    const p2 = playNewsreel("gold_suspended", {
      dom: dom2.adapter,
      probeClip: async () => true,
    });
    await Promise.resolve();
    const skipBtn2 = dom2.created.find((el) => el.tagName === "button")!;
    skipBtn2.dispatch("click");
    await p2;
    expect(dom2.body.children[0].removed).toBe(true);

    // 3. Space and Escape keys skip immediately
    for (const key of [" ", "Escape"]) {
      const domK = createFakeDom();
      const pK = playNewsreel("crisis_gold_run", {
        dom: domK.adapter,
        probeClip: async () => true,
      });
      await Promise.resolve();
      const prevented = domK.dispatchKeydown(key);
      await pK;
      expect(prevented).toBe(true);
      expect(domK.body.children[0].removed).toBe(true);
      expect(domK.keydownListenerCount()).toBe(0);
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("silently bypasses playback when clip is missing, errors, or play() rejects without console errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // 1. Missing clip reported by probeClip
    const domMissing = createFakeDom();
    await playNewsreel("authoritarian_overtime", {
      dom: domMissing.adapter,
      probeClip: async () => false,
    });
    expect(domMissing.body.children).toHaveLength(0);
    expect(domMissing.keydownListenerCount()).toBe(0);

    // 2. Video error event during load/playback
    const domErr = createFakeDom();
    const pErr = playNewsreel("ending_collapse", {
      dom: domErr.adapter,
      probeClip: async () => true,
    });
    await Promise.resolve();
    const videoErr = domErr.created.find((el) => el.tagName === "video")!;
    videoErr.dispatch("error");
    await pErr;
    expect(domErr.body.children[0].removed).toBe(true);
    expect(domErr.keydownListenerCount()).toBe(0);

    // 3. video.play() rejection (e.g., unsupported codec / aborted)
    const domReject = createFakeDom();
    const originalCreate = domReject.adapter.createElement;
    domReject.adapter.createElement = (tag: string) => {
      const el = originalCreate(tag) as unknown as FakeElement;
      if (tag === "video") {
        el.playResult = () => Promise.reject(new Error("NotSupportedError"));
      }
      return el as unknown as HTMLElement;
    };
    await playNewsreel("ending_honorable_or_won", {
      dom: domReject.adapter,
      probeClip: async () => true,
    });
    expect(domReject.body.children[0].removed).toBe(true);
    expect(domReject.keydownListenerCount()).toBe(0);

    // 4. Default fetch probe rejects 404 and SPA text/html fallback
    const domHtml = createFakeDom();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        headers: { get: () => "text/html; charset=utf-8" },
      })),
    );
    await playNewsreel("regime_fiat_boom", { dom: domHtml.adapter });
    expect(domHtml.body.children).toHaveLength(0);

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("auto-advances and tears down if playback exceeds maxDurationMs", async () => {
    vi.useFakeTimers();
    try {
      const dom = createFakeDom();
      let resolved = false;
      const promise = playNewsreel("authoritarian_overtime", {
        dom: dom.adapter,
        probeClip: async () => true,
        maxDurationMs: 10000,
      }).then(() => {
        resolved = true;
      });

      await Promise.resolve();
      expect(dom.body.children).toHaveLength(1);
      expect(resolved).toBe(false);

      await vi.advanceTimersByTimeAsync(10000);
      await promise;

      expect(resolved).toBe(true);
      expect(dom.body.children[0].removed).toBe(true);
      expect(dom.keydownListenerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
