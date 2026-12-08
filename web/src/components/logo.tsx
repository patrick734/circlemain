import { SITE } from "@/config/site";

/** The Circles mark: a ring of members (green) with the member whose turn it is (violet) and the pot in the middle.
 *  Drawn on a 64 grid; the cut-out uses the panel colour. */
export const GREEN = "#4ADE80";
export const VIOLET = "#C084FC";
export const CUT = "#0A0D10";
export const MARK: [string, string][] = [
  ["M32 8a24 24 0 1 1 0 48a24 24 0 1 1 0-48zm0 7a17 17 0 1 0 0 34a17 17 0 1 0 0-34z", GREEN],
  ["M32 0.5a11 11 0 1 1 0 22a11 11 0 1 1 0-22z", CUT],
  ["M32 3.5a8 8 0 1 1 0 16a8 8 0 1 1 0-16z", VIOLET],
  ["M32 25a7 7 0 1 1 0 14a7 7 0 1 1 0-14z", GREEN],
];

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(74,222,128,0.35))" } : undefined}>
      {MARK.map(([d, fill], i) => (
        <path key={i} d={d} fill={fill} />
      ))}
    </svg>
  );
}

/** The brand name as a logo, in green. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}
