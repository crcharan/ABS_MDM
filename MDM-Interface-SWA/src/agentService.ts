// ============================================================
// Master Data Manager – Direct Line Agent Service
// ============================================================
//
// Configuration (set in .env):
//   VITE_DIRECTLINE_SECRET   – Direct Line secret from Copilot Studio
//   VITE_TOKEN_ENDPOINT      – (optional) backend URL that issues tokens
//   VITE_DIRECTLINE_BASE     – (optional) override Direct Line base URL
//
// How to obtain your Direct Line secret:
//   1. Go to https://copilotstudio.microsoft.com
//   2. Open your agent → Settings → Channels
//   3. Select "Direct Line" or "Custom website"
//   4. Copy the Secret Key
//   5. Paste it as VITE_DIRECTLINE_SECRET in your .env file
// ============================================================

import { getAuthUser } from './authService';

const BASE =
  (import.meta.env.VITE_DIRECTLINE_BASE as string | undefined) ??
  'https://directline.botframework.com/v3/directline';

const SECRET = (import.meta.env.VITE_DIRECTLINE_SECRET as string | undefined) ?? '';
const TOKEN_EP = (import.meta.env.VITE_TOKEN_ENDPOINT as string | undefined) ?? '';

// ---- Internal Direct Line types ----------------------------

interface DLConversation {
  conversationId: string;
  token: string;
}

interface DLActivity {
  id: string;
  type: string;
  from: { id: string; role?: string };
  replyToId?: string;
  text?: string;
}

interface DLActivitySet {
  activities: DLActivity[];
  watermark: string;
}

// ---- Conversation state ------------------------------------

let convId: string | null = null;
let convToken: string | null = null;
let watermark: string | null = null;
/** IDs of every activity already processed — filters out stale/replayed activities
 *  regardless of whether the watermark cursor has regressed on a lagging server replica. */
const seenActivityIds = new Set<string>();

// ---- Internal helpers --------------------------------------

async function getAuthToken(): Promise<string> {
  if (TOKEN_EP) {
    const res = await fetch(TOKEN_EP, { method: 'POST' });
    if (!res.ok) throw new Error(`Token endpoint returned ${res.status}`);
    const data = (await res.json()) as { token: string };
    return data.token;
  }
  if (!SECRET) {
    throw new Error(
      'No Direct Line secret configured. Set VITE_DIRECTLINE_SECRET in your .env file.',
    );
  }
  return SECRET;
}

async function startConversation(): Promise<void> {
  const authToken = await getAuthToken();
  const res = await fetch(`${BASE}/conversations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to start conversation (${res.status}): ${body}`);
  }
  const conv = (await res.json()) as DLConversation;
  convId = conv.conversationId;
  convToken = conv.token;
  watermark = null;
}

async function ensureConversation(): Promise<void> {
  if (!convId || !convToken) {
    await startConversation();
  }
}

/**
 * Advance the watermark to "now" so the next poll only sees activities
 * that arrive AFTER this point.
 *
 * Critically: we request using the CURRENT watermark as baseline so that
 * Direct Line returns only activities after our last known position.
 * This guarantees the watermark only moves forward — a lagging server
 * replica can never reset it to an older value.
 */
