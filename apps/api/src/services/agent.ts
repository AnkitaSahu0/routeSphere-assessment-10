import { prisma } from "../lib/prisma.js";
import { fail } from "../lib/errors.js";
import { assertTransition } from "../domain/statusMachine.js";
import type { TokenUser } from "../lib/auth.js";

const TOOLS = [
  {
    name: "lookup_shipment",
    description: "Read a shipment by tracking code",
    write: false,
    schema: { trackingCode: "string" },
  },
  {
    name: "propose_status_change",
    description: "Propose a shipment status change; requires dispatcher approval",
    write: true,
    schema: { shipmentId: "string", toStatus: "string", reason: "string" },
  },
] as const;

export function toolCatalog() {
  return TOOLS;
}

export async function startDispatchAgent(user: TokenUser, trackingCode: string, goal: string) {
  const shipment = await prisma.shipment.findFirst({
    where: { tenantId: user.tenantId, trackingCode },
  });
  if (!shipment) fail(404, "not_found", "No shipment with that tracking code.");

  const run = await prisma.agentRun.create({
    data: {
      tenantId: user.tenantId,
      userId: user.sub,
      kind: "delayed_load_recovery",
      status: "AWAITING_APPROVAL",
      state: {
        node: "propose",
        goal,
        shipmentId: shipment.id,
        trackingCode,
        iteration: 1,
        maxIter: 4,
      },
    },
  });

  const proposed = {
    tool: "propose_status_change",
    shipmentId: shipment.id,
    fromStatus: shipment.status,
    toStatus: shipment.status === "DELAYED" ? "IN_TRANSIT" : "DELAYED",
    reason: goal,
  };

  const approval = await prisma.agentApproval.create({
    data: { runId: run.id, proposed },
  });

  return { run, approval, tools: TOOLS };
}

export async function decideApproval(user: TokenUser, approvalId: string, approved: boolean) {
  if (user.role !== "DISPATCHER" && user.role !== "FLEET_ADMIN") {
    fail(403, "forbidden", "Only dispatch can approve agent writes.");
  }
  const approval = await prisma.agentApproval.findUnique({ where: { id: approvalId }, include: { run: true } });
  if (!approval || approval.run.tenantId !== user.tenantId) fail(404, "not_found", "Approval not found.");
  if (approval.approved !== null) fail(409, "already_decided", "This approval was already decided.");

  await prisma.$transaction(async (tx) => {
    await tx.agentApproval.update({
      where: { id: approvalId },
      data: { approved, decidedById: user.sub, decidedAt: new Date() },
    });
    if (!approved) {
      await tx.agentRun.update({
        where: { id: approval.runId },
        data: { status: "CANCELLED", checkpoint: { node: "rejected" } },
      });
      return;
    }
    const p = approval.proposed as { shipmentId: string; toStatus: string; reason: string };
    const ship = await tx.shipment.findUnique({ where: { id: p.shipmentId } });
    if (!ship) return;
    assertTransition(ship.status, p.toStatus as typeof ship.status);
    await tx.statusEvent.create({
      data: {
        shipmentId: ship.id,
        fromStatus: ship.status,
        toStatus: p.toStatus as typeof ship.status,
        reason: `agent:${p.reason}`,
        actorId: user.sub,
      },
    });
    await tx.shipment.update({
      where: { id: ship.id },
      data: { status: p.toStatus as typeof ship.status },
    });
    await tx.agentRun.update({
      where: { id: approval.runId },
      data: { status: "SUCCEEDED", checkpoint: { node: "applied", idempotent: true } },
    });
    await tx.auditEvent.create({
      data: {
        tenantId: user.tenantId,
        userId: user.sub,
        action: "agent.approve",
        entity: "shipment",
        entityId: ship.id,
        meta: { approvalId, toStatus: p.toStatus },
      },
    });
  });

  return prisma.agentRun.findUnique({ where: { id: approval.runId }, include: { approvals: true } });
}
