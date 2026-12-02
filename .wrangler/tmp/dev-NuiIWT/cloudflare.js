var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// security/tokens.mjs
var encoder = new TextEncoder();
var encode = /* @__PURE__ */ __name((bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "encode");
function decode(text) {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw Error("token encoding");
  const raw = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - text.length % 4) % 4));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
__name(decode, "decode");
async function tokenKey(secret) {
  if (typeof secret !== "string" || secret.length < 32) throw Error("Admission secret is not configured");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
__name(tokenKey, "tokenKey");
async function signToken(secret, payload) {
  const body = encode(encoder.encode(JSON.stringify(payload))), key = await tokenKey(secret);
  return body + "." + encode(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body))));
}
__name(signToken, "signToken");
async function verifyToken(secret, token) {
  try {
    if (typeof token !== "string" || token.length > 2048) return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const key = await tokenKey(secret);
    if (!await crypto.subtle.verify("HMAC", key, decode(parts[1]), encoder.encode(parts[0]))) return null;
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(decode(parts[0])));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}
__name(verifyToken, "verifyToken");
async function privateDigest(secret, text) {
  const key = await tokenKey(secret);
  return encode(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(text))));
}
__name(privateDigest, "privateDigest");
function bearer(request) {
  const value = request.headers?.get ? request.headers.get("authorization") : request.headers?.authorization;
  return typeof value === "string" && value.startsWith("Bearer ") ? value.slice(7) : "";
}
__name(bearer, "bearer");
function validLifetime(claims, now, maxSeconds) {
  return Number.isSafeInteger(claims.iat) && Number.isSafeInteger(claims.exp) && claims.iat <= now && claims.exp > now && claims.exp > claims.iat && claims.exp - claims.iat <= maxSeconds;
}
__name(validLifetime, "validLifetime");

// worker/admission.js
var admissionOrigin = "https://valoprac.trade";
function admissionReply(status, body = null) {
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" } });
}
__name(admissionReply, "admissionReply");
function validAdmissionRequest(request) {
  return new URL(request.url).origin === admissionOrigin && request.headers.get("origin") === admissionOrigin && request.headers.get("sec-fetch-site") === "same-origin";
}
__name(validAdmissionRequest, "validAdmissionRequest");

