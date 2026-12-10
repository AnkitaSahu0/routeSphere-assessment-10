/** Sandbox maps, notifications, and labels. Timeouts + retries, no live keys required. */

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 120 * 2 ** i));
    }
  }
  throw last;
}

export async function geocode(query: string) {
  const q = query.toLowerCase();
  const table: Record<string, { lat: number; lng: number; label: string }> = {
    chicago: { lat: 41.8781, lng: -87.6298, label: "Chicago, IL" },
    joliet: { lat: 41.525, lng: -88.0817, label: "Joliet, IL" },
    indianapolis: { lat: 39.7684, lng: -86.1581, label: "Indianapolis, IN" },
    louisville: { lat: 38.2527, lng: -85.7585, label: "Louisville, KY" },
    nashville: { lat: 36.1627, lng: -86.7816, label: "Nashville, TN" },
    memphis: { lat: 35.1495, lng: -90.049, label: "Memphis, TN" },
    dallas: { lat: 32.7767, lng: -96.797, label: "Dallas, TX" },
    columbus: { lat: 39.9612, lng: -82.9988, label: "Columbus, OH" },
  };
  const hit = Object.entries(table).find(([k]) => q.includes(k));
  if (!hit) {
    return { lat: 41.85, lng: -87.65, label: query, provider: "sandbox-geocode", degraded: true };
  }
  return { ...hit[1], provider: "sandbox-geocode", degraded: false };
}

export async function createLabel(shipment: { trackingCode: string; destName: string }) {
  return withRetry(async () => {
    if (process.env.LABEL_PROVIDER === "fail") throw new Error("label sandbox down");
    return {
      url: `/v1/labels/${shipment.trackingCode}.zpl`,
      trackingCode: shipment.trackingCode,
      dest: shipment.destName,
      provider: "sandbox-label",
    };
  });
}

export type NotifyInput = {
  channel: "email" | "sms" | "inapp";
  to: string;
  subject: string;
  body: string;
};

export async function sendNotification(input: NotifyInput) {
  return withRetry(async () => {
    if (process.env.NOTIFY_FAIL === "1") throw new Error("notification provider timeout");
    return { delivered: true, provider: "sandbox-notify", ...input };
  });
}
