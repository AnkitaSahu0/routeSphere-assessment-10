import type { IncomingMessage, ServerResponse } from "node:http";
import app from "../src/index.js";

export default function handler(req: IncomingMessage, res: ServerResponse) {
  req.url = req.url?.replace(/^\/api(?=\/|$)/, "") || "/";
  return app(req as never, res as never);
}
