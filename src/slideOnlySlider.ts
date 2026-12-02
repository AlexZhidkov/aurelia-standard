export const SLIDE_ONLY_THUMB_WIDTH_PX = 28;
export const TOUCH_HIT_RADIUS_PX = 32;
export const MOUSE_HIT_RADIUS_PX = 20;
export const TOUCH_DRAG_THRESHOLD_PX = 6;
export const MOUSE_DRAG_THRESHOLD_PX = 4;

export interface PointerDownInput {
  pointerId: number;
  pointerType: string;
  button: number;
  clientX: number;
  clientY: number;
  value: number;
  min: number;
  max: number;
  rectLeft: number;
  rectWidth: number;
}

export interface PointerMoveInput {
  pointerId: number;
  clientX: number;
  clientY: number;
  min: number;
  max: number;
  step: number;
  rectLeft: number;
  rectWidth: number;
}

export type PointerDownResult =
  | { action: "ignore" }
  | { action: "reject-track-click" }
  | { action: "armed" };

export type PointerMoveResult =
  | { action: "ignore" }
  | { action: "cancel-vertical" }
  | { action: "drag-start"; value: number }
  | { action: "drag-move"; value: number };

export type PointerEndResult =
  | { action: "ignore" }
  | { action: "cancel-tap" }
  | { action: "drag-end" };

type ControllerState = "idle" | "armed" | "dragging";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getHitRadius(pointerType: string): number {
  return pointerType === "mouse" ? MOUSE_HIT_RADIUS_PX : TOUCH_HIT_RADIUS_PX;
}

function getDragThreshold(pointerType: string): number {
  return pointerType === "mouse" ? MOUSE_DRAG_THRESHOLD_PX : TOUCH_DRAG_THRESHOLD_PX;
}

/**
 * Computes the horizontal viewport center of the slider thumb for a given value.
 */
export function getThumbCenterX(
  value: number,
  min: number,
  max: number,
  rectLeft: number,
  rectWidth: number,
  thumbWidth = SLIDE_ONLY_THUMB_WIDTH_PX,
): number {
  const span = max - min;
  const ratio = span <= 0 ? 0 : clamp((value - min) / span, 0, 1);
  const travel = Math.max(0, rectWidth - thumbWidth);
  return rectLeft + thumbWidth / 2 + ratio * travel;
}

/**
 * Maps a thumb center X coordinate back to a step-snapped, clamped slider value.
 */
export function getValueFromThumbCenterX(
  thumbCenterX: number,
  min: number,
  max: number,
  step: number,
  rectLeft: number,
  rectWidth: number,
  thumbWidth = SLIDE_ONLY_THUMB_WIDTH_PX,
): number {
  const travel = Math.max(0, rectWidth - thumbWidth);
  if (travel <= 0 || max <= min) {
    return min;
  }
  const ratio = clamp((thumbCenterX - (rectLeft + thumbWidth / 2)) / travel, 0, 1);
  const raw = min + ratio * (max - min);
  const safeStep = step > 0 ? step : 1;
  const snapped = min + Math.round((raw - min) / safeStep) * safeStep;
  return clamp(snapped, min, max);
}

/**
 * Returns true if the pointer X coordinate is within the thumb grab radius.
 */
export function isPointerOnThumb(
  clientX: number,
  thumbCenterX: number,
  pointerType: string,
): boolean {
  return Math.abs(clientX - thumbCenterX) <= getHitRadius(pointerType);
}

/**
 * Creates a pure state machine for slide-only range interaction.
 * Rejects track clicks and vertical scroll gestures, requiring a horizontal
 * drag starting on the thumb handle.
 */
export function createSlideOnlyController(thumbWidth = SLIDE_ONLY_THUMB_WIDTH_PX) {
  let state: ControllerState = "idle";
  let activePointerId: number | null = null;
  let activePointerType = "mouse";
  let startX = 0;
  let startY = 0;
  let grabOffsetX = 0;

  function reset(): void {
    state = "idle";
    activePointerId = null;
  }

  return {
    getState(): ControllerState {
      return state;
    },

    pointerDown(input: PointerDownInput): PointerDownResult {
      if (state !== "idle") {
        return { action: "ignore" };
      }
      if (input.pointerType === "mouse" && input.button !== 0) {
        return { action: "ignore" };
      }

      const thumbCenterX = getThumbCenterX(
        input.value,
        input.min,
        input.max,
        input.rectLeft,
        input.rectWidth,
        thumbWidth,
      );

      if (!isPointerOnThumb(input.clientX, thumbCenterX, input.pointerType)) {
        return { action: "reject-track-click" };
      }

      state = "armed";
      activePointerId = input.pointerId;
      activePointerType = input.pointerType;
      startX = input.clientX;
      startY = input.clientY;
      grabOffsetX = input.clientX - thumbCenterX;
      return { action: "armed" };
    },

    pointerMove(input: PointerMoveInput): PointerMoveResult {
      if (state === "idle" || input.pointerId !== activePointerId) {
        return { action: "ignore" };
      }

      if (state === "armed") {
        const dx = input.clientX - startX;
        const dy = input.clientY - startY;
        const threshold = getDragThreshold(activePointerType);

        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) >= threshold) {
          reset();
          return { action: "cancel-vertical" };
        }

        if (Math.abs(dx) >= threshold && Math.abs(dx) >= Math.abs(dy)) {
          state = "dragging";
          const value = getValueFromThumbCenterX(
            input.clientX - grabOffsetX,
            input.min,
            input.max,
            input.step,
            input.rectLeft,
            input.rectWidth,
            thumbWidth,
          );
          return { action: "drag-start", value };
        }

        return { action: "ignore" };
      }

      const value = getValueFromThumbCenterX(
        input.clientX - grabOffsetX,
        input.min,
        input.max,
        input.step,
        input.rectLeft,
        input.rectWidth,
        thumbWidth,
      );
      return { action: "drag-move", value };
    },

    pointerEnd(pointerId: number): PointerEndResult {
      if (state === "idle" || pointerId !== activePointerId) {
        return { action: "ignore" };
      }
      const wasDragging = state === "dragging";
      reset();
      return { action: wasDragging ? "drag-end" : "cancel-tap" };
    },
  };
}

