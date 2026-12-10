import type { ShipmentStatus } from "@prisma/client";
import { fail } from "../lib/errors.js";

const EDGES: Record<ShipmentStatus, ShipmentStatus[]> = {
  DRAFT: ["BOOKED", "CANCELLED"],
  BOOKED: ["ASSIGNED", "CANCELLED"],
  ASSIGNED: ["PICKED_UP", "CANCELLED", "DELAYED"],
  PICKED_UP: ["IN_TRANSIT", "AT_WAREHOUSE", "DELAYED", "FAILED"],
  IN_TRANSIT: ["AT_WAREHOUSE", "OUT_FOR_DELIVERY", "DELAYED", "FAILED"],
  AT_WAREHOUSE: ["OUT_FOR_DELIVERY", "IN_TRANSIT", "DELAYED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "FAILED", "DELAYED"],
  DELAYED: ["IN_TRANSIT", "OUT_FOR_DELIVERY", "AT_WAREHOUSE", "FAILED", "CANCELLED"],
  DELIVERED: [],
  FAILED: ["BOOKED"],
  CANCELLED: [],
};

export function assertTransition(from: ShipmentStatus, to: ShipmentStatus) {
  if (!EDGES[from].includes(to)) {
    fail(409, "illegal_transition", `Cannot move a ${from} shipment to ${to}.`);
  }
}

export function allowedNext(from: ShipmentStatus) {
  return EDGES[from];
}