// worker/usage.js
var publicOrigin = "https://valoprac.trade";
var knownPages = /* @__PURE__ */ new Set([
  "/",
  "/training",
  "/maps",
  "/weapons",
  "/aim",
  "/statistics",
  "/settings",
  "/tools",
  "/results",
  "/unreal",
  "/guide",
  "/valorant-aim-trainer",
  "/aim-methodology",
  "/footsteps",
  "/tactical-guide"
]);
var channels = /* @__PURE__ */ new Set(["google", "bing", "naver", "daum", "other-search", "chatgpt", "youtube", "discord", "social", "external", "unknown"]);
var sessionId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
var maxBodyBytes = 512;
function network(request) {
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) return null;
  const v4 = ip.split(".");
  if (v4.length === 4 && v4.every((x) => /^\d{1,3}$/.test(x) && +x <= 255)) return v4.map(Number).join(".");
  try {
    if (!ip.includes(":")) return null;
    const canonical = new URL("http://[" + ip + "]/").hostname.slice(1, -1), parts = canonical.split("::");
    if (parts.length > 2) return null;
    const left = parts[0] ? parts[0].split(":") : [], right = parts[1] ? parts[1].split(":") : [];
    const groups = parts.length === 2 ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left;
    return groups.slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(":") + "/64";
  } catch {
    return null;
  }
}
__name(network, "network");
async function decodeUsageEvent(request) {
  if (Number(request.headers.get("content-length")) > maxBodyBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  let bytes = 0, text = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}
__name(decodeUsageEvent, "decodeUsageEvent");
function guard(db, claims, kind, seq, now, nonce) {
  const at = Math.floor(now / 1e3), day = Math.floor((at + 9 * 3600) / 86400), id = kind + ":" + claims.id + ":" + seq;
  return db.prepare(`INSERT OR IGNORE INTO vp_usage_guard
   (id,nonce,kind,network,session,at,minute,hour,day,expires_at)
   SELECT ?,?,?,?,?,?,?,?,?,? WHERE ? != 'start' OR EXISTS
   (SELECT 1 FROM vp_usage_session WHERE id=? AND test=?)`).bind(id, nonce, kind, claims.net, claims.id, at, Math.floor(at / 60), Math.floor(at / 3600), day, at + 7200, kind, claims.id, Number(claims.test));
}
__name(guard, "guard");
function createUsageHandler() {
  const attempts = /* @__PURE__ */ new Map();
  function permit(key, limit, now) {
    const bucket = Math.floor(now / 6e4);
    let value = attempts.get(key);
    if (!value || value.bucket !== bucket) {
      if (attempts.size >= 4096) {
        for (const [k, v] of attempts) if (v.bucket !== bucket) attempts.delete(k);
        if (!attempts.has(key) && attempts.size >= 4096) return false;
      }
      value = { bucket, total: 0 };
      attempts.set(key, value);
    }
    return ++value.total <= limit;
  }
  __name(permit, "permit");
  return /* @__PURE__ */ __name(async function handleUsage2(request, env = {}, now = Date.now()) {
    if (request.method !== "POST") return admissionReply(405);
    if (!validAdmissionRequest(request)) return admissionReply(403);
    if (request.headers.get("sec-gpc") === "1" || request.headers.get("dnt") === "1") return admissionReply(204);
    if (request.headers.get("content-type")?.split(";", 1)[0] !== "application/json") return admissionReply(415);
    const secret = env.VALOPRAC_USAGE_SECRET, db = env.DB;
    if (typeof secret !== "string" || secret.length < 32 || !db) return admissionReply(503);
    const peer = network(request);
    if (!peer) return admissionReply(503);
    const seconds = Math.floor(now / 1e3), mint = new URL(request.url).pathname === "/api/usage/session";
    let claims;
    if (!mint) {
      claims = await verifyToken(secret, bearer(request));
      if (!claims || claims.v !== 1 || claims.typ !== "usage" || claims.aud !== publicOrigin || !validLifetime(claims, seconds, 1800) || typeof claims.id !== "string" || !sessionId.test(claims.id) || typeof claims.test !== "boolean" || claims.day !== Math.floor((claims.iat + 9 * 3600) / 86400)) return admissionReply(401);
      if (claims.net !== await privateDigest(secret, "usage-network:" + claims.day + ":" + peer)) return admissionReply(401);
    }
    let event;
    try {
      event = await decodeUsageEvent(request);
    } catch {
      return admissionReply(400);
    }
    if (!event || typeof event !== "object" || Array.isArray(event)) return admissionReply(400);
    if (mint) {
      if (typeof event.test !== "boolean") return admissionReply(400);
      const day2 = Math.floor((seconds + 9 * 3600) / 86400);
      claims = { v: 1, typ: "usage", aud: publicOrigin, id: crypto.randomUUID(), test: event.test, day: day2, net: await privateDigest(secret, "usage-network:" + day2 + ":" + peer), iat: seconds, exp: seconds + 1800 };
      if (!permit("mint:" + claims.net, 12, now)) return admissionReply(429);
      try {
        await db.batch([guard(db, claims, "mint", 0, now, crypto.randomUUID())]);
      } catch (error) {
        return admissionReply(/usage_quota/.test(String(error)) ? 429 : 503);
      }
      return admissionReply(200, { id: claims.id, test: claims.test, token: await signToken(secret, claims), expiresAt: claims.exp * 1e3 });
    }
    if (event.id !== claims.id || event.test !== claims.test) return admissionReply(400);
    if (event.type !== "view" && event.type !== "start") return admissionReply(400);
    if (event.type === "view" && (!knownPages.has(event.path) || !channels.has(event.source) || !Number.isSafeInteger(event.seq) || event.seq < 1 || event.seq > 500)) return admissionReply(400);
    if (!permit("event-network:" + claims.net, 240, now) || !permit("event-session:" + claims.id, 60, now)) return admissionReply(429);
    const day = new Date(now + 9 * 36e5).toISOString().slice(0, 10), test = Number(claims.test), nonce = crypto.randomUUID(), gate = event.type + ":" + claims.id + ":" + (event.type === "view" ? event.seq : 0);
    try {
      const allowed = `EXISTS(SELECT 1 FROM vp_usage_guard WHERE id=? AND nonce=?)`;
      const operations = [guard(db, claims, event.type, event.type === "view" ? event.seq : 0, now, nonce)];
      if (event.type === "view") {
        operations.push(db.prepare(`INSERT OR IGNORE INTO vp_usage_session (id,test,landing_day,landing_path,source,seen_day,path)
     SELECT ?,?,?,?,?,?,? WHERE ${allowed}`).bind(claims.id, test, day, event.path, event.source, day, event.path, gate, nonce));
        operations.push(db.prepare(`UPDATE vp_usage_session SET view_seq=?,seen_day=?,path=? WHERE id=? AND test=? AND view_seq<? AND ${allowed}`).bind(event.seq, day, event.path, claims.id, test, event.seq, gate, nonce));
      } else operations.push(db.prepare(`UPDATE vp_usage_session SET started=1 WHERE id=? AND test=? AND started=0 AND ${allowed}`).bind(claims.id, test, gate, nonce));
      await db.batch(operations);
    } catch (error) {
      return admissionReply(/usage_quota/.test(String(error)) ? 429 : 503);
    }
    return admissionReply(204);
  }, "handleUsage");
}
__name(createUsageHandler, "createUsageHandler");
var handleUsage = createUsageHandler();

// worker/headers.js
var CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests"
].join("; ");
var SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), browsing-topics=()",
  "Strict-Transport-Security": "max-age=31536000",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Origin-Agent-Cluster": "?1",
  "X-Permitted-Cross-Domain-Policies": "none",
  "Content-Security-Policy": CONTENT_SECURITY_POLICY
};

