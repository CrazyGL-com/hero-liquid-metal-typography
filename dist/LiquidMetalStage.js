import { jsx as _jsx } from "react/jsx-runtime";
import * as React from 'react';
import * as THREE from 'three';
import { useHeroAnimationFrame, useHeroAssetGate } from '@crazygl/core';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { TTFLoader } from 'three/examples/jsm/loaders/TTFLoader.js';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
const INHERIT_FONT = 'Inherit';
/* ────────────────────────────────────────────────────────────────────────
   Font resolution. The hero exposes a heading font picker, so the 3D
   geometry MUST honor it (skill: "3D extruded text from the SELECTED
   font"). Google's css2 endpoint serves woff2 (brotli) which TTFLoader
   can't parse, so fetch the real .ttf from the google/fonts repo via
   jsDelivr (CORS-enabled), parse to typeface JSON, then FontLoader.parse.
   Default "Inherit" → bundled helvetiker (no network for the poster).
   Fallback chain: threejs.org canonical → jsDelivr mirror of three repo.
   ──────────────────────────────────────────────────────────────────────── */
const HELVETIKER_PRIMARY = 'https://threejs.org/examples/fonts/helvetiker_bold.typeface.json';
const HELVETIKER_FALLBACK = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/fonts/helvetiker_bold.typeface.json';
// Pin @main — the un-versioned alias resolves to a stale tag that 404s.
const GF_BASE = 'https://cdn.jsdelivr.net/gh/google/fonts@main/';
// CSS numeric weight → google/fonts static filename token.
const WEIGHT_NAME = {
    100: 'Thin',
    200: 'ExtraLight',
    300: 'Light',
    400: 'Regular',
    500: 'Medium',
    600: 'SemiBold',
    700: 'Bold',
    800: 'ExtraBold',
    900: 'Black',
};
let helvetikerPromise = null;
function loadHelvetiker() {
    if (!helvetikerPromise) {
        helvetikerPromise = (async () => {
            const loader = new FontLoader();
            try {
                return (await loader.loadAsync(HELVETIKER_PRIMARY));
            }
            catch {
                return (await loader.loadAsync(HELVETIKER_FALLBACK));
            }
        })();
    }
    return helvetikerPromise;
}
// Cache resolved fonts per family+weight (null = fell back to helvetiker).
const ttfCache = new Map();
function fetchGoogleFont(family, weight) {
    const key = `${family}@${weight}`;
    const cached = ttfCache.get(key);
    if (cached)
        return cached;
    const p = (async () => {
        const slug = family.toLowerCase().replace(/[^a-z0-9]+/g, '');
        const fam = family.replace(/\s+/g, '');
        const w = WEIGHT_NAME[weight] ?? 'Regular';
        const names = [
            `static/${fam}-${w}.ttf`,
            `${fam}-${w}.ttf`,
            `${fam}[wght].ttf`,
            `${fam}[opsz,wght].ttf`,
            `${fam}-VariableFont_wght.ttf`,
            `static/${fam}-Regular.ttf`,
            `${fam}-Regular.ttf`,
        ];
        const dirs = ['ofl', 'apache', 'ufl'];
        const ttfLoader = new TTFLoader();
        const fontLoader = new FontLoader();
        let tried = 0;
        for (const dir of dirs) {
            for (let ni = 0; ni < names.length; ni++) {
                if (dir !== 'ofl' && ni >= 3)
                    break;
                if (tried++ > 16)
                    break;
                const url = GF_BASE + dir + '/' + slug + '/' + names[ni];
                try {
                    const res = await fetch(url);
                    if (!res.ok)
                        continue;
                    const buf = await res.arrayBuffer();
                    const json = ttfLoader.parse(buf);
                    if (!json || !json.glyphs)
                        continue;
                    return fontLoader.parse(json);
                }
                catch {
                    // network/CORS/parse error — try the next candidate.
                }
            }
        }
        console.warn(`[liquid-metal-typography] couldn't resolve a TTF for "${family}" (${weight}); using helvetiker.`);
        return null;
    })();
    ttfCache.set(key, p);
    return p;
}
async function resolveFont(family, weight) {
    if (!family || family === INHERIT_FONT)
        return loadHelvetiker();
    const resolved = await fetchGoogleFont(family, Number(weight) || 700);
    return resolved ?? loadHelvetiker();
}
// Ring buffer sizes
const RIPPLE_SLOTS = 8;
const SPLASH_SLOTS = 6;
// Background media URLs ending in one of these extensions are loaded as a
// VideoTexture (autoplay-muted, looping) instead of an Image.
const BG_VIDEO_RX = /\.(mp4|webm|mov|ogv|ogg|m4v)(\?|#|$)/i;
function isVideoUrl(url) {
    if (!url)
        return false;
    return BG_VIDEO_RX.test(url);
}
function makeStudioEnv() {
    const W = 1024;
    const H = 512;
    const data = new Float32Array(W * H * 4);
    const STOPS = [
        { pos: 0.0, rgb: [1.6, 1.75, 2.1] },
        { pos: 0.3, rgb: [0.9, 1.0, 1.25] },
        { pos: 0.52, rgb: [0.28, 0.32, 0.42] },
        { pos: 0.72, rgb: [0.07, 0.08, 0.12] },
        { pos: 1.0, rgb: [0.02, 0.022, 0.03] },
    ];
    const smoothMix = (a, b, t) => {
        const u = Math.max(0, Math.min(1, t));
        return a + (b - a) * (u * u * (3 - 2 * u));
    };
    const sampleSky = (v) => {
        let lo = STOPS[0];
        let hi = STOPS[STOPS.length - 1];
        for (let i = 0; i < STOPS.length - 1; i++) {
            if (v >= STOPS[i].pos && v <= STOPS[i + 1].pos) {
                lo = STOPS[i];
                hi = STOPS[i + 1];
                break;
            }
        }
        const span = Math.max(1e-6, hi.pos - lo.pos);
        const t = (v - lo.pos) / span;
        return [
            smoothMix(lo.rgb[0], hi.rgb[0], t),
            smoothMix(lo.rgb[1], hi.rgb[1], t),
            smoothMix(lo.rgb[2], hi.rgb[2], t),
        ];
    };
    for (let y = 0; y < H; y++) {
        const v = y / (H - 1);
        const [r, g, b] = sampleSky(v);
        for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            data[i + 0] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = 1;
        }
    }
    const boxes = [
        { u: 0.5, v: 0.13, radiusPx: 100, core: [16.0, 14.5, 12.0], halo: [4.5, 3.6, 4.4], haloStop: 0.32 },
        { u: 0.18, v: 0.28, radiusPx: 230, core: [6.0, 4.8, 4.2], halo: [2.2, 1.5, 1.6], haloStop: 0.4 },
        { u: 0.82, v: 0.28, radiusPx: 210, core: [3.6, 4.6, 6.4], halo: [1.4, 1.9, 2.8], haloStop: 0.4 },
        { u: 0.33, v: 0.44, radiusPx: 46, core: [7.0, 6.4, 6.0], halo: [2.0, 1.6, 1.8], haloStop: 0.3 },
        { u: 0.67, v: 0.46, radiusPx: 46, core: [6.4, 6.4, 7.0], halo: [1.6, 1.8, 2.4], haloStop: 0.3 },
        { u: 0.45, v: 0.55, radiusPx: 34, core: [6.5, 6.0, 5.6], halo: [1.6, 1.2, 1.4], haloStop: 0.35 },
        { u: 0.58, v: 0.58, radiusPx: 34, core: [5.2, 5.6, 6.2], halo: [1.2, 1.6, 2.0], haloStop: 0.35 },
        { u: 0.08, v: 0.5, radiusPx: 64, core: [4.4, 3.8, 4.0], halo: [1.2, 0.9, 1.2], haloStop: 0.35 },
        { u: 0.92, v: 0.5, radiusPx: 64, core: [3.8, 4.2, 5.0], halo: [1.0, 1.2, 1.7], haloStop: 0.35 },
        { u: 0.35, v: 0.86, radiusPx: 120, core: [0.8, 0.62, 0.5], halo: [0, 0, 0], haloStop: 0.5 },
        { u: 0.66, v: 0.88, radiusPx: 120, core: [0.5, 0.62, 0.8], halo: [0, 0, 0], haloStop: 0.5 },
    ];
    for (const box of boxes) {
        const cx = box.u * W;
        const cy = box.v * H;
        const r = box.radiusPx;
        const x0 = Math.floor(cx - r * 2.2);
        const x1 = Math.ceil(cx + r * 2.2);
        const y0 = Math.max(0, Math.floor(cy - r * 2.2));
        const y1 = Math.min(H - 1, Math.ceil(cy + r * 2.2));
        const sig = r * 0.55;
        const inv2sigSq = 1.0 / (2.0 * sig * sig);
        const [coreR, coreG, coreB] = box.core;
        const [haloR, haloG, haloB] = box.halo;
        const haloStop = box.haloStop;
        for (let y = y0; y <= y1; y++) {
            for (let xRaw = x0; xRaw <= x1; xRaw++) {
                const x = ((xRaw % W) + W) % W;
                const dx = xRaw - cx;
                const dy = y - cy;
                const d2 = dx * dx + dy * dy;
                if (d2 > r * r * 4.84)
                    continue;
                const d = Math.sqrt(d2);
                const dN = d / r;
                const fall = Math.exp(-d2 * inv2sigSq);
                let cr;
                let cg;
                let cb;
                if (dN < haloStop) {
                    const t = dN / haloStop;
                    const ts = t * t * (3 - 2 * t);
                    cr = coreR + (haloR - coreR) * ts;
                    cg = coreG + (haloG - coreG) * ts;
                    cb = coreB + (haloB - coreB) * ts;
                }
                else {
                    const t = Math.min(1, (dN - haloStop) / (1.4 - haloStop));
                    const ts = t * t * (3 - 2 * t);
                    cr = haloR * (1 - ts);
                    cg = haloG * (1 - ts);
                    cb = haloB * (1 - ts);
                }
                const i = (y * W + x) * 4;
                data[i + 0] += cr * fall;
                data[i + 1] += cg * fall;
                data[i + 2] += cb * fall;
            }
        }
    }
    const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.LinearSRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
}
/* ─────────────────────────────────────────────────────────────────────────
   Vertex displacement shader. Injected into MeshPhysicalMaterial's vertex
   shader via onBeforeCompile.

   Key fixes versus the prior broken implementation:
     1. Displacement amplitude is now BOUNDED — `tanh(raw)` saturates at
        ±1 so even at slider=1 the surface stays continuous (no tearing).
     2. Displacement direction is the vertex normal × a SMALL constant
        (max 3% of letter unit size). At max wobble, surface ripples like
        mercury but never breaks.
     3. The finite-difference epsilon for normal recompute uses ARC-LENGTH
        offsets along TWO TANGENT vectors derived from the base normal —
        not world axes. World-axis offsets give garbage for normals on
        oblique faces (the prior bug). Two tangents → one cross, done.
     4. Per-tap displacement is evaluated at the OFFSET point in mesh
        space; the normal direction is the same base normal so we measure
        only the surface change.

   Coordinate spaces in this shader:
     position    — mesh-local XYZ (centered text geometry, units ≈ 1)
     u_pointers  — vec4(meshX, meshY, strength, ageSec)
     u_splash    — vec4(meshX, meshY, strength, ageSec)
   ───────────────────────────────────────────────────────────────────────── */
