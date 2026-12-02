import type { ReactNode } from 'react';
import styles from './Flag.module.css';

/** Horizontal bands, top to bottom (or left to right when `vertical`). */
function bands(colours: readonly string[], vertical = false): ReactNode {
  const size = (vertical ? 30 : 20) / colours.length;
  return colours.map((fill, i) =>
    vertical ? (
      <rect key={i} x={i * size} width={size} height={20} fill={fill} />
    ) : (
      <rect key={i} y={i * size} width={30} height={size} fill={fill} />
    ),
  );
}

const STRIPE = 20 / 13;

const UNITED_STATES = (
  <>
    <rect width={30} height={20} fill="#fff" />
    {Array.from({ length: 7 }, (_, i) => (
      <rect key={i} y={i * 2 * STRIPE} width={30} height={STRIPE} fill="#b22234" />
    ))}
    <rect width={12} height={7 * STRIPE} fill="#3c3b6e" />
    {Array.from({ length: 12 }, (_, i) => (
      <circle
        key={i}
        cx={1.5 + (i % 4) * 3 + (Math.floor(i / 4) % 2) * 1.5}
        cy={1.8 + Math.floor(i / 4) * 3.4}
        r={0.55}
        fill="#fff"
      />
    ))}
  </>
);

/** One simplified fleur-de-lis, drawn in a 10 × 10 box. */
const LEFT_PETAL =
  'M4.4 6.3C3 7 .8 6.6.6 4.6.5 3.2 2.2 2.6 2.9 3.8 2 3.8 1.8 4.9 2.6 5.4 3.3 5.8 4 5.6 4.4 5.2Z';
const FLEUR = (
  <>
    <path d="M5 0C6.3 1.6 6.6 3.6 5.6 6H4.4C3.4 3.6 3.7 1.6 5 0Z" />
    <path d={LEFT_PETAL} />
    <path d={LEFT_PETAL} transform="matrix(-1 0 0 1 10 0)" />
    <rect x={2.6} y={6} width={4.8} height={1} />
    <path d="M4.4 7.2H5.6L6.6 9.6 5 8.7 3.4 9.6Z" />
  </>
);

const QUEBEC = (
  <>
    <rect width={30} height={20} fill="#003da5" />
    <rect x={13.5} width={3} height={20} fill="#fff" />
    <rect y={8.5} width={30} height={3} fill="#fff" />
    <g fill="#fff">
      {[
        [6.75, 4.25],
        [23.25, 4.25],
        [6.75, 15.75],
        [23.25, 15.75],
      ].map(([x, y]) => (
        <g key={`${x},${y}`} transform={`translate(${x! - 2} ${y! - 2}) scale(0.4)`}>
          {FLEUR}
        </g>
      ))}
    </g>
  </>
);

const MEXICO = (
  <>
    {bands(['#006847', '#fff', '#ce1126'], true)}
    <ellipse cx={15} cy={9.6} rx={2} ry={2.4} fill="#8c5a2b" />
    <path d="M12.4 11.4C13 13.2 17 13.2 17.6 11.4" fill="none" stroke="#006847" strokeWidth={0.9} />
  </>
);

const INDIA = (
  <>
    {bands(['#ff9933', '#fff', '#138808'])}
    {/* The Ashoka Chakra: a navy wheel with (a few of its 24) spokes. */}
    <circle cx={15} cy={10} r={2.6} fill="none" stroke="#000080" strokeWidth={0.55} />
    <g stroke="#000080" strokeWidth={0.3}>
      {Array.from({ length: 6 }, (_, i) => {
        const angle = (i * Math.PI) / 6;
        const dx = Math.cos(angle) * 2.6;
        const dy = Math.sin(angle) * 2.6;
        return <line key={i} x1={15 - dx} y1={10 - dy} x2={15 + dx} y2={10 + dy} />;
      })}
    </g>
    <circle cx={15} cy={10} r={0.5} fill="#000080" />
  </>
);

const BANGLADESH = (
  <>
    <rect width={30} height={20} fill="#006a4e" />
    {/* The red disc sits a little toward the flagpole. */}
    <circle cx={13.5} cy={10} r={6} fill="#f42a41" />
  </>
);

/** Tamil is official in India, Sri Lanka and Singapore, so no one flag: the letter த (ta). */
const TAMIL = (
  <>
    <rect width={30} height={20} fill="#9b1c31" />
    <text
      x={15}
      y={14.6}
      textAnchor="middle"
      fontSize={12.5}
      fontWeight={700}
      fill="#fff"
      fontFamily="'Nirmala UI', 'Noto Sans Tamil', 'Tamil Sangam MN', sans-serif"
    >
      த
    </text>
  </>
);

/** Chinese is written in two scripts used across several countries, so a character tile for each. */
function hanTile(character: string, fill: string): ReactNode {
  return (
    <>
      <rect width={30} height={20} fill={fill} />
      <text
        x={15}
        y={14.8}
        textAnchor="middle"
        fontSize={13}
        fontWeight={700}
        fill="#fff"
        fontFamily="'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'Noto Sans SC', sans-serif"
      >
        {character}
      </text>
    </>
  );
}

/** Philippines: blue over red, a white triangle at the hoist with the sun and three stars. */
const PHILIPPINES = (
  <>
    <rect width={30} height={10} fill="#0038a8" />
    <rect y={10} width={30} height={10} fill="#ce1126" />
    <path d="M0 0L17.3 10L0 20Z" fill="#fff" />
    <circle cx={5.8} cy={10} r={2.1} fill="#fcd116" />
    <g fill="#fcd116">
      {[
        [1.7, 3],
        [1.7, 17],
        [13.6, 10],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={0.75} />
      ))}
    </g>
  </>
);

const FLAGS: Record<string, ReactNode> = {
  en_US: UNITED_STATES,
  de: bands(['#000', '#dd0000', '#ffce00']),
  fr_FR: bands(['#0055a4', '#fff', '#ef4135'], true),
  fr_QC: QUEBEC,
  es_ES: (
    <>
      <rect width={30} height={20} fill="#aa151b" />
      <rect y={5} width={30} height={10} fill="#f1bf00" />
    </>
  ),
  es_MX: MEXICO,
  ru: bands(['#fff', '#0039a6', '#d52b1e']),
  pl: bands(['#fff', '#dc143c']),
  hi: INDIA,
  bn: BANGLADESH,
  ta: TAMIL,
  tl: PHILIPPINES,
  zh_hans: hanTile('简', '#c8102e'),
  zh_hant: hanTile('繁', '#8a1538'),
};

/** The flag that stands for a language, as a small decorative image. */
export function Flag({ code }: { code: string }) {
  const flag = FLAGS[code];
  if (!flag) return <span className={styles.flag} aria-hidden="true" />;
  return (
    <svg className={styles.flag} viewBox="0 0 30 20" aria-hidden="true" focusable="false">
      {flag}
    </svg>
  );
}
