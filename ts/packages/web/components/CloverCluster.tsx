import Image from 'next/image';

/** One glowing clover: a blurred copy behind a crisp copy. */
function Clover({ size, x, y, blur }: { size: number; x: number; y: number; blur: number }) {
  return (
    <div className="absolute" style={{ width: size, height: size, left: x, top: y }}>
      <Image
        src="/clover.png"
        alt=""
        width={size}
        height={size}
        aria-hidden
        className="absolute inset-0 select-none opacity-70"
        style={{ filter: `blur(${blur}px)` }}
      />
      <Image src="/clover.png" alt="" width={size} height={size} aria-hidden className="relative select-none" />
    </div>
  );
}

/**
 * The earn hero brand graphic: one large central clover with four smaller clovers scattered around it,
 * each softly glowing. Positions are taken from the Figma `header/images` frame (614×222) and scaled.
 */
export function CloverCluster({ width = 520 }: { width?: number }) {
  const s = width / 614;
  return (
    <div className="relative shrink-0" style={{ width, height: 222 * s }} aria-hidden>
      <Clover size={48 * s} x={116 * s} y={0} blur={10 * s} />
      <Clover size={80 * s} x={535 * s} y={3 * s} blur={14 * s} />
      <Clover size={80 * s} x={0} y={138 * s} blur={14 * s} />
      <Clover size={48 * s} x={451 * s} y={174 * s} blur={10 * s} />
      <Clover size={220 * s} x={197 * s} y={0} blur={30 * s} />
    </div>
  );
}