/**
 * Updates the `--slider-pct` CSS custom property on the wrapper to match the input's value.
 */
export function syncSliderPercent(wrapper: HTMLElement, input: HTMLInputElement): void {
  const min = Number(input.min || "0");
  const max = Number(input.max || "100");
  const val = Number(input.value || String(min));
  const span = max - min;
  const pct = span <= 0 ? 0 : clamp(((val - min) / span) * 100, 0, 100);
  wrapper.style.setProperty("--slider-pct", `${pct}%`);
}

/**
 * Binds slide-only pointer handling to a range input wrapped in `.slide-only-control`.
 */
export function bindSlideOnlySlider(wrapper: HTMLElement, input: HTMLInputElement): void {
  const controller = createSlideOnlyController(SLIDE_ONLY_THUMB_WIDTH_PX);
  let nudgeTimeout: ReturnType<typeof setTimeout> | null = null;
  let capturedPointerId: number | null = null;

  syncSliderPercent(wrapper, input);
  input.addEventListener("input", () => {
    syncSliderPercent(wrapper, input);
  });

  function readBounds() {
    const rect = input.getBoundingClientRect();
    return {
      min: Number(input.min || "0"),
      max: Number(input.max || "100"),
      step: Number(input.step || "1"),
      value: Number(input.value || input.min || "0"),
      rectLeft: rect.left,
      rectWidth: rect.width,
    };
  }

  function applyValue(nextValue: number): void {
    if (nextValue === Number(input.value)) {
      return;
    }
    input.value = String(nextValue);
    syncSliderPercent(wrapper, input);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function triggerNudge(): void {
    wrapper.classList.remove("is-nudge");
    // Force reflow so rapid repeated track clicks replay the animation.
    void wrapper.offsetWidth;
    wrapper.classList.add("is-nudge");
    if (nudgeTimeout !== null) {
      clearTimeout(nudgeTimeout);
    }
    nudgeTimeout = setTimeout(() => {
      wrapper.classList.remove("is-nudge");
      nudgeTimeout = null;
    }, 450);
  }

  function releaseCapture(): void {
    if (capturedPointerId === null) {
      return;
    }
    try {
      if (wrapper.hasPointerCapture(capturedPointerId)) {
        wrapper.releasePointerCapture(capturedPointerId);
      }
    } catch {
      // Ignore if pointer capture is already released or unsupported.
    }
    capturedPointerId = null;
  }

  wrapper.addEventListener("pointerdown", (e: PointerEvent) => {
    if (input.disabled) {
      return;
    }
    const bounds = readBounds();
    const result = controller.pointerDown({
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      button: e.button,
      clientX: e.clientX,
      clientY: e.clientY,
      value: bounds.value,
      min: bounds.min,
      max: bounds.max,
      rectLeft: bounds.rectLeft,
      rectWidth: bounds.rectWidth,
    });

    if (result.action === "reject-track-click") {
      triggerNudge();
      return;
    }

    if (result.action === "armed" && e.pointerType === "mouse") {
      e.preventDefault();
    }
  });

  wrapper.addEventListener("pointermove", (e: PointerEvent) => {
    if (input.disabled) {
      return;
    }
    const bounds = readBounds();

    if (controller.getState() === "idle") {
      if (e.pointerType === "mouse") {
        const thumbCenterX = getThumbCenterX(
          bounds.value,
          bounds.min,
          bounds.max,
          bounds.rectLeft,
          bounds.rectWidth,
          SLIDE_ONLY_THUMB_WIDTH_PX,
        );
        wrapper.classList.toggle(
          "is-hover-thumb",
          isPointerOnThumb(e.clientX, thumbCenterX, e.pointerType),
        );
      }
      return;
    }

    const result = controller.pointerMove({
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      min: bounds.min,
      max: bounds.max,
      step: bounds.step,
      rectLeft: bounds.rectLeft,
      rectWidth: bounds.rectWidth,
    });

    if (result.action === "drag-start") {
      try {
        wrapper.setPointerCapture(e.pointerId);
        capturedPointerId = e.pointerId;
      } catch {
        // Ignore if pointer capture cannot be acquired.
      }
      wrapper.classList.add("is-dragging");
      input.focus({ preventScroll: true });
      applyValue(result.value);
    } else if (result.action === "drag-move") {
      applyValue(result.value);
    }
  });

  function handlePointerEnd(e: PointerEvent): void {
    const result = controller.pointerEnd(e.pointerId);
    if (result.action === "ignore") {
      return;
    }
    wrapper.classList.remove("is-dragging");
    releaseCapture();
  }

  wrapper.addEventListener("pointerup", handlePointerEnd);
  wrapper.addEventListener("pointercancel", handlePointerEnd);
  wrapper.addEventListener("lostpointercapture", handlePointerEnd);
  wrapper.addEventListener("pointerleave", () => {
    wrapper.classList.remove("is-hover-thumb");
  });
}
