import React from 'react';
const ink = '#323d36',
  sage = '#58816c',
  coral = '#e05b49',
  gold = '#ebb34f',
  deep = '#236059',
  peach = '#ffcf91',
  paper = '#fff6db';
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
function Pine({ x, y, h = 70, c = deep }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${h / 90})`}>
      <path d="M0 0V-60" stroke="#855940" strokeWidth="5" />
      <path
        fill={c}
        d="M0 -94L-14 -59L-7 -61L-21 -35L-12 -39L-26 -9Q-7 -3 26 -9L12 -38L22 -34L7 -62L15 -59Z"
      />
      <path d="M0 -81V-7L26 -9L12 -38L22 -34L7 -62L15 -59Z" fill="#182e351f" />
    </g>
  );
}
function Pot({ x, y, s = 1, color = coral }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path fill={color} d="M-15 0 Q-37 -9 -24 -28Q-7 -43 -13 -53H13Q7 -43 24 -28Q37 -9 15 0Z" />
      <path
        d="M-27 -18Q0 -11 27 -18M-26 -25Q0 -17 26 -25M-13 -52H13"
        stroke={paper}
        strokeWidth="3"
        fill="none"
      />
      <path d="M-18 -7Q-32 -16 -15 -35" stroke="#923923" strokeOpacity=".25" strokeWidth="6" fill="none" />
    </g>
  );
}
function Tent({ x, y, s = 1, c = coral, kind = 0 }) {
  return (
    <g transform={`translate(${x},${y}) scale(${s})`}>
      <path fill="#61333320" d="M-74 1L69 -20L117 4L43 10Z" />
      <path fill="#875133" d="M-68 0V-105H64V0Z" />
      <path fill="#75462e" d="M-68 -105H64V-71L-68 -50Z" />
      {many(4, (i) => (
        <path
          key={i}
          d={`M${-69 + i * 43} -106v106`}
          stroke="#ca8249"
          strokeWidth={i === 0 || i === 3 ? 6 : 2}
        />
      ))}
      <path fill={c} d="M-84 -98L0 -153L84 -98Z" />
      <path fill={paper} d="M-60 -98L0 -153L-36 -98ZM-12 -98L0 -153L12 -98ZM36 -98L0 -153L60 -98Z" />
      {many(7, (i) => (
        <path key={i} fill={i % 2 ? paper : c} d={`M${-84 + 24 * i} -99h24v9a12 12 0 0 1 -24 0Z`} />
      ))}
      <path d="M0 -151v-22l25 8L0 -158" fill={c} />
      <path d="M0 -151v-22" stroke={ink} strokeWidth="2" />
      <path fill={kind === 0 ? '#e9a969' : '#f9dfac'} d="M-73 -41H70V1H-73Z" />
      <path d="M-73 -41H70" stroke="#ffdb9b" strokeWidth="7" />
      {many(8, (i) => (
        <path key={i} d={`M${-68 + 18 * i} -35v33`} stroke="#a7543038" strokeWidth="2" />
      ))}
      {kind === 0 ? (
        <>
          <Pot x={-49} y={-45} s={0.49} color={peach} />
          <Pot x={-16} y={-45} s={0.54} />
          <Pot x={40} y={-45} s={0.48} color="#71beb2" />
          <Pot x={14} y={-45} s={0.27} color={paper} />
        </>
      ) : (
        many(4, (i) => (
          <g key={i}>
            <rect
              x={-58 + 30 * i}
              y={-72 + (i % 2) * 6}
              width="24"
              height={27 - (i % 2) * 6}
              rx="1"
              fill={[peach, paper, coral, gold][i]}
            />
            <circle cx={-46 + 30 * i} cy={-56} r="6" fill={i % 2 ? deep : paper} />
          </g>
        ))
      )}
    </g>
  );
}
function Leaf({ x, y, s = 1 }) {
  return (
    <g transform={`translate(${x},${y}) scale(${s})`}>
      {many(7, (i) => (
        <ellipse
          key={i}
          cy="-20"
          rx="7"
          ry={20 + (i % 3) * 5}
          transform={`rotate(${(i - 3) * 26})`}
          fill={[deep, sage, '#91a04c'][i % 3]}
        />
      ))}
    </g>
  );
}
export function Panorama() {
  return (
    <svg className="panorama" viewBox="0 0 720 275" aria-hidden="true">
      <defs>
        <linearGradient id="mist">
          <stop stopColor="#ffedcf" />
          <stop offset=".27" stopColor="#ffedcf" stopOpacity="0" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence baseFrequency=".6" numOctaves="3" stitchTiles="stitch" />
        </filter>
      </defs>
      <circle cx="401" cy="98" r="63" fill="#ffb24a" />
      <path
        fill="#fff8e6"
        d="M146 71q5 -10 34 -11q16 -27 39 -9q19 -2 27 12l44 8ZM462 44q9 -12 33 -10q17 -20 36 -3q20 1 29 13Z"
      />
      <path d="M46 174L156 128L212 137L313 66L383 129L465 76L514 103L636 38L720 73V199Z" fill="#c7b69a" />
      <path
        d="M273 94L313 66L351 101L319 88L307 98L304 87ZM591 62L636 38L681 57L644 54L626 61L628 52Z"
        fill="#fff2d7"
      />
      <path d="M10 205Q111 96 251 154T491 132T720 104V194Z" fill="#90ae8c" />
      <path d="M105 176L315 166L372 179L510 151L720 140V216H100" fill="#6eaca8" />
      <path d="M239 181h59m-32 6h58m18 -8h44" stroke="#ffedcf" strokeWidth="3" />
      <path fill="#eab874" d="M0 264Q137 190 280 206T552 177L720 151V275H0Z" />
      <path fill="#ffda99" d="M103 275Q293 198 492 214L707 275" />
      <path d="M0 0H255V275H0Z" fill="url(#mist)" />
      {many(13, (i) => (
        <Pine key={i} x={465 + i * 23} y={194 - i * 2} h={47 + ((i * 29) % 50)} c={i % 2 ? sage : deep} />
      ))}
      <Pine x={688} y={208} h={197} />
      <Pine x={244} y={222} h={82} c={sage} />
      <Pine x={216} y={235} h={56} />
      <Tent x={567} y={215} s={0.82} c={deep} kind={1} />
      <Tent x={411} y={240} s={1.06} />
      <path d="M85 0Q236 107 411 57Q529 85 720 1" stroke="#764734" strokeWidth="1.6" fill="none" />
      {many(20, (i) => {
        const x = 107 + i * 31,
          y =
            x < 411
              ? 107 * (2 * ((x - 85) / 326)) - 157 * ((x - 85) / 326) ** 2
              : 57 + 56 * ((x - 411) / 309) - 112 * ((x - 411) / 309) ** 2;
        return (
          <path
            key={i}
            fill={[coral, deep, gold, '#d06b42'][i % 4]}
            d={`M${x - 10} ${y - 1}l20 0 -10 20Z`}
            transform={`rotate(${x < 411 ? 34 - (x - 85) * 0.17 : 10 - (x - 411) * 0.135} ${x} ${y})`}
          />
        );
      })}
      <g fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round">
        <path d="M270 30q7 -1 12 5q4 -7 11 -8M302 22q5 -1 9 3q4 -6 9 -6M180 99q7 -1 12 5q4 -7 11 -8" />
      </g>
      <path d="M540 275Q598 224 720 191V275M84 275Q230 236 355 275Z" fill="#92a556" />
      <Leaf x={675} y={262} s={1.64} />
      <Leaf x={298} y={258} />
      <Leaf x={193} y={281} s={1.26} />
      <Leaf x={540} y={290} s={1.3} />
      <Pot x={628} y={279} s={1.32} color="#bb5732" />
      <Pot x={255} y={270} s={0.9} color="#d77c44" />
      {many(11, (i) => (
        <g
          key={i}
          transform={`translate(${i < 6 ? 104 + i * 33 : 493 + (i - 6) * 44},${248 + ((i * 13) % 27)})`}
        >
          {many(5, (j) => (
            <ellipse
              key={j}
              cy="-6"
              rx="4"
              ry="6"
              transform={`rotate(${j * 72})`}
              fill={i % 2 ? paper : gold}
            />
          ))}
          <circle r="4" fill={coral} />
        </g>
      ))}
      <path d="M0 0H720V275H0Z" filter="url(#grain)" opacity=".08" />
    </svg>
  );
}
export function Product({ i }) {
  const k = [0, 1, 2, 3, 4, 5, 1, 6, 0, 3, 3, 4, 1, 2, 5][i];
  return (
    <svg viewBox="0 0 140 113" aria-hidden="true">
      <ellipse cx="72" cy="95" rx="46" ry="6" fill="#46372419" />
      {k === 0 && (
        <g transform="rotate(-8 70 51)">
          <circle cx="100" cy="59" r="17" fill="none" stroke="#b45f3f" strokeWidth="9" />
          <path d="M31 35L35 78Q38 99 87 90Q97 88 98 35" fill="#cb6943" />
          <ellipse cx="64.5" cy="35" rx="34" ry="9" fill="#783c2c" stroke="#f69661" strokeWidth="4" />
          <path d="M37 61 Q56 80 73 63T99 60" stroke={paper} strokeWidth="4" fill="none" />
          <circle cx="62" cy="56" r="6" fill={peach} />
        </g>
      )}
      {k === 1 && (
        <g transform="rotate(12 70 54)">
          <circle cx="70" cy="23" r="15" fill="none" stroke="#a46130" strokeWidth="5" />
          {many(9, (j) => (
            <path
              key={j}
              stroke={j % 2 ? '#cf724a' : '#fff3cd'}
              strokeWidth="6"
              fill="none"
              d={`M${60 + j * 2.5} 34Q${38 + j * 8} 68 ${41 + j * 7} 94`}
            />
          ))}
          <rect x="55" y="35" width="30" height="15" rx="6" fill={deep} />
          <path d="M55 41h30" stroke={peach} strokeWidth="3" />
        </g>
      )}
      {k === 2 && (
        <>
          <path d="M43 38H97V86C97 101 43 101 43 86Z" fill="#e59a36" />
          <ellipse cx="70" cy="39" rx="27" ry="8" fill="#fff0c7" />
          <path d="M70 38V27" stroke="#613127" strokeWidth="3" />
          <path d="M70 32Q56 28 71 8Q83 27 70 32" fill="#ef5733" />
          <rect x="49" y="54" width="42" height="28" rx="2" fill={paper} />
          <circle cx="70" cy="68" r="8" fill={coral} />
        </>
      )}
      {k === 3 && (
        <g transform="rotate(9 70 50)">
          <rect x="37" y="11" width="69" height="86" fill={paper} />
          <rect x="43" y="17" width="57" height="66" fill="#abd2c6" />
          <circle cx="82" cy="35" r="11" fill={gold} />
          <path d="M43 70L69 31L100 73V83H43Z" fill={deep} />
          <path d="M43 68L59 50L100 78V83H43Z" fill={sage} />
        </g>
      )}
      {k === 4 && (
        <>
          <rect x="43" y="30" width="54" height="65" rx="12" fill="#c97524" />
          <rect x="43" y="24" width="54" height="13" rx="4" fill="#733e27" />
          <rect x="43" y="47" width="54" height="34" fill={paper} />
          <Pot x={70} y={74} s={0.38} />
        </>
      )}
      {k === 5 && (
        <>
          <Leaf x={70} y={64} s={1.1} />
          <path d="M42 54H98L90 94H50Z" fill="#d57245" />
          <rect x="39" y="53" width="62" height="9" rx="3" fill="#9a4a2c" />
        </>
      )}
      {k === 6 && (
        <>
          <path d="M37 33H103L94 95H46Z" fill={paper} />
          <path d="M39 51H101L97 80H43Z" fill={deep} />
          <circle cx="70" cy="65" r="9" fill={gold} />
          <rect x="34" y="24" width="72" height="12" rx="4" fill={ink} />
        </>
      )}
    </svg>
  );
}
