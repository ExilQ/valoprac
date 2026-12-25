// 12.54: one security header policy for both workers (Cloudflare and the
// packaged response worker). public/_headers mirrors it for static hosting and
// worker/headers.test.mjs keeps the two identical.
//
// Cross-origin isolation (COOP + COEP + CORP): every resource is same-origin
// (see the CSP), so this costs nothing and gives the page its own browsing
// context group: other sites cannot hold a window reference to it or read its
// resources, and performance.now() gets its fine-grained resolution back,
// which input-timing measurements in an aim trainer rely on.
export const CONTENT_SECURITY_POLICY=[
 "default-src 'self'","script-src 'self'","style-src 'self' 'unsafe-inline'","img-src 'self' data: blob:","media-src 'self' blob:",
 "connect-src 'self' wss://versus-relay-production.up.railway.app https://ranking-production-5abade99.up.railway.app","font-src 'self'","worker-src 'self' blob:","manifest-src 'self'","frame-src 'none'","object-src 'none'",
 "base-uri 'self'","form-action 'self'","frame-ancestors 'none'","upgrade-insecure-requests",
].join('; ');
export const SECURITY_HEADERS={
 'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), hid=(), browsing-topics=()',
 'Strict-Transport-Security':'max-age=31536000',
 'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin',
 'Origin-Agent-Cluster':'?1','X-Permitted-Cross-Domain-Policies':'none',
 'Content-Security-Policy':CONTENT_SECURITY_POLICY,
};
