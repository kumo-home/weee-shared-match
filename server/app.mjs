const SHARE_PATH = /^\/(?:[a-z]{2,3}\/)?weeebates\/share\/grocery\/landing\/([a-z0-9]{8,64})\/?$/i;
const HOSTS = new Set(["weee.com", "www.weee.com", "sayweee.com", "www.sayweee.com"]);
const DAY = 86_400_000;
const IMPORT_LIMIT = 20;
const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/;

export function parseShareUrl(value) {
  try {
    const url = new URL(value);
    const match = url.pathname.match(SHARE_PATH);
    if (url.protocol !== "https:" || !HOSTS.has(url.hostname) || !match) return null;
    const id = match[1].toLowerCase();
    return { id, url: `https://www.weee.com/zh/weeebates/share/grocery/landing/${id}` };
  } catch { return null; }
}

export function normalizeName(value) {
  return String(value || "").normalize("NFKC").toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[，,。.!！?？:：;；()（）\[\]{}]/g, " ")
    .replace(/\s+/g, " ").trim();
}

export function parseSubmission(value) {
  const share = parseShareUrl(value?.url);
  if (!share || !Array.isArray(value?.productNames) || value.productNames.length < 1 || value.productNames.length > 20) return null;
  const products = new Map();
  for (const rawName of value.productNames) {
    if (typeof rawName !== "string") return null;
    const name = rawName.replace(/\s+/g, " ").trim();
    const key = normalizeName(name);
    if (name.length < 2 || name.length > 180 || key.length < 2 || /[\x00-\x1f\x7f]/.test(name)) return null;
    products.set(key, { nameKey: key, displayName: name });
  }
  if (!products.size) return null;
  return { id: share.id, products: [...products.values()] };
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "x-content-type-options": "nosniff", ...extraHeaders
  } });
}

async function readJson(request, maxBytes = 8192) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  if (Number(request.headers.get("content-length")) > maxBytes) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const text = new TextDecoder().decode(bytes);
  try { return JSON.parse(text); } catch { return null; }
}

function equalSecret(supplied, expected) {
  if (!expected || supplied.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < supplied.length; i++) difference |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

function authorized(request, adminKey) {
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /, "") || "";
  return equalSecret(supplied, adminKey);
}

// Batch import for trusted server-side sources. All entries must be valid, or nothing is written.
function parseImportBatch(body, currentTime) {
  if (!Array.isArray(body?.shares) || body.shares.length < 1 || body.shares.length > IMPORT_LIMIT) return null;
  const entries = [];
  for (const value of body.shares) {
    if (!Array.isArray(value?.productNames) || value.productNames.some(name => typeof name !== "string")) return null;
    const share = parseSubmission(value);
    if (!share) return null;
    let submittedAt = currentTime;
    if (value.postedAt !== undefined) {
      if (typeof value.postedAt !== "string" || !ISO_TIME.test(value.postedAt)) return null;
      submittedAt = Date.parse(value.postedAt);
      if (!Number.isFinite(submittedAt) || submittedAt > currentTime + 300_000 || submittedAt + 2 * DAY <= currentTime) return null;
    }
    let expiresAt = submittedAt + 2 * DAY;
    if (value.expiresAt !== undefined) {
      if (!Number.isSafeInteger(value.expiresAt) || value.expiresAt <= currentTime) return null;
      expiresAt = Math.min(expiresAt, value.expiresAt);
    }
    entries.push({ ...share, submittedAt, expiresAt });
  }
  return entries;
}

