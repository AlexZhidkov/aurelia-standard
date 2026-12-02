import { describe, expect, it } from "vitest";
import { selectEventCandidate } from "./contentRepository.ts";
import type { GameEvent } from "./types.ts";

function makeEvent(id: string, phase?: GameEvent["phase"]): GameEvent {
  return {
    id,
    kind: "routine",
    phase,
    title: id,
    description: `Description for ${id}`,
    choices: [],
  };
}

describe("selectEventCandidate", () => {
  it("prefers unused events matching AUTHORITARIAN_OVERTIME over TERM_1 or untagged events", () => {
    const events = [
      makeEvent("t1-a", "TERM_1"),
      makeEvent("untagged"),
      makeEvent("t2-a", "AUTHORITARIAN_OVERTIME"),
      makeEvent("t2-b", "AUTHORITARIAN_OVERTIME"),
    ];

    const picked = selectEventCandidate(events, ["t2-a"], "AUTHORITARIAN_OVERTIME", () => 0);
    expect(picked?.id).toBe("t2-b");
  });

  it("falls back to full phaseFiltered pool when all phase-matching events are used", () => {
    const events = [
      makeEvent("t1-a", "TERM_1"),
      makeEvent("t2-a", "AUTHORITARIAN_OVERTIME"),
      makeEvent("t2-b", "AUTHORITARIAN_OVERTIME"),
    ];

    const picked = selectEventCandidate(
      events,
      ["t2-a", "t2-b"],
      "AUTHORITARIAN_OVERTIME",
      () => 0,
    );
    expect(picked?.id).toBe("t2-a");
  });

  it("falls back to untagged events when no events match the requested phase", () => {
    const events = [makeEvent("mvp-1"), makeEvent("mvp-2")];

    const picked = selectEventCandidate(events, ["mvp-1"], "TERM_1", () => 0);
    expect(picked?.id).toBe("mvp-2");
  });
});
