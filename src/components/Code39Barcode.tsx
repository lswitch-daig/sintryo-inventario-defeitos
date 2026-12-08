// Padrão Code 39 (suporta A-Z, 0-9, -, ., espaço, $, /, +, %) em SVG puro (CSP-safe)
const CODE39_TABLE: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
  '*': 'nwnnwnwnn',
};

interface Code39BarcodeProps {
  value: string;
  height?: number;
}

export function Code39Barcode({ value, height = 42 }: Code39BarcodeProps) {
  const clean = value
    .toUpperCase()
    .replace(/[^A-Z0-9\-. $/+%]/g, '');

  if (!clean) return null;

  const encoded = `*${clean}*`;
  const narrow = 1.6;
  const wide = 3.8;
  const gap = 1.6;

  const bars: Array<{ x: number; width: number }> = [];
  let cursor = 0;

  for (let c = 0; c < encoded.length; c++) {
    const pattern = CODE39_TABLE[encoded[c]] || CODE39_TABLE['-'];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === 'w' ? wide : narrow;
      if (i % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
    cursor += gap;
  }

  return (
    <svg
      viewBox={`0 0 ${cursor} ${height}`}
      style={{ width: '100%', maxWidth: 260, height, display: 'block' }}
      role="img"
      aria-label={`Código de barras ${clean}`}
    >
      <rect x="0" y="0" width={cursor} height={height} fill="#ffffff" />
      {bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={0}
          width={bar.width}
          height={height}
          fill="#000000"
        />
      ))}
    </svg>
  );
}
