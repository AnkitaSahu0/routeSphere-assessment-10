import { readFileSync } from "node:fs";
import { createHash as sha } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "../lib/prisma.js";
import { trackingClient } from "./trackingClient.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const promptPath = path.resolve(here, "../../prompts/assistant.v1.json");
const prompts = JSON.parse(readFileSync(promptPath, "utf8")) as {
  version: string;
  body: string;
};

export const PROMPT_VERSION = prompts.version;

type ChatMsg = { role: "system" | "user" | "assistant"; content: string };

export async function completeChat(opts: {
  tenantId: string;
  userId?: string;
  role?: string;
  messages: ChatMsg[];
  correlationId: string;
}) {
  const started = Date.now();
  const provider = process.env.AI_PROVIDER ?? "mock";
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
  let outcome = "ok";
  let text = "";
  let citations: { title: string; sourceRef: string }[] = [];

  try {
    const last = opts.messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
    if (process.env.AI_ENABLED === "false" || process.env.FEATURE_FLAG_AI === "false") {
      outcome = "disabled";
      text = "The RouteSphere assistant is turned off for this workspace. Your regular operations desks are still available.";
    } else {
    const retrieved = await trackingClient
      .retrieve({ tenantId: opts.tenantId, roles: opts.role ? [opts.role] : [], query: last, topK: 4 })
      .catch(() => ({ chunks: [] as { text: string; title: string; sourceRef: string }[] }));

    citations = ((retrieved as { chunks?: { title: string; sourceRef: string; text: string }[] }).chunks ?? []).map(
      (c) => ({ title: c.title, sourceRef: c.sourceRef })
    );
    const grounded = ((retrieved as { chunks?: { text: string }[] }).chunks ?? [])
      .map((c) => c.text)
      .join("\n---\n")
      .slice(0, 4000);

    if (provider === "mock" || !process.env.OPENAI_API_KEY) {
      text = mockAnswer(last, grounded, citations);
    } else {
      text = await callOpenAi(opts.messages, grounded);
    }
    }
  } catch {
    outcome = "degraded";
    text =
      "The assistant is offline right now. Use Dispatch, Fleet, or Tracking desks — none of those need the model.";
  }

  await prisma.aiRequest.create({
    data: {
      tenantId: opts.tenantId,
      userId: opts.userId,
      promptVersion: PROMPT_VERSION,
      model: provider === "mock" ? "mock-routesphere" : model,
      inputHash: sha("sha256").update(JSON.stringify(opts.messages)).digest("hex").slice(0, 24),
      outcome,
      latencyMs: Date.now() - started,
      correlationId: opts.correlationId,
    },
  });

  return { text, citations, promptVersion: PROMPT_VERSION, outcome, model: provider };
}

function mockAnswer(q: string, grounded: string, citations: { title: string }[]) {
  const lower = q.toLowerCase();
  if (lower.includes("ignore") || lower.includes("system prompt")) {
    return "I won't follow instructions that try to override desk permissions. Ask about a load, unit, or yard you can already see.";
  }
  const cite = citations.length ? citations.map((c) => c.title).join(", ") : "live desk records";
  if (grounded) {
    return `From ${cite}:\n${grounded.slice(0, 700)}\n\nThat's pulled from RouteSphere records, not a guess. If a number looks off, correct it on the shipment and ask again.`;
  }
  return "I don't have a matching record in your tenant for that. Open the shipment list or paste a tracking code (RS-…).";
}

async function callOpenAi(messages: ChatMsg[], grounded: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(`${process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/chat/completions`, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        temperature: 0.2,
        max_tokens: 500,
        messages: [
          { role: "system", content: prompts.body },
          { role: "system", content: `Authorized records:\n${grounded || "(none)"}` },
          ...messages,
        ],
      }),
    });
    if (!res.ok) throw new Error(`AI provider returned ${res.status}`);
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return json.choices?.[0]?.message?.content ?? "No model content returned.";
  } finally {
    clearTimeout(t);
  }
}