async function snapshotWatermark(): Promise<void> {
  const url =
    `${BASE}/conversations/${convId}/activities` +
    (watermark ? `?watermark=${encodeURIComponent(watermark)}` : '');
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${convToken}` },
  });
  if (!res.ok) return;
  const set = (await res.json()) as DLActivitySet;
  if (set.watermark) watermark = set.watermark;
  // Mark every currently visible activity as seen so the next poll
  // ignores them even if the watermark resets on a lagging replica.
  for (const a of (set.activities ?? [])) {
    seenActivityIds.add(a.id);
  }
}

async function postActivity(text: string): Promise<string> {
  const res = await fetch(`${BASE}/conversations/${convId}/activities`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${convToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'message',
      from: {
        // Must be a static non-GUID string — if set to an AAD OID, Copilot Studio
        // attempts Integrated Authentication on Direct Line which is unsupported
        // and throws IntegratedAuthenticationNotSupportedInChannel.
        id: 'mdm-ui-user',
        name: (await getAuthUser())?.name || 'MDM User',
      },
      // Pass OID and email in channelData so Power Automate flows can forward them to the
      // Azure Function as callerObjectId for Dataverse impersonation (MSCRMCallerID).
      // Only include fields that have actual values — never send null, as Power Automate
      // expressions crash when they encounter an explicit null in channelData.
      channelData: Object.fromEntries(
        Object.entries({
          callerObjectId: (await getAuthUser())?.oid || undefined,
          callerEmail: (await getAuthUser())?.email || undefined,
        }).filter(([, v]) => v !== undefined)
      ),
      text,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Failed to send message (${res.status}): ${body}`);
  }
  // Direct Line returns { id: "<activityId>" } — we use this to match the reply
  const data = (await res.json()) as { id: string };
  return data.id;
}

