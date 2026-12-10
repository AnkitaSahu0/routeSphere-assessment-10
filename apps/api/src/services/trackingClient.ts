const BASE = process.env.TRACKING_URL ?? "http://localhost:8000";
const SECRET = process.env.TRACKING_SHARED_SECRET ?? "change-me-service-secret";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        "x-service-key": SECRET,
        ...(init?.headers ?? {}),
      },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw Object.assign(new Error(body.detail ?? "Tracking service error"), { status: res.status, body });
    }
    return body as T;
  } finally {
    clearTimeout(t);
  }
}

export const trackingClient = {
  health: () => call<{ status: string }>("/health"),
  ingest: (payload: unknown) => call("/v1/gps/events", { method: "POST", body: JSON.stringify(payload) }),
  latest: (vehicleId: string, tenantId: string) => call(`/v1/positions/${vehicleId}?tenant_id=${encodeURIComponent(tenantId)}`),
  eta: (shipmentId: string, tenantId: string) => call(`/v1/eta/${shipmentId}?tenant_id=${encodeURIComponent(tenantId)}`),
  fleetReport: (tenantId: string) => call(`/v1/fleet/report?tenantId=${tenantId}`),
  optimize: (payload: unknown) => call("/v1/routes/optimize", { method: "POST", body: JSON.stringify(payload) }),
  retrieve: (payload: unknown) => call("/v1/ai/retrieve", { method: "POST", body: JSON.stringify(payload) }),
  ask: (payload: unknown) => call("/v1/ai/ask", { method: "POST", body: JSON.stringify(payload) }),
  ingestKnowledge: (payload: unknown) =>
    call("/v1/ai/ingest", { method: "POST", body: JSON.stringify(payload) }),
};
