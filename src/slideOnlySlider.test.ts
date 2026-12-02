import { describe, expect, it } from "vitest";
import {
  createSlideOnlyController,
  getThumbCenterX,
  getValueFromThumbCenterX,
  isPointerOnThumb,
  MOUSE_DRAG_THRESHOLD_PX,
  MOUSE_HIT_RADIUS_PX,
  SLIDE_ONLY_THUMB_WIDTH_PX,
  TOUCH_DRAG_THRESHOLD_PX,
  TOUCH_HIT_RADIUS_PX,
} from "./slideOnlySlider.ts";

const RECT_LEFT = 100;
const RECT_WIDTH = 248; // travel = 248 - 28 = 220px (4px per 1% step for 5..60)
const MIN = 5;
const MAX = 60;
const STEP = 1;

describe("slideOnlySlider geometry", () => {
  it("round-trips thumbCenterX and value across min, mid, and max", () => {
    for (const val of [5, 15, 32, 60]) {
      const center = getThumbCenterX(
        val,
        MIN,
        MAX,
        RECT_LEFT,
        RECT_WIDTH,
        SLIDE_ONLY_THUMB_WIDTH_PX,
      );
      const roundTripped = getValueFromThumbCenterX(
        center,
        MIN,
        MAX,
        STEP,
        RECT_LEFT,
        RECT_WIDTH,
        SLIDE_ONLY_THUMB_WIDTH_PX,
      );
      expect(roundTripped).toBe(val);
    }
  });

  it("uses a wider hit radius for touch than for mouse", () => {
    const thumbCenter = getThumbCenterX(15, MIN, MAX, RECT_LEFT, RECT_WIDTH);
    const offset = (MOUSE_HIT_RADIUS_PX + TOUCH_HIT_RADIUS_PX) / 2;

    expect(isPointerOnThumb(thumbCenter + offset, thumbCenter, "mouse")).toBe(false);
    expect(isPointerOnThumb(thumbCenter + offset, thumbCenter, "touch")).toBe(true);
  });
});

describe("createSlideOnlyController", () => {
  it("rejects clicks/taps on the track away from the thumb without changing state", () => {
    const controller = createSlideOnlyController();
    const thumbCenter = getThumbCenterX(15, MIN, MAX, RECT_LEFT, RECT_WIDTH);

    const res = controller.pointerDown({
      pointerId: 1,
      pointerType: "touch",
      button: 0,
      clientX: thumbCenter + TOUCH_HIT_RADIUS_PX + 20,
      clientY: 200,
      value: 15,
      min: MIN,
      max: MAX,
      rectLeft: RECT_LEFT,
      rectWidth: RECT_WIDTH,
    });

    expect(res).toEqual({ action: "reject-track-click" });
    expect(controller.getState()).toBe("idle");
  });

  it("ignores non-primary mouse buttons", () => {
    const controller = createSlideOnlyController();
    const thumbCenter = getThumbCenterX(15, MIN, MAX, RECT_LEFT, RECT_WIDTH);

    const res = controller.pointerDown({
      pointerId: 1,
      pointerType: "mouse",
      button: 2,
      clientX: thumbCenter,
      clientY: 200,
      value: 15,
      min: MIN,
      max: MAX,
      rectLeft: RECT_LEFT,
      rectWidth: RECT_WIDTH,
    });

    expect(res).toEqual({ action: "ignore" });
    expect(controller.getState()).toBe("idle");
  });

  it("cancels taps on the thumb that do not move past the drag threshold", () => {
    const controller = createSlideOnlyController();
    const thumbCenter = getThumbCenterX(15, MIN, MAX, RECT_LEFT, RECT_WIDTH);

    expect(
      controller.pointerDown({
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        clientX: thumbCenter,
        clientY: 200,
        value: 15,
        min: MIN,
        max: MAX,
        rectLeft: RECT_LEFT,
        rectWidth: RECT_WIDTH,
      }),
    ).toEqual({ action: "armed" });

    expect(
      controller.pointerMove({
        pointerId: 1,
        clientX: thumbCenter + MOUSE_DRAG_THRESHOLD_PX - 1,
        clientY: 200,
        min: MIN,
        max: MAX,
        step: STEP,
        rectLeft: RECT_LEFT,
        rectWidth: RECT_WIDTH,
      }),
    ).toEqual({ action: "ignore" });

    expect(controller.pointerEnd(1)).toEqual({ action: "cancel-tap" });
    expect(controller.getState()).toBe("idle");
  });

  it("cancels into idle when a touch gesture on the thumb is predominantly vertical scroll", () => {
    const controller = createSlideOnlyController();
    const thumbCenter = getThumbCenterX(15, MIN, MAX, RECT_LEFT, RECT_WIDTH);

    controller.pointerDown({
      pointerId: 7,
      pointerType: "touch",
      button: 0,
      clientX: thumbCenter,
      clientY: 200,
      value: 15,
      min: MIN,
      max: MAX,
      rectLeft: RECT_LEFT,
      rectWidth: RECT_WIDTH,
    });

    const moveRes = controller.pointerMove({
      pointerId: 7,
      clientX: thumbCenter + 2,
      clientY: 200 + TOUCH_DRAG_THRESHOLD_PX + 4,
      min: MIN,
      max: MAX,
      step: STEP,
      rectLeft: RECT_LEFT,
      rectWidth: RECT_WIDTH,
    });

    expect(moveRes).toEqual({ action: "cancel-vertical" });
    expect(controller.getState()).toBe("idle");
  });

  it("tracks horizontal drag smoothly with grab offset and clamps to [min, max]", () => {
    const controller = createSlideOnlyController();
    const thumbCenter = getThumbCenterX(15, MIN, MAX, RECT_LEFT, RECT_WIDTH);
    const grabOffset = 8; // grabbed slightly right of thumb center

    controller.pointerDown({
      pointerId: 3,
      pointerType: "touch",
      button: 0,
      clientX: thumbCenter + grabOffset,
      clientY: 200,
      value: 15,
      min: MIN,
      max: MAX,
      rectLeft: RECT_LEFT,
      rectWidth: RECT_WIDTH,
    });

    // Move +40px horizontally -> thumb center moves +40px (10 steps = +10%, so 25%)
    const startRes = controller.pointerMove({
      pointerId: 3,
      clientX: thumbCenter + grabOffset + 40,
      clientY: 201,
      min: MIN,
      max: MAX,
      step: STEP,
      rectLeft: RECT_LEFT,
      rectWidth: RECT_WIDTH,
    });
    expect(startRes).toEqual({ action: "drag-start", value: 25 });
    expect(controller.getState()).toBe("dragging");

    // Drag past max -> clamped to 60
    const clampMaxRes = controller.pointerMove({
      pointerId: 3,
      clientX: RECT_LEFT + RECT_WIDTH + 100,
      clientY: 200,
      min: MIN,
      max: MAX,
      step: STEP,
      rectLeft: RECT_LEFT,
      rectWidth: RECT_WIDTH,
    });
    expect(clampMaxRes).toEqual({ action: "drag-move", value: 60 });

    // Drag past min -> clamped to 5
    const clampMinRes = controller.pointerMove({
      pointerId: 3,
      clientX: RECT_LEFT - 100,
      clientY: 200,
      min: MIN,
      max: MAX,
      step: STEP,
      rectLeft: RECT_LEFT,
      rectWidth: RECT_WIDTH,
    });
    expect(clampMinRes).toEqual({ action: "drag-move", value: 5 });

    expect(controller.pointerEnd(3)).toEqual({ action: "drag-end" });
    expect(controller.getState()).toBe("idle");
  });
});
