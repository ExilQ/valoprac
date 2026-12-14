"""13.12 HD gun finish textures.

Writes, for every real gun finish in src/config/gunFinishes.ts, three tileable maps at 2048 and 1024 px:
  <finish>-albedo-<size>.jpg  colour detail (sRGB), multiplied by the finish colour at runtime
  <finish>-normal-<size>.jpg  tangent-space normal map (OpenGL, +Y up, as three.js expects)
  <finish>-rough-<size>.jpg   roughness detail (grey), multiplied by the finish roughness at runtime
and manifest.json with each map's mean, so the runtime keeps the finish's average colour and roughness.

Everything is built from periodic noise (filtered in the frequency domain), so every map tiles.
U runs along the gun (see HdGunExport's UVs), so brushing and wood grain follow the barrel and stock.
Run: python3 scripts/hd-guns/finish_textures.py public/models/arsenal-hd/finishes
"""
import json, sys, os
import numpy as np
from PIL import Image

N = 2048
TAU = 2 * np.pi
_fx = np.fft.fftfreq(N)[None, :] * N
_fy = np.fft.fftfreq(N)[:, None] * N


def rng(name):
    return np.random.default_rng(sum(map(ord, name)) * 7919)


def band(r, lo, hi, sx=1.0, sy=1.0, beta=1.0):
    """Periodic noise with energy between `lo` and `hi` cycles per tile, unit std. sx > 1 keeps the
    frequencies along U low, so the noise runs in long streaks along U."""
    f = np.sqrt((_fx * sx) ** 2 + (_fy * sy) ** 2)
    amp = np.where((f >= lo) & (f <= hi), 1.0 / np.maximum(f, 1) ** beta, 0.0)
    amp *= np.exp(-((f / (hi * 1.1)) ** 4))
    z = np.fft.fft2(r.standard_normal((N, N))) * amp
    out = np.real(np.fft.ifft2(z))
    return (out - out.mean()) / (out.std() + 1e-9)


def warp(field, dx, dy):
    """Samples a periodic field at (x+dx, y+dy) in pixels (bilinear, wrapping)."""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    xs, ys = (x + dx) % N, (y + dy) % N
    x0, y0 = np.floor(xs).astype(int), np.floor(ys).astype(int)
    fx, fy = xs - x0, ys - y0
    x1, y1 = (x0 + 1) % N, (y0 + 1) % N
    return (field[y0, x0] * (1 - fx) * (1 - fy) + field[y0, x1] * fx * (1 - fy)
            + field[y1, x0] * (1 - fx) * fy + field[y1, x1] * fx * fy)


