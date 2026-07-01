import * as React from 'react';
import CrazyGLWrapper, {
	useHeroReady,
	type HeroComponentProps,
} from '@crazygl/core';
import metadata from './metadata.json';
import './style.css';

/* ─────────────────────────────────────────────────────────────────────────
   Liquid Metal Typography

   A heavy 3D headline rendered as molten chrome. Letters are real Three.js
   TextGeometry, their surface is subtly displaced by a SATURATED, capped
   FBM noise field injected through MeshPhysicalMaterial.onBeforeCompile.
   The chrome reflects a user-selectable HDRI (or a procedural studio fall-
   back) and floats over an image/video backdrop with a soft overlay wash.

   Physics statement
     - Material: MeshPhysicalMaterial({ metalness: 1, roughness: 0.05,
       clearcoat: 1, color: chromeTint }) — F0-tinted PURE mirror (catalog:
       "Metal / mercury / chrome"). No diffuse component; the metal IS the
       reflection. envMapIntensity = envIntensity slider.
     - HDRI: user picks any image; loaded via TextureLoader with
       EquirectangularReflectionMapping + sRGBColorSpace, then PMREM-
       prefiltered for IBL. If empty / fails, we fall back to a procedural
       1024×512 equirect (vertical sky→floor gradient + discrete
       softboxes, NO horizontal continuous bands — catalog rule).
     - Vertex displacement: per-vertex 3D FBM (3 octaves of value noise
       with the catalog's multi-step non-linear hash — never fract(sin)).
       Sum of ambient + pointer ripple + click splash is SATURATED via
       tanh() and capped at 3% of letter size — even at slider=1 the
       surface stays continuous (no tearing, adversarial fix #3).
     - Pointer ripple: shader samples 8 stored cursor positions (CPU-side
       ring buffer). For each, a Gaussian wavefront centred at the vertex
       distance from the cursor, expanding at constant speed with age. The
       live cursor adds a stationary Gaussian depression.
     - Click splash: single expanding ring per slot — `exp(-((d-age*v)/w)^2)`
       Gaussian, lifetime ~1.0s. Catalog: single-wavefront, NOT bullseye.
     - Background: cover-fit image OR video on a screen-locked NDC plane
       behind the text. Subject (text + camera) parallaxes; backdrop stays
       put. Overlay color × opacity is mixed over the image so the chrome
       has contrast against any photo.

   References
     - three.js example "webgl_geometry_text_shapes" (TextGeometry).
     - three.js PMREMGenerator + MeshPhysicalMaterial source.
     - Karis 2013 "Real Shading in Unreal Engine 4" — metallic F0.
     - Skill catalog: "Metal / mercury / chrome", "Procedural HDRI",
       "Image-backed background (cover-fit sampling)".

   Coordinate spaces
     fragCoord — pixel coords on the canvas [0..res.x] × [0..res.y]
     ndc       — three normalized device coords [-1..1]²
     world     — three scene world units; text centered near origin XY,
                 camera at base z ~ 6 (fitted to viewport).
     meshXY    — mesh-local 2D (x, y) projected on the text plane; used
                 by ripple distance falloff.
     u_input   — wrapper pointer 0..1 (top-left origin); converted to
                 meshXY via inverse projection in JS for shader feed.
   ───────────────────────────────────────────────────────────────────────── */

const LiquidMetalStage = React.lazy(() => import('./LiquidMetalStage'));

