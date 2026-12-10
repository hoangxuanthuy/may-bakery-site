import { useId } from 'react';

/**
 * Hand-drawn style gift boxes. The lid is its own group so CSS can lift it (see `.giftbox` in
 * tokens.css) and show what is inside: butter cookies, ginger jam, oolong tea, a greeting card.
 */
export type Variant = 'hop-an-nhien' | 'hop-sum-vay' | 'hop-phu-quy';

interface Look {
  body: [string, string];
  side: string;
  inside: string;
  lid: [string, string, string]; // front, side, top
  ribbon: string;
  bow: string;
  knot: string;
  trim?: string;
  pattern: number; // opacity of the gold cloud pattern on the faces
  label: string;
  labelInk: string;
  labelFill: string;
}

const LOOKS: Record<Variant, Look> = {
  'hop-an-nhien': {
    body: ['#e9c995', '#d7b07a'],
    side: '#c39661',
    inside: '#6e4a2c',
    lid: ['#efd3a6', '#c9a06a', '#f6e1bd'],
    ribbon: '#b3261e',
    bow: '#c8352c',
    knot: '#7a1712',
    pattern: 0,
    label: 'An Nhiên',
    labelInk: '#7a1712',
    labelFill: '#fff8ec',
  },
  'hop-sum-vay': {
    body: ['#c4302a', '#8e1a12'],
    side: '#6e130e',
    inside: '#2e0604',
    lid: ['#cf3b31', '#7a1712', '#e0574b'],
    ribbon: '#e0a526',
    bow: '#f2c14e',
    knot: '#b07a12',
    trim: '#f2c14e',
    pattern: 0.32,
    label: 'Sum Vầy',
    labelInk: '#7a1712',
    labelFill: '#fff3d1',
  },
  'hop-phu-quy': {
    body: ['#3b1c18', '#1f0e0c'],
    side: '#160907',
    inside: '#0c0403',
    lid: ['#472420', '#1a0b09', '#5a2f29'],
    ribbon: '#b3261e',
    bow: '#c8352c',
    knot: '#f2c14e',
    trim: '#e0a526',
    pattern: 0.42,
    label: 'Phú Quý',
    labelInk: '#5c0e0a',
    labelFill: '#f2c14e',
  },
};

const CLOUD =
  'M8 40c0-7 6-12 13-11 2-7 11-10 17-5 5-5 14-3 16 4 6 0 10 5 9 10-1 4-4 6-8 6H14c-4 0-6-2-6-4z M30 33c0-3 3-5 5-4s2 4 0 5 M45 31c2-2 5-1 5 2';

function Cookie({ x, y, r = 22 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#d98b2b" />
      <circle cx={x} cy={y} r={r - 3} fill="#f0b552" />
      <circle cx={x} cy={y} r={r - 9} fill="none" stroke="#d98b2b" strokeWidth="1.5" strokeDasharray="3 4" />
      <g fill="#fff3d1">
        <circle cx={x - 6} cy={y - 5} r="1.6" />
        <circle cx={x + 5} cy={y - 7} r="1.4" />
        <circle cx={x + 7} cy={y + 4} r="1.6" />
        <circle cx={x - 4} cy={y + 7} r="1.3" />
      </g>
    </g>
  );
}

function Jar({ x }: { x: number }) {
  return (
    <g>
      <rect x={x} y="98" width="40" height="56" rx="9" fill="#d9822b" />
      <rect x={x + 5} y="104" width="7" height="34" rx="3.5" fill="#ffd28a" opacity=".55" />
      <rect x={x - 3} y="88" width="46" height="14" rx="4" fill="#b3261e" />
      <path d={`M${x - 3} 95h46`} stroke="#7a1712" strokeWidth="1.5" />
      <rect x={x + 7} y="116" width="26" height="16" rx="3" fill="#fff8ec" />
      <text x={x + 20} y="128" textAnchor="middle" fontFamily="'Be Vietnam Pro', sans-serif" fontWeight="700" fontSize="8.5" fill="#7a1712">
        gừng
      </text>
    </g>
  );
}