def normal_from_height(h, strength):
    """Height in arbitrary units; strength scales slopes. Central differences, wrapping."""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    # Image rows go down while texture V goes up (flipY), so +Y in the map is up the tile.
    n = np.stack([-gx, gy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def cells(r, count, sharp=1.0):
    """Periodic Worley-like crystal field (0 at cell centres, ~1 at borders) on a jittered lattice."""
    step = N / count
    jitter = r.random((count, count, 2)).astype(np.float32)
    vals = r.random((count, count)).astype(np.float32)
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    ci, cj = (x // step).astype(int), (y // step).astype(int)
    d1 = np.full((N, N), 1e9, np.float32); d2 = d1.copy(); ident = np.zeros((N, N), np.float32)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            i, j = ci + di, cj + dj
            ii, jj = i % count, j % count
            px = (i + jitter[jj, ii, 0]) * step
            py = (j + jitter[jj, ii, 1]) * step
            d = (x - px) ** 2 + (y - py) ** 2
            closer = d < d1
            d2 = np.where(closer, d1, np.minimum(d2, d))
            ident = np.where(closer, vals[jj, ii], ident)
            d1 = np.where(closer, d, d1)
    edge = (np.sqrt(d2) - np.sqrt(d1)) / step
    return np.clip(edge * sharp, 0, 1), ident


def arcs(r, count, rings):
    """Fly-cutter / end-mill arcs: concentric rings around lattice centres, nearest centre wins."""
    step = N / count
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    best = np.full((N, N), 1e9, np.float32); ring = np.zeros((N, N), np.float32)
    for j in range(count):
        for i in range(count):
            px, py = (i + .5) * step, (j + .5) * step
            dx = np.abs(x - px); dx = np.minimum(dx, N - dx)
            dy = np.abs(y - py); dy = np.minimum(dy, N - dy)
            d = np.sqrt(dx * dx + dy * dy)
            ring = np.where(d < best, np.sin(d / step * TAU * rings), ring)
            best = np.minimum(best, d)
    return ring


def finish(name):
    r = rng(name)
    flat = np.zeros((N, N), np.float32)
    L = 0.8 * np.ones((N, N), np.float32)  # linear albedo detail, mean ~0.8
    tint = np.ones((N, N, 3), np.float32)
    rough = 0.8 * np.ones((N, N), np.float32)
    h = flat.copy(); strength = 0.0

    def brushed(depth, rough_amt, lines=900):
        s = band(r, 40, lines, sx=40.0, sy=1.0, beta=0.4)  # long streaks along U
        s2 = band(r, 200, 1000, sx=14.0, sy=1.0, beta=0.2)
        return s * .7 + s2 * .3

    if name in ('blued', 'oxide', 'nitride'):
        mottle = band(r, 2, 24, beta=1.2)
        polish = brushed(1, 1)
        L *= 1 + 0.07 * mottle - 0.03 * np.abs(polish)
        tint[..., 2] *= 1 + 0.05 * mottle  # bluing shifts blue where it took deeper
        tint[..., 0] *= 1 - 0.03 * mottle
        rough *= 1 + 0.12 * polish + 0.06 * band(r, 20, 120)
        h = polish * 0.25 + band(r, 300, 1000, beta=0.1) * 0.08; strength = 1.6
        if name == 'nitride':
            ring = arcs(r, 4, 26)
            h += ring * 0.12; rough *= 1 + 0.035 * ring; strength = 1.7
        if name == 'oxide':
            L *= 1 + 0.05 * band(r, 60, 400); rough *= 1 + 0.1 * band(r, 80, 500)
    elif name in ('parkerized', 'anodized'):
        if name == 'parkerized':
            edge, ident = cells(r, 64, 3.0)
            crystal = 1 - edge
            L *= 1 + 0.12 * (ident - .5) + 0.05 * band(r, 2, 16)
            rough *= 1 + 0.1 * (ident - .5) + 0.08 * band(r, 300, 1000)
            h = crystal * 0.8 + band(r, 400, 1000, beta=0) * 0.3; strength = 2.4
        else:
            L *= 1 + 0.04 * band(r, 2, 20) + 0.03 * band(r, 200, 800)
            rough *= 1 + 0.08 * band(r, 100, 800)
            h = band(r, 300, 1000, beta=0) * 0.25 + brushed(1, 1) * 0.12; strength = 1.4
    elif name in ('bright', 'stainless', 'brass', 'caseHardened'):
        s = brushed(1, 1)
        L *= 1 + 0.05 * s + 0.03 * band(r, 2, 12)
        rough *= 1 + 0.28 * s
        h = s * 0.5; strength = 2.0
        if name == 'brass':
            tint[..., 1] *= 1 + 0.03 * band(r, 2, 10); L *= 1 + 0.06 * band(r, 2, 8, beta=1.5)
        if name == 'caseHardened':
            a = band(r, 2, 14, beta=1.4); b = band(r, 2, 14, beta=1.4)
            swirl = warp(band(r, 3, 18, beta=1.2), a * 90, b * 90)
            # straw -> bronze -> purple -> blue -> grey, the colours case hardening leaves
            pal = np.array([[1.18, 1.02, .62], [1.1, .8, .55], [.85, .62, .95], [.55, .78, 1.35], [.95, .97, 1.0]], np.float32)
            t = np.clip((swirl + 2.2) / 4.4, 0, .999) * (len(pal) - 1)
            i0 = np.floor(t).astype(int); f = (t - i0)[..., None]
            tint = pal[i0] * (1 - f) + pal[np.minimum(i0 + 1, len(pal) - 1)] * f
            tint = 0.55 + 0.45 * tint
            tint /= tint.reshape(-1, 3).mean(0)
            rough *= 1 + 0.08 * swirl
    elif name in ('cerakoteFde', 'cerakoteOdg'):
        peel = band(r, 60, 260, beta=0.5)
        L *= 1 + 0.025 * band(r, 2, 16) + 0.02 * peel
        rough *= 1 + 0.06 * peel + 0.05 * band(r, 400, 1000)
        h = peel * 0.7 + band(r, 500, 1000, beta=0) * 0.1; strength = 1.2
    elif name in ('polymer', 'polymerFde', 'polymerOdg'):
        st = band(r, 180, 700, beta=0)
        bumps = np.clip(st - 0.3, 0, None)
        L *= 1 + 0.035 * band(r, 2, 12) + 0.015 * st
        rough *= 1 - 0.07 * np.clip(st, 0, 2) + 0.05 * band(r, 3, 20)
        h = bumps * 0.8 + st * 0.12; strength = 1.6
    elif name in ('walnut', 'birch'):
        wobble = band(r, 1, 6, sx=3.0, sy=1.0, beta=1.3)
        fine = band(r, 6, 60, sx=6.0, sy=1.0, beta=1.0)
        y = np.mgrid[0:N, 0:N][0].astype(np.float32) / N
        rings = 34 if name == 'walnut' else 52
        phase = TAU * (rings * y + 0.9 * wobble + 0.15 * fine)
        g = 0.5 + 0.5 * np.sin(phase)
        late = g ** (3.0 if name == 'walnut' else 2.0)  # dark latewood lines
        pores = np.clip(band(r, 250, 900, sx=18.0, sy=1.0, beta=0) - 1.2, 0, None)  # long open pores along grain
        figure = band(r, 2, 10, beta=1.4)
        dark = 0.32 if name == 'walnut' else 0.22
        L *= 1 - dark * late - 0.25 * np.clip(pores, 0, 1) + 0.08 * figure
        tint[..., 0] *= 1 + 0.06 * figure; tint[..., 2] *= 1 - 0.08 * late
        rough *= 1 + 0.18 * late + 0.4 * np.clip(pores, 0, 1)
        h = -late * 0.25 - pores * 0.9 + fine * 0.04; strength = 2.2
    elif name == 'rubber':
        st = band(r, 300, 1000, beta=0)
        L *= 1 + 0.06 * band(r, 2, 10) + 0.04 * st
        rough *= 1 + 0.03 * st
        h = st * 0.6; strength = 1.8
    else:
        raise ValueError(name)

    albedo_lin = np.clip(L[..., None] * tint, 0.02, 1.0)
    albedo = np.where(albedo_lin <= 0.0031308, albedo_lin * 12.92, 1.055 * albedo_lin ** (1 / 2.4) - 0.055)
    rough = np.clip(rough, 0.05, 1.0)
    nrm = normal_from_height(h.astype(np.float32), strength) if strength > 0 else np.dstack([flat, flat, flat + 1])
    return albedo, nrm, rough, float(albedo_lin.reshape(-1, 3).mean(0).mean()), albedo_lin.reshape(-1, 3).mean(0).tolist(), float(rough.mean())


FINISHES = ['blued', 'parkerized', 'nitride', 'anodized', 'oxide', 'bright', 'stainless', 'caseHardened', 'brass',
            'cerakoteFde', 'cerakoteOdg', 'polymer', 'polymerFde', 'polymerOdg', 'walnut', 'birch', 'rubber']
SIZES = (2048, 1024)


def save(arr, path, size, mode):
    img = Image.fromarray(np.clip(arr * 255 + .5, 0, 255).astype(np.uint8), mode)
    if size != N:
        img = img.resize((size, size), Image.Resampling.LANCZOS)
    extra = {'subsampling': 0} if mode == 'RGB' else {}
    img.save(path, quality=93, **extra)


def main(out, only=None):
    os.makedirs(out, exist_ok=True)
    manifest = {'version': 1, 'sizes': list(SIZES), 'finishes': {}}
    mpath = os.path.join(out, 'manifest.json')
    if os.path.exists(mpath):
        manifest['finishes'] = json.load(open(mpath))['finishes']
    for name in FINISHES:
        if only and name not in only:
            continue
        albedo, nrm, rough, _, rgb, rmean = finish(name)
        for s in SIZES:
            save(albedo, os.path.join(out, f'{name}-albedo-{s}.jpg'), s, 'RGB')
            save(nrm * .5 + .5, os.path.join(out, f'{name}-normal-{s}.jpg'), s, 'RGB')
            save(rough, os.path.join(out, f'{name}-rough-{s}.jpg'), s, 'L')
        manifest['finishes'][name] = {'albedoMean': [round(v, 4) for v in rgb], 'roughnessMean': round(rmean, 4)}
        print(name, manifest['finishes'][name], flush=True)
    json.dump(manifest, open(mpath, 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:] or None)