async function pollForBotResponse(sentActivityId: string, timeoutMs = 60_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let wm = watermark;

  while (Date.now() < deadline) {
    const url =
      `${BASE}/conversations/${convId}/activities` +
      (wm ? `?watermark=${encodeURIComponent(wm)}` : '');

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${convToken}` },
    });
    if (!res.ok) throw new Error(`Polling failed (${res.status})`);

    const set = (await res.json()) as DLActivitySet;
    wm = set.watermark ?? wm;

    // Separate new activities from ones we've already processed.
    // This is the primary guard against replayed/stale activities
    // regardless of watermark consistency across server replicas.
    const allActivities = set.activities ?? [];
    const newActivities = allActivities.filter((a) => !seenActivityIds.has(a.id));
    for (const a of allActivities) seenActivityIds.add(a.id);

    // Prefer a reply that explicitly references our sent message (replyToId).
    // Fall back to any new bot message if the agent omits replyToId.
    const botReply =
      newActivities.find(
        (a) =>
          a.type === 'message' &&
          (a.from?.role === 'bot' || a.from?.id?.toLowerCase().includes('bot')) &&
          a.text &&
          a.replyToId === sentActivityId,
      ) ??
      newActivities.find(
        (a) =>
          a.type === 'message' &&
          (a.from?.role === 'bot' || a.from?.id?.toLowerCase().includes('bot')) &&
          a.text,
      );

    if (botReply) {
      watermark = wm;
      if (import.meta.env.DEV) {
        console.log(`[MDM] reply id=${botReply.id} replyToId=${botReply.replyToId ?? 'n/a'} sentId=${sentActivityId}`);
      }
      return botReply.text!;
    }

    await new Promise<void>((r) => setTimeout(r, 1_200));
  }

  throw new Error(
    'The agent did not respond within the expected time. Please try again.',
  );
}

// ---- Public API --------------------------------------------

/**
 * Send a plain-text message to the Copilot agent and return the agent's reply.
 * A Direct Line conversation is started automatically on first call.
 */
export async function sendMessage(text: string): Promise<string> {
  await ensureConversation();
  await snapshotWatermark();       // advance watermark BEFORE posting
  const sentId = await postActivity(text);  // capture sent message ID
  const reply = await pollForBotResponse(sentId);  // match reply by replyToId
  if (import.meta.env.DEV) {
    console.group(`%c[MDM Agent] "${text}"`, 'color:#2563eb;font-weight:700');
    console.log('%cRaw reply:', 'color:#059669;font-weight:600', reply);
    console.groupEnd();
  }
  return reply;
}

/**
 * Extract the first JSON array or object found in a raw agent response string.
 * Handles markdown code fences, leading prose, and trailing text gracefully.
 * Throws if no valid JSON structure can be found or parsed.
 */
export function extractJson<T>(response: string): T {
  // 1. Try markdown code fence: ```json ... ``` or ``` ... ```
  const fenceMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    try {
      return JSON.parse(fenceMatch[1].trim()) as T;
    } catch {
      // fall through to bracket search
    }
  }

  // 2. Locate the first [ or { character
  const bracketPos = response.indexOf('[');
  const bracePos = response.indexOf('{');

  if (bracketPos === -1 && bracePos === -1) {
    // No JSON at all — surface the bot's message directly so the user sees
    // the real error (e.g. "SystemError" from Copilot Studio) instead of a
    // cryptic "No JSON found" message.
    throw new Error(response.trim() || 'The agent returned an empty response.');
  }

  let startIdx: number;
  if (bracketPos === -1) {
    startIdx = bracePos;
  } else if (bracePos === -1) {
    startIdx = bracketPos;
  } else {
    startIdx = Math.min(bracketPos, bracePos);
  }

  // 3. Walk forward tracking balanced brackets/braces (respecting strings)
  let depth = 0;
  let inString = false;
  let escape = false;
  let endIdx = -1;

  for (let i = startIdx; i < response.length; i++) {
    const ch = response[i];

    if (escape) { escape = false; continue; }
    if (ch === '\\' && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;

    if (ch === '[' || ch === '{') {
      depth++;
    } else if (ch === ']' || ch === '}') {
      depth--;
      if (depth === 0) { endIdx = i; break; }
    }
  }

  if (endIdx === -1) {
    throw new Error(
      `Malformed JSON in agent response:\n${response.slice(0, 300)}`,
    );
  }

  const raw = response.slice(startIdx, endIdx + 1);

  // 4. Attempt to parse; on failure try a light JSON repair (unquoted keys,
  //    single-quoted strings, trailing commas) then retry.
  const attempts = [raw, repairJson(raw)];
  for (const attempt of attempts) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(attempt);
    } catch {
      continue; // parse failed — try repaired version
    }

    // Detect JSON-RPC envelope: { jsonrpc, id, result | error }
    // The Azure Function wraps every response in this format so Copilot
    // Studio can pass it through as-is and the UI handles success/error.
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      'jsonrpc' in (parsed as object)
    ) {
      const rpc = parsed as Record<string, unknown>;
      // Error envelope → surface the Dataverse/validation message directly
      if (rpc.error) {
        const err = rpc.error as { message?: string };
        throw new Error(err?.message ?? JSON.stringify(rpc.error));
      }
      // Success envelope → unwrap result so callers get the payload directly
      if ('result' in rpc) {
        return rpc.result as T;
      }
    }

    return parsed as T;
  }

  throw new Error(
    `Failed to parse JSON from agent response.\nExtracted: ${raw.slice(0, 300)}`,
  );
}

/**
 * Light JSON repair:
 * - Quotes unquoted object keys  (e.g.  key: → "key":)
 * - Converts single-quoted strings to double-quoted
 * - Removes trailing commas before ] or }
 */
function repairJson(json: string): string {
  let s = json;

  // Single-quoted strings → double-quoted (handle escaped single quotes inside)
  s = s.replace(/'((?:[^'\\]|\\.)*)'/g, (_m, inner: string) => {
    // Escape any unescaped double-quotes inside the string, then wrap
    return '"' + inner.replace(/\\\'/, "'").replace(/"/g, '\\"') + '"';
  });

  // Unquoted object keys: match  { key:  or  , key:
  // Only matches plain identifiers (letters/digits/_/$) not already quoted
  s = s.replace(/([{,]\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)(\s*:)/g, (_m, before, key, after) => {
    return `${before}"${key}"${after}`;
  });

  // Trailing commas before ] or }
  s = s.replace(/,\s*([}\]])/g, '$1');

  return s;
}

/**
 * Reset the Direct Line conversation.
 * Call this when the user starts a new operation to ensure a clean context.
 */
export function resetConversation(): void {
  convId = null;
  convToken = null;
  watermark = null;
  seenActivityIds.clear();
}