function TeaTin({ x }: { x: number }) {
  return (
    <g>
      <rect x={x} y="88" width="36" height="66" rx="4" fill="#1f6e52" />
      <ellipse cx={x + 18} cy="88" rx="18" ry="5" fill="#2b8a68" />
      <rect x={x} y="98" width="36" height="5" fill="#e0a526" />
      <rect x={x} y="134" width="36" height="5" fill="#e0a526" />
      <circle cx={x + 18} cy="118" r="8" fill="none" stroke="#f2c14e" strokeWidth="1.6" />
      <path d={`M${x + 14} 118h8M${x + 18} 114v8`} stroke="#f2c14e" strokeWidth="1.4" />
    </g>
  );
}

function Card() {
  return (
    <g transform="rotate(9 270 112)">
      <rect x="252" y="80" width="40" height="56" rx="3" fill="#fff8ec" stroke="#e0a526" strokeWidth="1.5" />
      <circle cx="272" cy="100" r="7" fill="#b3261e" />
      <path d="M260 116h24M260 123h18" stroke="#c9a06a" strokeWidth="1.6" strokeLinecap="round" />
    </g>
  );
}

function Goods({ variant }: { variant: Variant }) {
  return (
    <g className="giftbox-goods">
      {variant === 'hop-phu-quy' && <Card />}
      <Cookie x={96} y={124} r={20} />
      <Cookie x={124} y={118} />
      <Jar x={152} />
      {variant !== 'hop-an-nhien' && <TeaTin x={206} />}
      {variant === 'hop-phu-quy' && <Cookie x={250} y={130} r={16} />}
    </g>
  );
}

export function GiftBox({
  variant,
  open = false,
  float = false,
  title,
  className = '',
}: {
  variant: Variant;
  open?: boolean;
  float?: boolean;
  title?: string;
  className?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const look = LOOKS[variant];
  const grad = `g-${uid}`;
  const pat = `p-${uid}`;
  const trim = look.trim ? { stroke: look.trim, strokeWidth: 2 } : {};
  return (
    <svg
      viewBox="0 0 340 280"
      className={`giftbox ${float ? 'giftbox-float' : ''} ${className}`}
      data-open={open}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.body[0]} />
          <stop offset="1" stopColor={look.body[1]} />
        </linearGradient>
        <pattern id={pat} width="72" height="48" patternUnits="userSpaceOnUse" patternTransform="scale(.75)">
          <path d={CLOUD} fill="none" stroke="#f2c14e" strokeWidth="1.6" strokeLinecap="round" />
        </pattern>
      </defs>

      <ellipse cx="178" cy="248" rx="132" ry="14" fill="#2a1a14" opacity=".16" />

      {/* Inside of the box, then the goods; the front face drawn next hides their lower half. */}
      <path d="M60 140L102 118H292L250 140Z" fill={look.inside} />
      <Goods variant={variant} />

      {/* Body */}
      <path d="M250 140L292 118V218L250 240Z" fill={look.side} {...trim} />
      <rect x="60" y="140" width="190" height="100" fill={`url(#${grad})`} {...trim} />
      {look.pattern > 0 && (
        <>
          <rect x="60" y="140" width="190" height="100" fill={`url(#${pat})`} opacity={look.pattern} />
          <path d="M250 140L292 118V218L250 240Z" fill={`url(#${pat})`} opacity={look.pattern * 0.6} />
        </>
      )}
      <rect x="146" y="140" width="18" height="100" fill={look.ribbon} />
      <path d="M250 182L292 160V174L250 196Z" fill={look.ribbon} opacity=".9" />
      {variant === 'hop-an-nhien' ? (
        <g transform="rotate(-6 104 192)">
          <rect x="74" y="176" width="62" height="30" rx="4" fill={look.labelFill} stroke="#c9a06a" strokeWidth="1.5" />
          <circle cx="80" cy="191" r="2.4" fill="#c9a06a" />
          <text x="108" y="196" textAnchor="middle" fontFamily="'Playfair Display', Georgia, serif" fontWeight="700" fontSize="12.5" fill={look.labelInk}>
            {look.label}
          </text>
        </g>
      ) : (
        <g>
          <rect x="112" y="168" width="86" height="44" rx="10" fill={look.labelFill} stroke={look.trim} strokeWidth="2" />
          <text x="155" y="196" textAnchor="middle" fontFamily="'Playfair Display', Georgia, serif" fontWeight="700" fontSize="17" fill={look.labelInk}>
            {look.label}
          </text>
        </g>
      )}

      {/* Lid */}
      <g className="giftbox-lid" style={{ transformOrigin: '176px 114px' }}>
        <path d="M258 108L300 86V120L258 142Z" fill={look.lid[1]} {...trim} />
        <path d="M52 108L94 86H300L258 108Z" fill={look.lid[2]} {...trim} />
        <rect x="52" y="108" width="206" height="34" fill={look.lid[0]} {...trim} />
        {look.pattern > 0 && <rect x="52" y="108" width="206" height="34" fill={`url(#${pat})`} opacity={look.pattern} />}
        <rect x="146" y="108" width="18" height="34" fill={look.ribbon} />
        <path d="M146 108H164L206 86H188Z" fill={look.ribbon} />
        <path d="M258 118L300 96V108L258 130Z" fill={look.ribbon} opacity=".9" />
        {/* Bow */}
        <g transform="translate(176 96)">
          <path d="M0 0C-18 -22 -46 -20 -40 -4C-36 8 -14 6 0 0Z" fill={look.bow} />
          <path d="M0 0C18 -22 46 -20 40 -4C36 8 14 6 0 0Z" fill={look.bow} />
          <path d="M0 0C-8 10 -16 22 -22 26M0 0C8 10 14 20 22 24" stroke={look.bow} strokeWidth="6" strokeLinecap="round" fill="none" />
          <circle r="7.5" fill={look.knot} />
        </g>
      </g>
    </svg>
  );
}

