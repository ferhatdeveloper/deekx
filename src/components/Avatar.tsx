export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const letter = (name.trim()[0] || '?').toUpperCase();
  const hue =
    [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <div
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: 10,
        display: 'grid',
        placeItems: 'center',
        fontSize: size * 0.4,
        fontWeight: 700,
        color: '#fff',
        background: `linear-gradient(145deg, hsl(${hue} 42% 42%), hsl(${(hue + 40) % 360} 48% 32%))`,
        flexShrink: 0,
      }}
    >
      {letter}
    </div>
  );
}
