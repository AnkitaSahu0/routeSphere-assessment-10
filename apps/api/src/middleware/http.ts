import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { requestId } from "../lib/ids.js";
import { verifyAccess, type TokenUser } from "../lib/auth.js";
import type { Role } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: TokenUser;
    }
  }
}

export function attachRequestId(req: Request, res: Response, next: NextFunction) {
  req.requestId = (req.headers["x-request-id"] as string) || requestId();
  res.setHeader("x-request-id", req.requestId);
  next();
}

export function auth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : req.cookies?.rs_access;
  if (!token) {
    throw new AppError(401, "unauthenticated", "Sign in required.");
  }
  req.user = verifyAccess(token);
  next();
}

export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : req.cookies?.rs_access;
  if (token) {
    try {
      req.user = verifyAccess(token);
    } catch {
      /* public tracking still works */
    }
  }
  next();
}

export function roles(...allowed: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new AppError(401, "unauthenticated", "Sign in required.");
    if (!allowed.includes(req.user.role)) {
      throw new AppError(403, "forbidden", "You do not have access to this desk.");
    }
    next();
  };
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const appErr = err instanceof AppError ? err : null;
  const validation = !!(err && typeof err === "object" && "name" in err && err.name === "ZodError");
  const uniqueConflict = !!(err && typeof err === "object" && "code" in err && err.code === "P2002");
  const status = appErr?.status ?? (validation ? 422 : uniqueConflict ? 409 : 500);
  const code = appErr?.code ?? (validation ? "validation_error" : uniqueConflict ? "already_exists" : "internal");
  const message =
    status >= 500 ? "Something went wrong on our side. Ops has the request id." : appErr?.message ?? (validation ? "Please check the information and try again." : uniqueConflict ? "That record already exists." : "Request failed.");

  logger.error({
    err: status >= 500 ? err : undefined,
    code,
    status,
    requestId: req.requestId,
    path: req.path,
  });

  res.status(status).json({
    ok: false,
    error: { code, message, details: appErr?.details },
    meta: { requestId: req.requestId, apiVersion: "v1" },
  });
}
