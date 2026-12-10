import type { Role } from "@prisma/client";
import { fail } from "./errors.js";
import type { TokenUser } from "./auth.js";

export function sameTenant(user: TokenUser, tenantId: string) {
  if (user.tenantId !== tenantId) fail(403, "tenant_mismatch", "Record belongs to another operation.");
}

export function canSeeLocationHistory(role: Role) {
  return role === "FLEET_ADMIN" || role === "DISPATCHER";
}

export function assertCustomerShipment(user: TokenUser, customerId: string | null) {
  if (user.role === "CUSTOMER" && customerId !== user.sub) {
    fail(403, "forbidden", "That freight is not on your account.");
  }
}

export function assertDriverSelf(user: TokenUser, driverUserId: string) {
  if (user.role === "DRIVER" && driverUserId !== user.sub) {
    fail(403, "forbidden", "You can only work your own assigned loads.");
  }
}
