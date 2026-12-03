import { describe, expect, it } from "vitest";
import {
  decodeFirestoreDoc,
  generateSyntheticFallbackEvents,
  resolveFallbackEvents,
  sortEventsDeterministically,
} from "./exportEvents.ts";
import type { GameEvent } from "../src/types.ts";

describe("exportEvents", () => {
  it("decodes a Firestore REST document into a GameEvent", () => {
    const raw = {
      name: "projects/aurelia-standard/databases/(default)/documents/scenarios/fiat-trap-4y/events/ev_01",
      fields: {
        id: { stringValue: "ev_01" },
        kind: { stringValue: "routine" },
        phase: { stringValue: "TERM_1" },
        title: { stringValue: "Test Event" },
        description: { stringValue: "Test description" },
        choices: {
          arrayValue: {
            values: [
              {
                mapValue: {
                  fields: {
                    id: { stringValue: "c1" },
                    label: { stringValue: "Choice 1" },
                    summary: { stringValue: "Summary 1" },
                    deltas: {
                      mapValue: {
                        fields: {
                          treasuryCash: { integerValue: "-25" },
                          approval: { doubleValue: 4.5 },
                          suspendGold: { booleanValue: true },
                        },
                      },
                    },
                  },
                },
              },
            ],
          },
        },
      },
    };

    const decoded = decodeFirestoreDoc(raw) as unknown as GameEvent;
    expect(decoded.id).toBe("ev_01");
    expect(decoded.kind).toBe("routine");
    expect(decoded.choices).toHaveLength(1);
    expect(decoded.choices[0].deltas.treasuryCash).toBe(-25);
    expect(decoded.choices[0].deltas.approval).toBe(4.5);
    expect(decoded.choices[0].deltas.suspendGold).toBe(true);
  });

  it("sorts events deterministically by id", () => {
    const unsorted = [
      { id: "z_event" },
      { id: "a_event" },
      { id: "m_event" },
    ] as GameEvent[];

    const sorted = sortEventsDeterministically(unsorted);
    expect(sorted.map((e) => e.id)).toEqual(["a_event", "m_event", "z_event"]);
  });

  it("generates a 44-event synthetic fallback deck with routine, shock, and crisis events", () => {
    const synthetic = generateSyntheticFallbackEvents();
    expect(synthetic).toHaveLength(44);
    const ids = new Set(synthetic.map((e) => e.id));
    expect(ids.size).toBe(44);
    expect(synthetic.some((e) => e.kind === "routine" && e.phase === "TERM_1")).toBe(true);
    expect(synthetic.some((e) => e.kind === "shock" && e.phase === "TERM_1")).toBe(true);
    expect(synthetic.some((e) => e.kind === "crisis" && e.crisisType === "GOLD_RUN")).toBe(true);
    expect(synthetic.some((e) => e.kind === "crisis" && e.crisisType === "EMPTY_SHELVES")).toBe(true);
    expect(synthetic.some((e) => e.kind === "crisis" && e.crisisType === "DEBT_SQUEEZE")).toBe(true);
  });

  it("falls back to synthetic deck when seed file path is missing", () => {
    const { events, source } = resolveFallbackEvents("/nonexistent/path/events.json");
    expect(source).toBe("synthetic");
    expect(events).toHaveLength(44);
    expect(events[0].id < events[events.length - 1].id).toBe(true);
  });
});
