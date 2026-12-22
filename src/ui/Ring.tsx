import "./ring.css";

// The register mark: a circle and a cross, as printers put on every colour of a
// picture. The pale one belongs to the first photo, the red one to the second.
// When both lie on top of each other, the photos do too.

export const ringSize = 132;

/** `kind` first is only drawn; the second one can be held. */
export function RingMark({ kind }: { kind: "first" | "second" }) {
  const middle = ringSize / 2;
  const radius = 46;
  return (
    <svg className={`ring-mark ring-${kind}`} viewBox={`0 0 ${ringSize} ${ringSize}`} width={ringSize} height={ringSize} aria-hidden="true">
      <circle cx={middle} cy={middle} r={radius} />
      <path d={`M${middle - 22} ${middle}h44M${middle} ${middle - 22}v44`} />
      <circle cx={middle} cy={middle} r={7} />
      <path d={`M${middle + radius - 6} ${middle}h12`} />
    </svg>
  );
}
