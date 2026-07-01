import * as React from 'react';
interface StageProps {
    rootRef: React.RefObject<HTMLElement | null>;
    size: {
        width: number;
        height: number;
        dpr: number;
    };
    input: {
        x: number;
        y: number;
        active: boolean;
    };
    reducedMotion: boolean;
    word: string;
    headingFontFamily: string;
    headingFontWeight: string;
    extrudeDepth: number;
    letterSpacing: number;
    chromeTint: string;
    wobbleAmount: number;
    wobbleSpeed: number;
    rippleStrength: number;
    rippleRadius: number;
    splashStrength: number;
    rimIntensity: number;
    envIntensity: number;
    envHdri: string;
    backgroundImage: string;
    backgroundOverlay: string;
    backgroundOverlayOpacity: number;
}
export default function LiquidMetalStage(props: StageProps): import("react/jsx-runtime").JSX.Element;
export {};
