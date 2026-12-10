import type { Response } from "express";

export function ok<T>(res: Response, data: T, meta?: Record<string, unknown>) {
  return res.json({ ok: true, data, meta: meta ?? {} });
}

export function page<T>(res: Response, items: T[], total: number, limit: number, offset: number) {
  return res.json({
    ok: true,
    data: items,
    meta: { total, limit, offset, hasMore: offset + items.length < total },
  });
}