// allowSubmission(request) gates the two public write endpoints (per-client rate limit).
export function createApp({ repository, verifyHuman, adminKey, importKey, now = Date.now, allowSubmission = async () => true }) {
  return async function handle(request) {
    const url = new URL(request.url);
    try {
      if (request.method === "GET" && url.pathname === "/api/v1/catalog") {
        const after = url.searchParams.get("after") || "";
        if (after && !/^[a-z0-9]{8,64}$/.test(after)) return json({ error: "invalid_cursor" }, 400);
        const { items, nextCursor } = await repository.catalog(after, now(), 100);
        return json({ version: 1, items, nextCursor }, 200, { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" });
      }
      if (request.method === "POST" && url.pathname === "/api/v1/import") {
        if (!importKey) return json({ error: "import_not_configured" }, 503);
        if (!authorized(request, importKey)) return json({ error: "unauthorized" }, 401);
        const entries = parseImportBatch(await readJson(request, 32_768), now());
        if (!entries) return json({ error: "invalid_import_batch" }, 400);
        const results = [];
        for (const entry of entries) results.push({ id: entry.id, state: await repository.publish(entry) });
        return json({ created: results.filter(x => x.state === "created" || x.state === "activated").length,
          duplicates: results.filter(x => x.state === "duplicate").length,
          rejected: results.filter(x => x.state === "rejected").length, results });
      }
      if (request.method === "POST" && url.pathname === "/api/v1/shares") {
        const origin = request.headers.get("origin");
        const fromPage = origin === url.origin;
        const fromExtension = /^chrome-extension:\/\/[a-p]{32}$/.test(origin || "") ||
          (!origin && request.headers.get("x-weee-match-extension") === "1");
        if (!fromPage && !fromExtension) return json({ error: "invalid_origin" }, 403);
        if (!await allowSubmission(request)) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
        const body = await readJson(request);
        const share = parseSubmission(body);
        if (!share) return json({ error: "invalid_share" }, 400);
        if (fromPage) {
          if (typeof body.turnstileToken !== "string" || body.turnstileToken.length > 2048 ||
              !await verifyHuman(body.turnstileToken)) return json({ error: "verification_failed" }, 403);
        }
        const submittedAt = now();
        if (body.expiresAt !== undefined && (!Number.isSafeInteger(body.expiresAt) || body.expiresAt <= submittedAt ||
            body.expiresAt > submittedAt + 2 * DAY + 300_000)) return json({ error: "invalid_expiry" }, 400);
        const expiresAt = Math.min(submittedAt + 2 * DAY, body.expiresAt || Infinity);
        const result = await repository.publish({ ...share, submittedAt, expiresAt });
        if (result === "rejected") return json({ error: "share_rejected" }, 409);
        return result === "duplicate" ? json({ id: share.id, state: "active", alreadyShared: true }, 200) :
          json({ id: share.id, state: "active", alreadyShared: false }, 201);
      }
      if (request.method === "POST" && url.pathname === "/api/v1/submissions") {
        if (request.headers.get("origin") !== url.origin) return json({ error: "invalid_origin" }, 403);
        if (!await allowSubmission(request)) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
        const body = await readJson(request);
        const submission = parseSubmission(body);
        if (!submission || typeof body?.turnstileToken !== "string" || body.turnstileToken.length > 2048) return json({ error: "invalid_submission" }, 400);
        if (!await verifyHuman(body.turnstileToken)) return json({ error: "verification_failed" }, 403);
        const submittedAt = now();
        const result = await repository.submit({ ...submission, submittedAt, expiresAt: submittedAt + 7 * DAY });
        return result === "duplicate" ? json({ error: "already_submitted" }, 409) : json({ id: submission.id, state: "pending" }, 202);
      }
      if (url.pathname.startsWith("/api/v1/admin/")) {
        if (!authorized(request, adminKey)) return json({ error: "unauthorized" }, 401);
        if (request.method === "GET" && url.pathname === "/api/v1/admin/submissions") {
          return json({ items: await repository.pending(now()) });
        }
        const match = url.pathname.match(/^\/api\/v1\/admin\/submissions\/([a-z0-9]{8,64})\/(approve|reject)$/);
        if (request.method === "POST" && match) {
          const changed = await repository.review(match[1], match[2] === "approve" ? "active" : "rejected", now());
          return changed ? json({ id: match[1], state: match[2] === "approve" ? "active" : "rejected" }) : json({ error: "not_found_or_expired" }, 404);
        }
      }
      return json({ error: "not_found" }, 404);
    } catch (error) {
      console.error("Shared API failure", error);
      return json({ error: "server_error" }, 500);
    }
  };
}