const VERT_PRELUDE = /* glsl */ `
uniform float u_time;
uniform float u_wobbleAmount;
uniform float u_wobbleSpeed;
uniform float u_rippleStrength;
uniform float u_rippleRadius;
uniform float u_splashStrength;
uniform vec4 u_pointers[${RIPPLE_SLOTS}];
uniform vec4 u_splash[${SPLASH_SLOTS}];

// Multi-step non-linear hash — catalog: never fract(sin) (bands at large angles).
float lmtHash31(vec3 p) {
	p = fract(p * vec3(123.34, 234.56, 345.67));
	p += dot(p, p.yzx + 45.32);
	return fract(p.x * p.y * p.z);
}

float lmtVnoise3(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	vec3 u = f * f * (3.0 - 2.0 * f);
	float n000 = lmtHash31(i + vec3(0.0, 0.0, 0.0));
	float n100 = lmtHash31(i + vec3(1.0, 0.0, 0.0));
	float n010 = lmtHash31(i + vec3(0.0, 1.0, 0.0));
	float n110 = lmtHash31(i + vec3(1.0, 1.0, 0.0));
	float n001 = lmtHash31(i + vec3(0.0, 0.0, 1.0));
	float n101 = lmtHash31(i + vec3(1.0, 0.0, 1.0));
	float n011 = lmtHash31(i + vec3(0.0, 1.0, 1.0));
	float n111 = lmtHash31(i + vec3(1.0, 1.0, 1.0));
	float nx00 = mix(n000, n100, u.x);
	float nx10 = mix(n010, n110, u.x);
	float nx01 = mix(n001, n101, u.x);
	float nx11 = mix(n011, n111, u.x);
	float nxy0 = mix(nx00, nx10, u.y);
	float nxy1 = mix(nx01, nx11, u.y);
	return mix(nxy0, nxy1, u.z);
}

// 2 octaves keeps the wobble smooth and low-frequency on dense
// tessellation; higher octaves read as "popcorn surface" once the
// triangulation is fine enough to reveal them. We drop the high-octave
// tail entirely so the molten boil is creamy, not stippled.
float lmtFbm3(vec3 p) {
	float a = 0.5;
	float s = 0.0;
	float w = 0.0;
	for (int i = 0; i < 2; i++) {
		s += a * lmtVnoise3(p);
		w += a;
		a *= 0.5;
		p *= 2.02;
	}
	return s / max(w, 1e-4);
}

// Returns the SCALAR signed displacement at a mesh-local position p.
// The hard cap is MAX_DISP units (~3% of letter size 1.0) — even at
// slider=1 with ripples + splash piled on, the surface stays continuous
// (no vertex tearing). Adversarial fix #3.
float lmtDisplaceAt(vec3 p) {
	const float MAX_DISP = 0.03;
	float t = u_time * (0.2 + u_wobbleSpeed * 0.6);

	// Ambient molten boil — low frequency, mean-removed (deforms in BOTH
	// directions so the letter doesn't puff outward). Frequencies tuned
	// DOWN (was 1.4 / 2.7) so wavelengths are larger than triangle edges
	// after tessellation → the displacement reads as smooth fluid, not
	// per-triangle noise.
	float n1 = lmtFbm3(p * 0.7 + vec3(t * 0.35, t * 0.22, t * 0.5)) - 0.5;
	float n2 = lmtFbm3(p * 1.4 - vec3(t * 0.18, t * 0.3, t * 0.25)) - 0.5;
	float n = n1 * 0.78 + n2 * 0.22;
	float ambient = n * u_wobbleAmount;

	// Pointer ripples — Gaussian wavefronts. Slot 0 is the live "finger
	// press" (stationary depression). Catalog: single-wavefront rings,
	// NOT concentric sin trains.
	float ripple = 0.0;
	for (int i = 0; i < ${RIPPLE_SLOTS}; i++) {
		vec4 r = u_pointers[i];
		if (r.z <= 0.0001) continue;
		float d = distance(p.xy, r.xy);
		float age = r.w;
		float radius = u_rippleRadius * (1.0 + age * 0.4);
		if (i == 0) {
			float k = exp(-(d * d) / (radius * radius * 0.5 + 1e-4));
			ripple -= k * r.z * u_rippleStrength * 0.6;
		} else {
			float waveSpeed = 1.6;
			float front = age * waveSpeed * u_rippleRadius;
			float width = u_rippleRadius * 0.55 + 0.02;
			float arg = (d - front) / width;
			float g = exp(-arg * arg);
			float life = clamp(1.0 - age / 0.9, 0.0, 1.0);
			ripple += g * r.z * life * u_rippleStrength * 0.35;
		}
	}

	// Click splash — expanding ring per slot, ~1.0s life.
	float splash = 0.0;
	for (int i = 0; i < ${SPLASH_SLOTS}; i++) {
		vec4 s = u_splash[i];
		if (s.z <= 0.0001) continue;
		float d = distance(p.xy, s.xy);
		float age = s.w;
		float waveSpeed = 2.4;
		float front = age * waveSpeed;
		float width = 0.32;
		float arg = (d - front) / width;
		float g = exp(-arg * arg);
		float life = clamp(1.0 - age / 1.0, 0.0, 1.0);
		splash += g * s.z * life * u_splashStrength * 0.55;
	}

	// SUM, then SATURATE so even pathological combinations stay bounded.
	// tanh()'s soft saturation prevents the "vertices fly apart at max
	// wobble" tear that broke the prior implementation (adversarial #3).
	float raw = ambient + ripple + splash;
	float bounded = tanh(raw) * MAX_DISP;
	return bounded;
}
`;
// Patch 1 — write `transformed = position + N * d`.
const VERT_BODY_REPLACE = /* glsl */ `
vec3 lmtBaseN = normalize(normal);
float lmtD0 = lmtDisplaceAt(position);
vec3 transformed = position + lmtBaseN * lmtD0;
`;
// Patch 2 — write `objectNormal` from a *tangent-space* finite difference
// of the displaced surface. The two tangent directions are derived from
// the BASE normal (Gram-Schmidt). We offset by a small arc-length ε along
// each tangent, evaluate the displaced position, then cross the two edge
// vectors. This gives a STABLE displaced normal on every face orientation
// (the prior implementation used world-axis offsets which broke on oblique
// face groups, e.g. the bevel rings on the front of each glyph).
const VERT_NORMAL_REPLACE = /* glsl */ `
vec3 lmtN = normalize(normal);
// Build two tangents orthogonal to the base normal.
vec3 lmtRef = abs(lmtN.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
vec3 lmtT1 = normalize(cross(lmtRef, lmtN));
vec3 lmtT2 = normalize(cross(lmtN, lmtT1));
// Finer mesh after TessellateModifier → smaller tangent step gives a
// more accurate displaced normal without straddling multiple triangles.
float lmtEps = 0.005;
vec3 lmtP0 = position + lmtN * lmtDisplaceAt(position);
vec3 lmtPA = position + lmtT1 * lmtEps;
vec3 lmtPB = position + lmtT2 * lmtEps;
lmtPA += lmtN * lmtDisplaceAt(lmtPA);
lmtPB += lmtN * lmtDisplaceAt(lmtPB);
vec3 lmtEdgeA = lmtPA - lmtP0;
vec3 lmtEdgeB = lmtPB - lmtP0;
vec3 lmtNewN = normalize(cross(lmtEdgeA, lmtEdgeB) + lmtN * 1e-4);
if (dot(lmtNewN, lmtN) < 0.0) lmtNewN = -lmtNewN;
vec3 objectNormal = lmtNewN;
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif
`;
export default function LiquidMetalStage(props) {
    const { rootRef, size, input, reducedMotion, word, headingFontFamily, headingFontWeight, extrudeDepth, letterSpacing, chromeTint, wobbleAmount, wobbleSpeed, rippleStrength, rippleRadius, splashStrength, rimIntensity, envIntensity, envHdri, backgroundImage, backgroundOverlay, backgroundOverlayOpacity, } = props;
    const canvasRef = React.useRef(null);
    const rendererRef = React.useRef(null);
    const sceneRef = React.useRef(null);
    const cameraRef = React.useRef(null);
    const groupRef = React.useRef(null);
    const meshRef = React.useRef(null);
    const materialRef = React.useRef(null);
    const fontRef = React.useRef(null);
    const procEnvRTRef = React.useRef(null);
    const userEnvRTRef = React.useRef(null);
    const pmremRef = React.useRef(null);
    const rimLightRef = React.useRef(null);
    // Background image / video — rendered on a screen-locked plane behind
    // the text. Subject parallax shifts the text + camera; this backdrop
    // stays put (skill: parallax moves the subject, not the backdrop).
    const bgMatRef = React.useRef(null);
    const bgMeshRef = React.useRef(null);
    const bgTexRef = React.useRef(null);
    const bgVideoRef = React.useRef(null);
    const bgUniformsRef = React.useRef(null);
    // Uniform refs — stable across material rebuilds. Slider edits update
    // these directly, no geometry rebuild.
    const uniformsRef = React.useRef({
        u_time: { value: 0 },
        u_wobbleAmount: { value: wobbleAmount },
        u_wobbleSpeed: { value: wobbleSpeed },
        u_rippleStrength: { value: rippleStrength },
        u_rippleRadius: { value: rippleRadius },
        u_splashStrength: { value: splashStrength },
        u_pointers: {
            value: Array.from({ length: RIPPLE_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)),
        },
        u_splash: {
            value: Array.from({ length: SPLASH_SLOTS }, () => new THREE.Vector4(0, 0, 0, 0)),
        },
    });
    // Ripple emission ring (CPU side). Slot 0 reserved for live cursor.
    const ripplePtrRef = React.useRef(1);
    const splashPtrRef = React.useRef(0);
    const cursorMeshRef = React.useRef({ x: 0, y: 0, active: false });
    const lastEmitPosRef = React.useRef(null);
    const lastEmitTimeRef = React.useRef(0);
    const geomBboxRef = React.useRef(null);
    // First-frame gate: hold off render until SOMETHING is the env map
    // (procedural built synchronously on init → ready immediately). This
    // guarantees the chrome NEVER paints black (adversarial fix #2).
    const envReadyRef = React.useRef(false);
    const startMsRef = React.useRef(0);
    // Fit-to-view state.
    const fitRef = React.useRef(null);
    const camBaseRef = React.useRef({ z: 6.0, y: 0.0 });
    // Hold the hero "not ready" until its DOM-invisible async assets settle:
    //   • the 3D TextGeometry typeface font (always loaded — Google TTF or the
    //     bundled helvetiker fallback),
    //   • the optional user HDRI (TextureLoader; procedural fallback is sync),
    //   • the optional background image / off-DOM video.
    // One gate per asset; the optional ones start ready when no URL is set.
    const [fontReady, setFontReady] = React.useState(false);
    const [hdriReady, setHdriReady] = React.useState(!envHdri);
    const [bgReady, setBgReady] = React.useState(!backgroundImage);
    useHeroAssetGate(fontReady);
    useHeroAssetGate(hdriReady);
    useHeroAssetGate(bgReady);
    const updateCameraBase = React.useCallback(() => {
        const camera = cameraRef.current;
        const fit = fitRef.current;
        if (!camera || !fit)
            return;
        const vFov = (camera.fov * Math.PI) / 180;
        const aspect = camera.aspect || 16 / 9;
        const TARGET_W = 0.60;
        const TARGET_H = 0.36;
        const halfW = fit.bbW / 2 + 0.25;
        const halfH = fit.bbH / 2 + 0.2;
        const distForW = halfW / (Math.tan(vFov / 2) * aspect * TARGET_W);
        const distForH = halfH / (Math.tan(vFov / 2) * TARGET_H);
        const z = Math.max(distForW, distForH);
        camBaseRef.current.z = z;
        camBaseRef.current.y = z * Math.tan(vFov / 2) * 0.30;
        const cam = cameraRef.current;
        if (cam) {
            cam.position.set(0, 0, camBaseRef.current.z);
            cam.lookAt(0, -camBaseRef.current.y, 0);
        }
    }, []);
    // ─── Initial scene setup + INSTANT procedural HDRI ───
    // Adversarial fix #2: build the procedural PMREM SYNCHRONOUSLY on init,
    // so frame 1 already has a real env map. We swap in the user's HDRI
    // once it loads (async). Without this gate, the chrome renders BLACK
    // for the first paint.
    React.useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        const renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            premultipliedAlpha: false,
            powerPreference: 'high-performance',
        });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.setClearColor(0x000000, 0);
        rendererRef.current = renderer;
        const scene = new THREE.Scene();
        // scene.background stays NULL — the visible bg is our own plane mesh
        // rendering the user's image. scene.environment carries the HDRI for
        // reflections only (skill rule: never set scene.background = HDRI).
        scene.background = null;
        sceneRef.current = scene;
        const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
        camera.position.set(0, 0, 6.0);
        camera.lookAt(0, 0, 0);
        cameraRef.current = camera;
        const hemi = new THREE.HemisphereLight(0xc8d4e8, 0x0a0a14, 0.22);
        scene.add(hemi);
        const key = new THREE.DirectionalLight(0xfff0d8, 0.85);
        key.position.set(-3.2, 4.5, 3.5);
        scene.add(key);
        const rim = new THREE.DirectionalLight(0xa8c8ff, rimIntensity * 2.0);
        rim.position.set(3.0, 1.2, -2.5);
        scene.add(rim);
        rimLightRef.current = rim;
        const group = new THREE.Group();
        scene.add(group);
        groupRef.current = group;
        pmremRef.current = new THREE.PMREMGenerator(renderer);
        pmremRef.current.compileEquirectangularShader();
        // Build the procedural HDRI now, synchronously. scene.environment is
        // set immediately so even frame 1 has a real PMREM. (Adversarial #2.)
        try {
            const eqTex = makeStudioEnv();
            const rt = pmremRef.current.fromEquirectangular(eqTex);
            eqTex.dispose();
            procEnvRTRef.current = rt;
            scene.environment = rt.texture;
            envReadyRef.current = true;
        }
        catch (err) {
            console.warn('[liquid-metal-typography] procedural PMREM failed:', err);
        }
        // Background plane — a screen-locked plane far behind the camera that
        // covers the visible viewport. We render it BEFORE other meshes so
        // the chrome reflections can sit on top.
        const bgGeom = new THREE.PlaneGeometry(2, 2);
        const bgUniforms = {
            u_tex: { value: null },
            u_hasTex: { value: 0 },
            u_bgSize: { value: new THREE.Vector2(1, 1) },
            u_frameAspect: { value: 16 / 9 },
            u_overlay: { value: new THREE.Color(backgroundOverlay) },
            u_overlayAmt: { value: backgroundOverlayOpacity },
        };
        bgUniformsRef.current = bgUniforms;
        const bgMat = new THREE.ShaderMaterial({
            uniforms: bgUniforms,
            depthWrite: false,
            depthTest: false,
            transparent: false,
            toneMapped: false,
            vertexShader: /* glsl */ `
				varying vec2 vUv;
				void main() {
					vUv = uv;
					// Render at the far plane in NDC — screen-locked, no camera
					// transform. Z = 1.0 in clip-space → behind everything.
					gl_Position = vec4(position.xy, 1.0, 1.0);
				}
			`,
            fragmentShader: /* glsl */ `
				// Coordinate spaces in this shader:
				//   vUv     — fullscreen quad UV, [0..1]² origin bottom-left
				//   coverUV — vUv remapped to keep the bg image native aspect
				//             (object-fit: cover; never stretches)
				uniform sampler2D u_tex;
				uniform float u_hasTex;
				uniform vec2 u_bgSize;
				uniform float u_frameAspect;
				uniform vec3 u_overlay;
				uniform float u_overlayAmt;
				varying vec2 vUv;
				vec2 coverUV(vec2 uv) {
					float texAspect = u_bgSize.x / max(u_bgSize.y, 1.0);
					vec2 scale = vec2(1.0);
					if (texAspect > u_frameAspect) scale.x = u_frameAspect / texAspect;
					else                            scale.y = texAspect / u_frameAspect;
					return (uv - 0.5) * scale + 0.5;
				}
				void main() {
					vec3 col = vec3(0.04, 0.045, 0.06); // fallback dark
					if (u_hasTex > 0.5) {
						vec2 uv = coverUV(vUv);
						col = texture2D(u_tex, uv).rgb;
					}
					// Overlay tint — soft mix toward the chosen overlay colour.
					col = mix(col, u_overlay, clamp(u_overlayAmt, 0.0, 1.0));
					gl_FragColor = vec4(col, 1.0);
				}
			`,
        });
        const bgMesh = new THREE.Mesh(bgGeom, bgMat);
        bgMesh.frustumCulled = false;
        bgMesh.renderOrder = -1000;
        scene.add(bgMesh);
        bgMatRef.current = bgMat;
        bgMeshRef.current = bgMesh;
        startMsRef.current = performance.now();
        return () => {
            renderer.dispose();
            pmremRef.current?.dispose();
            pmremRef.current = null;
            procEnvRTRef.current?.dispose();
            procEnvRTRef.current = null;
            userEnvRTRef.current?.dispose();
            userEnvRTRef.current = null;
            const v = bgVideoRef.current;
            if (v) {
                try {
                    v.pause();
                    v.removeAttribute('src');
                    v.load();
                }
                catch { /* */ }
                bgVideoRef.current = null;
            }
            bgTexRef.current?.dispose();
            bgTexRef.current = null;
            bgGeom.dispose();
            bgMat.dispose();
            if (meshRef.current) {
                meshRef.current.traverse?.((child) => {
                    if (child.isMesh) {
                        child.geometry?.dispose?.();
                    }
                });
            }
            materialRef.current?.dispose?.();
            materialRef.current = null;
            rendererRef.current = null;
            sceneRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // ─── Resize ───
    React.useEffect(() => {
        const renderer = rendererRef.current;
        const camera = cameraRef.current;
        if (!renderer || !camera)
            return;
        const w = Math.max(1, Math.floor(size.width));
        const h = Math.max(1, Math.floor(size.height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        updateCameraBase();
        if (bgUniformsRef.current) {
            bgUniformsRef.current.u_frameAspect.value = w / Math.max(1, h);
        }
    }, [size.width, size.height, updateCameraBase]);
    // ─── User-supplied HDRI load (envHdri) ───
    // On change: TextureLoader → EquirectangularReflectionMapping →
    // PMREMGenerator.fromEquirectangular → scene.environment. While
    // loading, keep the procedural env in place (NO black flash).
    React.useEffect(() => {
        const scene = sceneRef.current;
        const pmrem = pmremRef.current;
        if (!scene || !pmrem)
            return;
        if (!envHdri) {
            // User cleared the field → fall back to procedural (synchronous).
            if (procEnvRTRef.current) {
                scene.environment = procEnvRTRef.current.texture;
            }
            userEnvRTRef.current?.dispose();
            userEnvRTRef.current = null;
            setHdriReady(true);
            return;
        }
        let cancelled = false;
        const loader = new THREE.TextureLoader();
        loader.crossOrigin = 'anonymous';
        loader.setCrossOrigin?.('anonymous');
        loader.load(envHdri, (tex) => {
            if (cancelled) {
                tex.dispose?.();
                return;
            }
            try {
                tex.mapping = THREE.EquirectangularReflectionMapping;
                tex.colorSpace = THREE.SRGBColorSpace;
                const rt = pmrem.fromEquirectangular(tex);
                tex.dispose();
                userEnvRTRef.current?.dispose();
                userEnvRTRef.current = rt;
                scene.environment = rt.texture;
            }
            catch (err) {
                console.warn('[liquid-metal-typography] HDRI PMREM failed:', err);
            }
            setHdriReady(true);
        }, undefined, (err) => {
            console.warn('[liquid-metal-typography] HDRI load failed:', envHdri, err);
            // Fall through with procedural env still active.
            setHdriReady(true);
        });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [envHdri]);
    // ─── Background image / video load ───
    React.useEffect(() => {
        const bgUniforms = bgUniformsRef.current;
        if (!bgUniforms)
            return;
        const teardown = () => {
            const v = bgVideoRef.current;
            if (v) {
                try {
                    v.pause();
                    v.removeAttribute('src');
                    v.load();
                }
                catch { /* */ }
                bgVideoRef.current = null;
            }
            bgTexRef.current?.dispose();
            bgTexRef.current = null;
            bgUniforms.u_tex.value = null;
            bgUniforms.u_hasTex.value = 0;
        };
        if (!backgroundImage) {
            teardown();
            setBgReady(true);
            return;
        }
        let cancelled = false;
        if (isVideoUrl(backgroundImage)) {
            const v = document.createElement('video');
            v.crossOrigin = 'anonymous';
            v.muted = true;
            v.autoplay = true;
            v.loop = true;
            v.playsInline = true;
            v.playsInline = true;
            v.preload = 'auto';
            v.src = backgroundImage;
            bgVideoRef.current = v;
            const onMeta = () => {
                if (cancelled)
                    return;
                const w = v.videoWidth || 1920;
                const h = v.videoHeight || 1080;
                const tex = new THREE.VideoTexture(v);
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.minFilter = THREE.LinearFilter;
                tex.magFilter = THREE.LinearFilter;
                tex.wrapS = THREE.ClampToEdgeWrapping;
                tex.wrapT = THREE.ClampToEdgeWrapping;
                bgTexRef.current?.dispose();
                bgTexRef.current = tex;
                bgUniforms.u_tex.value = tex;
                bgUniforms.u_bgSize.value.set(w, h);
                bgUniforms.u_hasTex.value = 1;
                const p = v.play();
                if (p && typeof p.catch === 'function')
                    p.catch(() => { });
                setBgReady(true);
            };
            v.addEventListener('loadedmetadata', onMeta, { once: true });
            v.addEventListener('error', () => {
                if (cancelled)
                    return;
                console.warn('[liquid-metal-typography] bg video failed:', backgroundImage);
                bgUniforms.u_hasTex.value = 0;
                setBgReady(true);
            });
            return () => {
                cancelled = true;
                v.removeEventListener('loadedmetadata', onMeta);
                try {
                    v.pause();
                    v.removeAttribute('src');
                    v.load();
                }
                catch { /* */ }
                bgVideoRef.current = null;
            };
        }
        // Still image.
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            if (cancelled)
                return;
            const tex = new THREE.Texture(img);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.wrapS = THREE.ClampToEdgeWrapping;
            tex.wrapT = THREE.ClampToEdgeWrapping;
            tex.needsUpdate = true;
            bgTexRef.current?.dispose();
            bgTexRef.current = tex;
            bgUniforms.u_tex.value = tex;
            const w = img.naturalWidth || img.width || 1920;
            const h = img.naturalHeight || img.height || 1080;
            bgUniforms.u_bgSize.value.set(w, h);
            bgUniforms.u_hasTex.value = 1;
            setBgReady(true);
        };
        img.onerror = () => {
            if (cancelled)
                return;
            console.warn('[liquid-metal-typography] bg image failed:', backgroundImage);
            bgUniforms.u_hasTex.value = 0;
            setBgReady(true);
        };
        img.src = backgroundImage;
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [backgroundImage]);
    // ─── Background overlay sliders (mutate in place) ───
    React.useEffect(() => {
        const u = bgUniformsRef.current;
        if (!u)
            return;
        u.u_overlay.value.set(backgroundOverlay);
        u.u_overlayAmt.value = Math.max(0, Math.min(1, backgroundOverlayOpacity));
    }, [backgroundOverlay, backgroundOverlayOpacity]);
    // ─── Font load — honors the SELECTED heading font + weight ───
    const fontEpochRef = React.useRef(0);
    const [fontVersion, setFontVersion] = React.useState(0);
    React.useEffect(() => {
        const epoch = ++fontEpochRef.current;
        resolveFont(headingFontFamily, headingFontWeight)
            .then((font) => {
            if (epoch !== fontEpochRef.current)
                return;
            fontRef.current = font;
            setFontVersion((v) => v + 1);
            setFontReady(true);
        })
            .catch(() => {
            /* resolveFont already falls back to helvetiker; ignore. */
            setFontReady(true);
        });
    }, [headingFontFamily, headingFontWeight]);
    // ─── Material build (once font + scene ready) ───
    React.useEffect(() => {
        if (!sceneRef.current || !groupRef.current)
            return;
        if (materialRef.current)
            return;
        const mat = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(chromeTint),
            metalness: 1.0,
            roughness: 0.05,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            envMapIntensity: envIntensity,
        });
        mat.customProgramCacheKey = () => 'crazygl-lmt-vertex-displace';
        mat.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, uniformsRef.current);
            shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PRELUDE}`);
            shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', VERT_BODY_REPLACE);
            shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', VERT_NORMAL_REPLACE);
        };
        materialRef.current = mat;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // ─── Text geometry build (rebuild only when word/font/depth/spacing change) ───
    // Build strategy:
    //   1. Build ONE TextGeometry per glyph, advance the cursor by the
    //      font's horizontal advance (`glyph.ha / resolution`) PLUS the
    //      user's `letterSpacing` slider. This adds GAPS between glyphs
    //      rather than horizontally stretching them (the prior bug).
    //   2. Run each glyph through TessellateModifier twice so the
    //      ExtrudeGeometry interior (which TextGeometry triangulates via
    //      a coarse earcut fan) becomes a dense mesh — vertex displacement
    //      no longer reveals giant fan triangles.
    //   3. Recompute normals after subdivision so the lighting is smooth
    //      pre-shader; the vertex-shader patch recomputes again from the
    //      displaced surface for correct wave lighting.
    React.useEffect(() => {
        const scene = sceneRef.current;
        const group = groupRef.current;
        const font = fontRef.current;
        if (!scene || !group || !font || !materialRef.current)
            return;
        const safeWord = (word || 'LIQUID').slice(0, 16);
        const depth = Math.max(0.04, extrudeDepth);
        // Skill rule: USE bevels for chrome. Force minimums so the rim
        // highlight that sells "shiny metal" is always present.
        const bevelThickness = Math.max(depth * 0.25, 0.012);
        const bevelSize = Math.max(depth * 0.22, 0.012);
        const fontData = font.data;
        const resolution = fontData.resolution ?? 100;
        const REF_SIZE = 1.0;
        // Tessellation: cap to ~8000 tris per glyph as a safety. Edge
        // threshold of 0.05 → roughly 20 segments across a unit-tall
        // letter, plenty to disguise the earcut fan once displaced.
        const tess = new TessellateModifier(0.05, 6);
        // Geometry safety: skip blank words, but still always remove the
        // previous mesh below.
        const advanceForChar = (ch) => {
            const g = fontData.glyphs?.[ch];
            if (g)
                return (g.ha / resolution) * REF_SIZE;
            if (ch === ' ')
                return 0.5 * REF_SIZE;
            return 0.6 * REF_SIZE;
        };
        // Pre-measure total line width including inter-glyph spacing so we
        // can centre the headline on x=0.
        let totalWidth = 0;
        for (let i = 0; i < safeWord.length; i++) {
            totalWidth += advanceForChar(safeWord[i]);
            if (i < safeWord.length - 1)
                totalWidth += letterSpacing;
        }
        const newGroup = new THREE.Group();
        let cursorX = -totalWidth * 0.5;
        let triCount = 0;
        for (let i = 0; i < safeWord.length; i++) {
            const ch = safeWord[i];
            const advance = advanceForChar(ch);
            if (ch === ' ' || !fontData.glyphs?.[ch]) {
                cursorX += advance + (i < safeWord.length - 1 ? letterSpacing : 0);
                continue;
            }
            const glyphGeom = new TextGeometry(ch, {
                font,
                size: REF_SIZE,
                depth,
                curveSegments: 24,
                bevelEnabled: true,
                bevelThickness,
                bevelSize,
                bevelSegments: 6,
            });
            // Subdivide via TessellateModifier so the front/back face fans
            // from earcut get broken into many small triangles → displaced
            // surface stays continuous instead of revealing facets.
            // TessellateModifier.modify returns a NEW BufferGeometry; we
            // dispose the intermediate steps to avoid leaking GPU buffers
            // on every word/font/depth/spacing rebuild.
            let dense = tess.modify(glyphGeom);
            glyphGeom.dispose();
            // Second pass for an extra subdivision unless we'd blow the
            // per-glyph triangle budget. Each TextGeometry is non-indexed,
            // so triangleCount = position.count / 3. Cap at ~8000 tris.
            const triEstimate = dense.attributes.position.count / 3;
            if (triEstimate < 4000) {
                const next = tess.modify(dense);
                dense.dispose();
                dense = next;
            }
            triCount += dense.attributes.position.count / 3;
            // Position glyph at the cumulative cursor; ExtrudeGeometry
            // origin is at the glyph's left-baseline, so cursorX gives the
            // correct left edge.
            dense.translate(cursorX, 0, 0);
            dense.computeVertexNormals();
            const glyphMesh = new THREE.Mesh(dense, materialRef.current);
            newGroup.add(glyphMesh);
            cursorX += advance + (i < safeWord.length - 1 ? letterSpacing : 0);
        }
        // Centre the whole headline vertically by measuring the assembled
        // bounding box, then translating every child geometry to centre it
        // on (0, 0, depth/2). Computing the box on a Group requires
        // traversing children; build a Box3 over their geometries.
        const groupBox = new THREE.Box3();
        newGroup.children.forEach((m) => {
            const mesh = m;
            const g = mesh.geometry;
            g.computeBoundingBox();
            if (g.boundingBox)
                groupBox.union(g.boundingBox);
        });
        // If we somehow ended up with zero glyphs (empty/whitespace word),
        // fall back to a tiny bbox so the fitter doesn't divide by zero.
        if (!isFinite(groupBox.min.x) || !isFinite(groupBox.max.x)) {
            groupBox.set(new THREE.Vector3(-0.5, -0.5, 0), new THREE.Vector3(0.5, 0.5, 0));
        }
        const cx = (groupBox.min.x + groupBox.max.x) * 0.5;
        const cy = (groupBox.min.y + groupBox.max.y) * 0.5;
        const cz = (groupBox.min.z + groupBox.max.z) * 0.5;
        newGroup.children.forEach((m) => {
            const mesh = m;
            const g = mesh.geometry;
            g.translate(-cx, -cy, -cz);
            g.computeBoundingBox();
        });
        // Recompute the final bbox after centring for camera fit + ripple
        // projection.
        const finalBB = new THREE.Box3();
        newGroup.children.forEach((m) => {
            const mesh = m;
            const g = mesh.geometry;
            if (g.boundingBox)
                finalBB.union(g.boundingBox);
        });
        if (!isFinite(finalBB.min.x)) {
            finalBB.set(new THREE.Vector3(-0.5, -0.5, 0), new THREE.Vector3(0.5, 0.5, 0));
        }
        geomBboxRef.current = {
            minX: finalBB.min.x,
            maxX: finalBB.max.x,
            minY: finalBB.min.y,
            maxY: finalBB.max.y,
            minZ: finalBB.min.z,
            maxZ: finalBB.max.z,
        };
        const bbW = finalBB.max.x - finalBB.min.x;
        const bbH = finalBB.max.y - finalBB.min.y;
        fitRef.current = { bbW, bbH };
        updateCameraBase();
        // Swap the previous wordmark for the new one. We keep a single
        // `meshRef` pointing at the assembled group (treated as a Mesh-like
        // container for parallax / disposal). meshRef.current is reused as a
        // scene anchor; we dispose old per-glyph geometries here.
        if (meshRef.current) {
            group.remove(meshRef.current);
            meshRef.current.traverse((child) => {
                if (child.isMesh) {
                    child.geometry?.dispose?.();
                }
            });
        }
        group.add(newGroup);
        // Mesh ref accepts a Group (typed as any-ish below); the rest of
        // the file only uses it for traversal + remove + dispose.
        meshRef.current = newGroup;
        // Quick perf signal in dev logs.
        // eslint-disable-next-line no-console
        console.debug(`[liquid-metal-typography] geometry rebuilt — ${safeWord.length} glyphs, ~${Math.round(triCount)} triangles total`);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [word, fontVersion, extrudeDepth, letterSpacing]);
    // ─── Slider edits → uniform writes (no geometry rebuilds) ───
    React.useEffect(() => {
        uniformsRef.current.u_wobbleAmount.value = wobbleAmount;
    }, [wobbleAmount]);
    React.useEffect(() => {
        uniformsRef.current.u_wobbleSpeed.value = wobbleSpeed;
    }, [wobbleSpeed]);
    React.useEffect(() => {
        uniformsRef.current.u_rippleStrength.value = rippleStrength;
    }, [rippleStrength]);
    React.useEffect(() => {
        uniformsRef.current.u_rippleRadius.value = rippleRadius;
    }, [rippleRadius]);
    React.useEffect(() => {
        uniformsRef.current.u_splashStrength.value = splashStrength;
    }, [splashStrength]);
    React.useEffect(() => {
        const mat = materialRef.current;
        if (!mat)
            return;
        mat.color = new THREE.Color(chromeTint);
        mat.envMapIntensity = envIntensity;
        mat.needsUpdate = true;
    }, [chromeTint, envIntensity]);
    React.useEffect(() => {
        if (rimLightRef.current)
            rimLightRef.current.intensity = rimIntensity * 2.0;
    }, [rimIntensity]);
    // ─── Click → emit splash at pointer location ───
    React.useEffect(() => {
        const el = rootRef.current;
        if (!el)
            return;
        const onDown = (e) => {
            const rect = el.getBoundingClientRect();
            const cx = (e.clientX - rect.left) / Math.max(1, rect.width);
            const cy = (e.clientY - rect.top) / Math.max(1, rect.height);
            const mp = canvasToMeshXY(cx, cy);
            if (!mp)
                return;
            const idx = splashPtrRef.current;
            const slot = uniformsRef.current.u_splash.value[idx];
            if (slot) {
                slot.set(mp.x, mp.y, 1.0, 0.0);
            }
            splashPtrRef.current = (idx + 1) % SPLASH_SLOTS;
        };
        el.addEventListener('pointerdown', onDown);
        return () => {
            el.removeEventListener('pointerdown', onDown);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rootRef]);
    function canvasToMeshXY(u, v) {
        const camera = cameraRef.current;
        const bb = geomBboxRef.current;
        if (!camera || !bb)
            return null;
        const ndc = new THREE.Vector3(u * 2 - 1, -(v * 2 - 1), 0.5);
        ndc.unproject(camera);
        const ro = camera.position.clone();
        const rd = ndc.sub(ro).normalize();
        const planeZ = bb.maxZ;
        const denom = rd.z;
        if (Math.abs(denom) < 1e-6)
            return null;
        const t = (planeZ - ro.z) / denom;
        if (t < 0)
            return null;
        const p = ro.add(rd.multiplyScalar(t));
        return { x: p.x, y: p.y };
    }
    useHeroAnimationFrame(rootRef, ({ delta, elapsed }) => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        const group = groupRef.current;
        if (!renderer || !scene || !camera || !group)
            return;
        if (!reducedMotion) {
            uniformsRef.current.u_time.value = elapsed;
        }
        const inputActive = !!input?.active;
        if (inputActive) {
            const mp = canvasToMeshXY(input.x, input.y);
            if (mp) {
                cursorMeshRef.current.x = mp.x;
                cursorMeshRef.current.y = mp.y;
                cursorMeshRef.current.active = true;
            }
        }
        else {
            cursorMeshRef.current.active = false;
        }
        const slot0 = uniformsRef.current.u_pointers.value[0];
        if (slot0) {
            const target = cursorMeshRef.current.active ? 1.0 : 0.0;
            const ease = 1 - Math.exp(-delta * 6.0);
            slot0.set(cursorMeshRef.current.x, cursorMeshRef.current.y, slot0.z + (target - slot0.z) * ease, 0.0);
        }
        if (inputActive) {
            const cur = cursorMeshRef.current;
            const last = lastEmitPosRef.current;
            const since = elapsed - lastEmitTimeRef.current;
            let shouldEmit = false;
            if (!last) {
                shouldEmit = true;
            }
            else {
                const dx = cur.x - last.x;
                const dy = cur.y - last.y;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d > 0.25 || since > 0.18)
                    shouldEmit = true;
            }
            if (shouldEmit) {
                const idx = ripplePtrRef.current;
                const slot = uniformsRef.current.u_pointers.value[idx];
                if (slot) {
                    slot.set(cur.x, cur.y, 0.85, 0.0);
                }
                let next = idx + 1;
                if (next >= RIPPLE_SLOTS)
                    next = 1;
                ripplePtrRef.current = next;
                lastEmitPosRef.current = { x: cur.x, y: cur.y };
                lastEmitTimeRef.current = elapsed;
            }
        }
        for (let i = 1; i < RIPPLE_SLOTS; i++) {
            const s = uniformsRef.current.u_pointers.value[i];
            if (s && s.z > 0.0001) {
                s.w += delta;
                if (s.w > 1.0)
                    s.z = 0;
            }
        }
        for (let i = 0; i < SPLASH_SLOTS; i++) {
            const s = uniformsRef.current.u_splash.value[i];
            if (s && s.z > 0.0001) {
                s.w += delta;
                if (s.w > 1.1)
                    s.z = 0;
            }
        }
        // Camera parallax — moves the camera (subject); the bg plane is
        // screen-locked in clip space so it doesn't swim.
        const px = (input?.x ?? 0.5) * 2 - 1;
        const py = (input?.y ?? 0.5) * 2 - 1;
        const base = camBaseRef.current;
        const drift = reducedMotion ? 0 : Math.sin(elapsed * 0.35) * 0.12;
        const camTargetX = px * base.z * 0.06 + drift;
        const camTargetY = -py * base.z * 0.045;
        const ease2 = 1 - Math.exp(-delta * 3.0);
        camera.position.x += (camTargetX - camera.position.x) * ease2;
        camera.position.y += (camTargetY - camera.position.y) * ease2;
        camera.position.z += (base.z - camera.position.z) * ease2;
        camera.lookAt(0, -base.y, 0);
        // First-frame gate (env should already be ready since we built it
        // synchronously in init; the 1.5s fallback only catches PMREM
        // failure).
        const now = performance.now();
        if (!envReadyRef.current && now - startMsRef.current < 1500) {
            renderer.clear();
            return;
        }
        renderer.render(scene, camera);
    });
    return (_jsx("canvas", { ref: canvasRef, className: "crazygl-lmt-canvas", "aria-hidden": "true" }));
}
