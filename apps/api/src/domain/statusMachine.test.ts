import { describe, expect, it } from "vitest";
import { allowedNext, assertTransition } from "./statusMachine.js";

describe("shipment status lifecycle", () => {
  it("allows a booked shipment to be assigned and records the next actions", () => {
    expect(allowedNext("BOOKED")).toContain("ASSIGNED");
    expect(() => assertTransition("BOOKED", "ASSIGNED")).not.toThrow();
  });

  it("prevents a delivered shipment from being reopened", () => {
    expect(allowedNext("DELIVERED")).toEqual([]);
    expect(() => assertTransition("DELIVERED", "IN_TRANSIT")).toThrow(/Cannot move/);
  });
});