// worker/cloudflare.js
var HTML_CACHE = "no-cache, max-age=0, must-revalidate, no-transform";
var NOT_FOUND_PAGE = '<!doctype html><html lang="ko" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>404 \xB7 VALOPRAC</title><script src="/interface-theme.js"><\/script><link rel="stylesheet" href="/precision-docs.css"></head><body class="not-found"><main><h1>\uC8FC\uC18C\uB97C \uCC3E\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.</h1><p>\uC694\uCCAD\uD55C \uD398\uC774\uC9C0\uAC00 \uC5C6\uAC70\uB098 \uC774\uB3D9\uD588\uC2B5\uB2C8\uB2E4.</p><a href="/">\uD6C8\uB828\uC7A5\uC73C\uB85C \uB3CC\uC544\uAC00\uAE30</a></main></body></html>';
async function sha256Base64(text) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  let binary = "";
  for (const byte of digest) binary += String.fromCharCode(byte);
  return btoa(binary);
}
__name(sha256Base64, "sha256Base64");
async function inlineScriptHashes(html) {
  const hashes = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) if (!/\bsrc\s*=/.test(match[1]) && match[2].trim()) hashes.push(await sha256Base64(match[2]));
  return [...new Set(hashes)];
}
__name(inlineScriptHashes, "inlineScriptHashes");
function plain(status, body, method, extra = {}) {
  const headers = new Headers({ ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, follow", ...extra });
  return new Response(method === "HEAD" ? null : body, { status, headers });
}
__name(plain, "plain");
var cloudflare_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/usage" || url.pathname === "/api/usage/session") return handleUsage(request, env);
    if (url.pathname === "/api/gpu/grant") return plain(404, "\uC774 \uC8FC\uC18C\uC5D0\uC11C\uB294 \uC81C\uACF5\uD558\uC9C0 \uC54A\uB294 \uAE30\uB2A5\uC785\uB2C8\uB2E4.", request.method);
    let path;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      return plain(400, "\uC798\uBABB\uB41C \uC8FC\uC18C\uC785\uB2C8\uB2E4.", request.method);
    }
    if (!["GET", "HEAD"].includes(request.method)) return plain(405, "\uD5C8\uC6A9\uD558\uC9C0 \uC54A\uB294 \uC694\uCCAD\uC785\uB2C8\uB2E4.", request.method, { Allow: "GET, HEAD" });
    const documentRequest = (request.headers.get("accept") ?? "").includes("text/html") || request.headers.get("sec-fetch-dest") === "document";
    const hidden = path.split("/").some((part) => part.startsWith(".") || part === "_headers" || part === "_redirects");
    const asset = hidden ? null : await env.ASSETS.fetch(request);
    if (!asset || asset.status === 404) {
      if (documentRequest && !path.startsWith("/assets/")) return new Response(request.method === "HEAD" ? null : NOT_FOUND_PAGE, { status: 404, headers: { ...SECURITY_HEADERS, "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Robots-Tag": "noindex, follow" } });
      return plain(404, "\uC8FC\uC18C\uB97C \uCC3E\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uD6C8\uB828\uC7A5\uC73C\uB85C \uB3CC\uC544\uAC00 \uC8FC\uC138\uC694.", request.method);
    }
    const headers = new Headers(asset.headers);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
    if (asset.status >= 300 && asset.status < 400 && asset.status !== 304) return new Response(null, { status: asset.status, headers });
    let full = null;
    const current = /* @__PURE__ */ __name(async () => full ??= await env.ASSETS.fetch(new Request(url.href, { method: "GET" })), "current");
    if (asset.status === 304 && !headers.get("content-type")) {
      const type2 = (await current()).headers.get("content-type");
      if (type2) headers.set("Content-Type", type2);
    }
    const type = (headers.get("content-type") ?? "").toLowerCase(), html = type.startsWith("text/html");
    headers.set("Cache-Control", path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : html ? HTML_CACHE : type.includes("json") ? "no-store" : "public, max-age=86400");
    if (html || /^(?:text\/plain|application\/(?:json|xml|pdf|zip))/.test(type)) headers.set("X-Robots-Tag", html && path === "/" ? "index, follow, max-image-preview:large" : "noindex, follow");
    if (path.endsWith(".zip")) headers.set("Content-Disposition", 'attachment; filename="valoprac-source.zip"');
    if (html) {
      const document = asset.status === 200 && request.method === "GET" ? await asset.text() : await (await current()).text();
      const hashes = await inlineScriptHashes(document);
      if (hashes.length) headers.set("Content-Security-Policy", SECURITY_HEADERS["Content-Security-Policy"].replace("script-src 'self'", `script-src 'self' ${hashes.map((hash) => `'sha256-${hash}'`).join(" ")}`));
      if (asset.status === 200 && request.method === "GET") return new Response(document, { status: 200, headers });
    }
    return new Response(request.method === "HEAD" || asset.status === 304 ? null : asset.body, { status: asset.status, headers });
  }
};

// node_modules/.pnpm/wrangler@4.168.0_@types+node@26.6.5_vitest@4.1.12_@types+node@26.6.5_vite@6.4.6_@types+_2be4dfd194bbaa62369ed2a5faf1b479/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// node_modules/.pnpm/wrangler@4.168.0_@types+node@26.6.5_vitest@4.1.12_@types+node@26.6.5_vite@6.4.6_@types+_2be4dfd194bbaa62369ed2a5faf1b479/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-Ff9Nbx/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = cloudflare_default;

// node_modules/.pnpm/wrangler@4.168.0_@types+node@26.6.5_vitest@4.1.12_@types+node@26.6.5_vite@6.4.6_@types+_2be4dfd194bbaa62369ed2a5faf1b479/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-Ff9Nbx/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  SECURITY_HEADERS,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default,
  inlineScriptHashes
};
//# sourceMappingURL=cloudflare.js.map
