#!/usr/bin/env node
/**
 * compact-session.mjs — Trigger LLM-based compaction on ByteFang's main session.
 *
 * Connects to the OpenClaw gateway WebSocket and sends `/compact` via the
 * chat.send RPC, which goes through the full command handler pipeline.
 *
 * Usage:
 *   # Run from host via docker exec:
 *   docker exec openclaw-openclaw-gateway-1 \
 *     node /home/node/.openclaw/compact-session.mjs
 *
 *   # With custom instructions:
 *   docker exec openclaw-openclaw-gateway-1 \
 *     node /home/node/.openclaw/compact-session.mjs \
 *     "focus on key decisions and open tasks only"
 *
 * Environment:
 *   OPENCLAW_GATEWAY_TOKEN — gateway auth token (required)
 *   GATEWAY_URL            — gateway WebSocket URL (default: ws://127.0.0.1:18789)
 *   SESSION_KEY            — session to compact (default: agent:main:main)
 *   POLL_INTERVAL_MS       — how often to poll for completion (default: 5000)
 *   TIMEOUT_MS             — max wait time in ms (default: 600000 = 10 min)
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const GATEWAY_URL = process.env.GATEWAY_URL || "ws://127.0.0.1:18789";
const TOKEN = process.env.OPENCLAW_GATEWAY_TOKEN;
const SESSION_KEY = process.env.SESSION_KEY || "agent:main:main";
const TIMEOUT_MS = parseInt(process.env.TIMEOUT_MS || "600000", 10);
const POLL_INTERVAL_MS = parseInt(process.env.POLL_INTERVAL_MS || "5000", 10);

// Custom compaction instructions from argv
const customInstructions = process.argv.slice(2).join(" ").trim();
const compactMessage = customInstructions
  ? `/compact ${customInstructions}`
  : "/compact";

if (!TOKEN) {
  console.error("Error: OPENCLAW_GATEWAY_TOKEN is required");
  process.exit(1);
}

const log = (msg) => console.log(`[compact] ${new Date().toISOString()} ${msg}`);

/**
 * Read the current session token count from the sessions.json store.
 */
function readTokenCount() {
  try {
    const data = JSON.parse(
      readFileSync("/home/node/.openclaw/agents/main/sessions/sessions.json", "utf-8")
    );
    const entry = data[SESSION_KEY];
    return {
      totalTokens: entry?.totalTokens ?? 0,
      compactionCount: entry?.compactionCount ?? 0,
    };
  } catch {
    return { totalTokens: 0, compactionCount: 0 };
  }
}

function connectAndCompact() {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => {
      ws.close();
      reject(new Error(`Timed out after ${TIMEOUT_MS}ms`));
    }, TIMEOUT_MS);

    const pending = new Map();
    let connected = false;

    const ws = new WebSocket(GATEWAY_URL);

    function sendRequest(method, params) {
      const id = randomUUID();
      return new Promise((res, rej) => {
        pending.set(id, { resolve: res, reject: rej });
        ws.send(JSON.stringify({ type: "req", id, method, params }));
      });
    }

    ws.addEventListener("open", () => {
      log(`connected to ${GATEWAY_URL}`);
    });

    ws.addEventListener("message", async (event) => {
      const raw = typeof event.data === "string" ? event.data : event.data.toString();
      let frame;
      try {
        frame = JSON.parse(raw);
      } catch {
        return;
      }

      // Handle connect.challenge event
      if (frame.event === "connect.challenge") {
        log("received connect challenge, authenticating...");
        try {
          await sendRequest("connect", {
            minProtocol: 3,
            maxProtocol: 3,
            client: {
              id: "cli",
              displayName: "compact-session",
              version: "1.0.0",
              platform: "linux",
              mode: "cli",
            },
            auth: { token: TOKEN },
            role: "operator",
            scopes: ["operator.admin"],
            caps: [],
          });
          connected = true;

          // Record pre-compaction state
          const before = readTokenCount();
          log(`before: ${before.totalTokens} tokens, ${before.compactionCount} compactions`);
          log(`sending: ${compactMessage}`);

          // Send the compact command via chat.send
          const idempotencyKey = `compact-${randomUUID()}`;
          await sendRequest("chat.send", {
            sessionKey: SESSION_KEY,
            message: compactMessage,
            idempotencyKey,
          });

          // The /compact command runs synchronously inside the gateway.
          // chat.send returns "started" immediately, but compaction
          // completes on the server side. Poll the session store to
          // detect when compactionCount increments.
          log("compact dispatched, polling for completion...");

          const targetCount = before.compactionCount + 1;
          const pollStart = Date.now();

          const poll = setInterval(() => {
            const now = readTokenCount();
            if (now.compactionCount >= targetCount) {
              clearInterval(poll);
              clearTimeout(deadline);
              const elapsed = ((Date.now() - pollStart) / 1000).toFixed(1);
              log(`done in ${elapsed}s: ${before.totalTokens} → ${now.totalTokens} tokens (compaction #${now.compactionCount})`);
              ws.close();
              resolve({
                before: before.totalTokens,
                after: now.totalTokens,
                compactionCount: now.compactionCount,
              });
            }
          }, POLL_INTERVAL_MS);

        } catch (err) {
          clearTimeout(deadline);
          ws.close();
          reject(err);
        }
        return;
      }

      // Handle RPC responses
      if (frame.id && pending.has(frame.id)) {
        const p = pending.get(frame.id);
        pending.delete(frame.id);
        if (frame.ok === false || frame.error) {
          p.reject(new Error(frame.error?.message || JSON.stringify(frame.error)));
        } else {
          p.resolve(frame.result ?? frame);
        }
        return;
      }

      // Log chat events for this session
      if (frame.event === "chat" && frame.data?.sessionKey === SESSION_KEY) {
        const kind = frame.data.kind || "event";
        const text = frame.data.text || frame.data.payload?.text || "";
        if (text) {
          log(`[${kind}] ${text.slice(0, 200)}`);
        }
      }
    });

    ws.addEventListener("error", (err) => {
      clearTimeout(deadline);
      reject(err instanceof Error ? err : new Error(String(err)));
    });

    ws.addEventListener("close", (event) => {
      clearTimeout(deadline);
      if (!connected) {
        reject(new Error(`WebSocket closed before auth (code=${event.code})`));
      }
    });
  });
}

log(`compacting session "${SESSION_KEY}"`);
try {
  const result = await connectAndCompact();
  log(`success: ${result.before} → ${result.after} tokens`);
  process.exit(0);
} catch (err) {
  log(`error: ${err.message}`);
  process.exit(1);
}