function LiquidMetalTypographyHero(props: HeroComponentProps) {
	const {
		size,
		input,
		reducedMotion,
		rootRef,
		heading = 'LIQUID',
		subheading = '',
		ctaLabel = 'Discover',
		ctaTextColor = '#06070b',
		ctaBgColor = '#f4f6fb',
		headingFontFamily = 'Inherit',
		headingFontWeight = 700,
		extrudeDepth = 0.22,
		letterSpacing = 0.04,
		chromeTint = '#eef2f6',
		wobbleAmount = 0.3,
		wobbleSpeed = 1.0,
		rippleStrength = 0.6,
		rippleRadius = 0.3,
		splashStrength = 1.0,
		rimIntensity = 1.4,
		envIntensity = 1.2,
		envHdri = 'https://crazygl.com/samples/hdri1.jpg',
		backgroundImage = 'https://crazygl.com/samples/nature5.avif',
		backgroundOverlay = '#000000',
		backgroundOverlayOpacity = 0.3,
		// ONE prop. Accepts EITHER a string URL OR a function — wraps the
		// spec's "string | (() => void)" contract.
		onCTAClick = '',
	} = props as any;

	const [mounted, setMounted] = React.useState(false);
	React.useEffect(() => setMounted(true), []);

	useHeroReady(props);

	const handleCTAClick = (e: React.MouseEvent) => {
		if (typeof onCTAClick === 'function') {
			e.preventDefault();
			(onCTAClick as (e: React.MouseEvent) => void)(e);
			return;
		}
		if (typeof onCTAClick === 'string' && onCTAClick.length > 0) {
			e.preventDefault();
			window.location.href = onCTAClick;
			return;
		}
	};

	// Single-subject hero: the effect IS the headline string. We render the
	// FIRST non-empty line as the chrome wordmark (textarea heading lets
	// the user multiline, but only line 1 becomes geometry).
	const chromeWord = ((heading ?? 'LIQUID') as string)
		.toString()
		.split('\n')
		.map((l) => l.trim())
		.find((l) => l.length > 0) || 'LIQUID';
	const subText = (subheading ?? '').toString().trim();

	const ctaStyle: React.CSSProperties = {
		color: ctaTextColor,
		background: ctaBgColor,
	};

	return (
		<>
			<crazygl-stage
				style={
					{
						position: 'absolute',
						inset: 0,
						zIndex: 0,
						overflow: 'hidden',
						background: '#000',
					} as React.CSSProperties
				}
			>
				{mounted ? (
					<React.Suspense fallback={null}>
						<LiquidMetalStage
							rootRef={rootRef}
							size={size}
							input={input}
							reducedMotion={reducedMotion}
							word={chromeWord}
							headingFontFamily={headingFontFamily}
							headingFontWeight={String(headingFontWeight)}
							extrudeDepth={Number(extrudeDepth)}
							letterSpacing={Number(letterSpacing)}
							chromeTint={chromeTint}
							wobbleAmount={Number(wobbleAmount)}
							wobbleSpeed={Number(wobbleSpeed)}
							rippleStrength={Number(rippleStrength)}
							rippleRadius={Number(rippleRadius)}
							splashStrength={Number(splashStrength)}
							rimIntensity={Number(rimIntensity)}
							envIntensity={Number(envIntensity)}
							envHdri={envHdri || ''}
							backgroundImage={backgroundImage || ''}
							backgroundOverlay={backgroundOverlay}
							backgroundOverlayOpacity={Number(backgroundOverlayOpacity)}
						/>
					</React.Suspense>
				) : null}
			</crazygl-stage>

			<div className="crazygl-lmt-vignette" aria-hidden="true" />

			{subText || ctaLabel ? (
				<crazygl-content
					style={
						{
							position: 'absolute',
							inset: 0,
							display: 'flex',
							alignItems: 'flex-end',
							justifyContent: 'center',
							paddingBottom: '8%',
							zIndex: 2,
							pointerEvents: 'none',
						} as React.CSSProperties
					}
				>
					<div className="crazygl-lmt-content">
						{subText ? (
							<crazygl-subheading>{subText}</crazygl-subheading>
						) : null}
						{ctaLabel ? (
							<button
								type="button"
								className="crazygl-lmt-cta"
								onClick={handleCTAClick}
								style={ctaStyle}
							>
								{ctaLabel}
							</button>
						) : null}
					</div>
				</crazygl-content>
			) : null}
		</>
	);
}

export { metadata };
export default function LiquidMetalTypography(props: any) {
	return (
		<CrazyGLWrapper
			hero={LiquidMetalTypographyHero}
			metadata={metadata as any}
			{...props}
		/>
	);
}