/** A branch of yellow apricot blossom (hoa mai), the southern Tết flower. */
export function MaiBranch({ className = '' }: { className?: string }) {
  const flowers: [number, number, number][] = [
    [62, 40, 1],
    [118, 70, 0.85],
    [172, 52, 1.1],
    [220, 96, 0.8],
    [262, 78, 0.95],
    [96, 112, 0.7],
  ];
  return (
    <svg viewBox="0 0 320 180" className={className} aria-hidden="true">
      <path d="M-10 20C40 30 80 60 130 70S220 60 330 120" fill="none" stroke="#5c2a17" strokeWidth="5" strokeLinecap="round" />
      <path d="M130 70C150 90 170 96 200 98M80 52C90 80 96 96 100 112M200 62C230 70 250 74 268 78" fill="none" stroke="#5c2a17" strokeWidth="3" strokeLinecap="round" />
      {flowers.map(([x, y, s]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${s})`}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="0" cy="-9" rx="7" ry="9.5" fill="#f2c14e" stroke="#e0a526" strokeWidth="1" transform={`rotate(${a})`} />
          ))}
          <circle r="4.5" fill="#c8352c" />
          <g fill="#7a1712">
            <circle cx="-2" cy="-2" r="1" />
            <circle cx="2.5" cy="-1" r="1" />
            <circle cx="0" cy="2.5" r="1" />
          </g>
        </g>
      ))}
      <g fill="#8a5a1e">
        <ellipse cx="150" cy="80" rx="4" ry="6" transform="rotate(30 150 80)" />
        <ellipse cx="240" cy="90" rx="4" ry="6" transform="rotate(-20 240 90)" />
      </g>
    </svg>
  );
}

/** Thin gold ornament used under section titles. */
export function Ornament({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 16" className={className} aria-hidden="true">
      <path d="M0 8H62M98 8H160" stroke="currentColor" strokeWidth="1.5" />
      <path d="M80 1L87 8L80 15L73 8Z" fill="currentColor" />
      <circle cx="66" cy="8" r="2" fill="currentColor" />
      <circle cx="94" cy="8" r="2" fill="currentColor" />
    </svg>
  );
}
