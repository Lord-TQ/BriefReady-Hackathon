// Original layered alpine landscape. Fixed seeds keep the shoreline stable on re-render.
import { memo } from "react";
export const Landscape = memo(function Landscape() {
  let seed = 917;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function forest(
    start: number,
    end: number,
    count: number,
    base: (x: number) => number,
    h: number,
    color: string,
  ) {
    return (
      <g fill={color}>
        {Array.from({ length: count }, (_, i) => {
          const x = start + (end - start) * rand(),
            y = base(x),
            s = h * (0.22 + rand() * 0.78);
          return (
            <use
              key={i}
              href="#pine"
              transform={
                "translate(" + x + " " + y + ") scale(" + s / 100 + ")"
              }
            />
          );
        })}
      </g>
    );
  }
  return (
    <svg
      aria-hidden="true"
      className="landscape"
      viewBox="0 0 840 260"
      preserveAspectRatio="xMaxYMid slice"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#90beff" />
          <stop offset=".57" stopColor="#fee8cb" />
          <stop offset="1" stopColor="#ffdbac" />
        </linearGradient>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#c1e9f4" />
          <stop offset="1" stopColor="#669cda" />
        </linearGradient>
        <linearGradient id="mist">
          <stop stopColor="#e7f0ff" />
          <stop offset=".18" stopColor="#e7f0ff" stopOpacity=".96" />
          <stop offset=".55" stopColor="#e7f0ff" stopOpacity="0" />
        </linearGradient>
        <path
          id="pine"
          d="M-1 0L-1 -9 -18 -7 -11 -14 -19 -13 -10 -22 -16 -20 -8 -30 -15 -28 -7 -39 -13 -37 -6 -48 -12 -45 -5 -57 -9 -54 -4 -66 -7 -64 -3 -75 -5 -74 0 -101 5 -74 3 -75 7 -64 4 -66 9 -55 5 -57 12 -45 6 -48 13 -38 7 -40 14 -29 8 -31 16 -21 9 -23 18 -13 11 -15 19 -8 1 -9 1 0Z"
        />
        <filter id="paper">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".69"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <path fill="url(#sky)" d="M0 0H840V260H0z" />
      <circle cx="581" cy="85" r="43" fill="#fff7da" />
      <g fill="#fffbef" opacity=".66">
        <path d="M275 64h215l-38-5-15-5-17 1-19-7-18 2-13 7-34-1zM612 37h166l-43-5-9-4-17 1-13-5-38 9zM485 99h175l-54-3-18-4-15 3z" />
      </g>
      <path
        fill="#93afe0"
        d="M0 159L318 87 372 112 420 78 454 97 497 62 540 105 581 124 628 91 653 98 714 40 788 93 840 63V190H0Z"
      />
      <path
        fill="#668bc7"
        d="M292 148L390 105 437 123 474 112 497 119 530 106 548 126 563 124 576 139 612 140 664 99 682 94 714 40 718 61 744 73 761 91 840 89V190H0Z"
      />
      <path
        fill="#fff4e0"
        d="M460 92L497 62 540 105 507 83 516 98 494 76 466 106 477 88ZM664 88L714 40 754 69 726 59 741 78 713 54 699 80 697 65 676 88 689 68Z"
      />
      <path
        fill="#486fb0"
        d="M0 164L287 109 345 100 380 123 409 126 475 149 544 158 577 171 613 156 646 153 681 136 732 120 772 83 840 58V191H0Z"
      />
      {forest(280, 570, 180, (x) => 110 + (x - 280) * 0.246, 17, "#486fb0")}
      {forest(610, 840, 220, (x) => 171 - (x - 610) * 0.4, 32, "#365998")}
      <path
        fill="#365998"
        d="M0 190L287 117 337 121 400 148 439 154 508 181 610 170 840 76V193Z"
      />
      <path fill="url(#lake)" d="M0 181H840V260H0z" />
      <path
        fill="#5486c0"
        d="M0 181H438L516 192 468 194 497 198 392 209 307 235 0 230Z M840 181H591L647 188 611 190 717 206 840 229Z"
      />
      {Array.from({ length: 100 }, (_, i) => (
        <rect
          key={i}
          x={350 + rand() * 500}
          y={182 + rand() * 80}
          width={rand() * 55 + 3}
          height={rand() * 1.5}
          fill="#e7faff"
          opacity={rand() * 0.72}
        />
      ))}
      <path fill="#234579" d="M625 187L694 171 750 150 840 99V182Z" />
      {forest(628, 840, 140, (x) => 188 - (x - 628) * 0.3, 56, "#234579")}
      <path
        fill="#192f56"
        d="M492 260L573 240 625 235 687 208 773 190 840 110V260Z"
      />
      {forest(748, 845, 38, (x) => 222 - (x - 748) * 0.45, 163, "#192f56")}
      <g transform="translate(634 142)">
        <path fill="#d86b41" d="M0 68L33 15 101 17 129 68Z" />
        <path fill="#f8bc78" d="M0 68L33 15 66 68V80H0Z" />
        <path fill="#904440" d="M66 66H129V80H66Z" />
        <path fill="#172c4a" d="M-8 69L32 7 103 8 140 69H63L32 21 1 69Z" />
        <path fill="#e97948" d="M32 7L103 8 140 69H70Z" />
        <path
          stroke="#fbb371"
          strokeWidth="2"
          d="M45 10L80 67M57 10L92 67M69 10L104 67M81 10L116 67M93 10L128 67"
        />
        <path fill="#273558" d="M18 82V57L32 34 47 57V82Z" />
        <path
          fill="#ffdd93"
          d="M21 60H30V74H21ZM34 60H44V74H34ZM22 56L32 40 42 56ZM77 71H91V78H77ZM98 71H112V78H98Z"
        />
        <path fill="#9f4e36" d="M82 30V0H91V41Z" />
      </g>
      <path fill="#172c50" d="M530 258L606 228 673 219 738 221 840 183V260Z" />
      {forest(554, 645, 14, (x) => 248 - (x - 554) * 0.2, 72, "#172c50")}
      {forest(782, 854, 13, (x) => 260, 239, "#122746")}
      <path
        fill="#254373"
        d="M0 183L287 138 379 181 431 210 524 234 364 229 475 260H0Z"
      />
      {forest(250, 435, 100, (x) => 150 + (x - 250) * 0.4, 82, "#254373")}
      <g stroke="#223e63" strokeWidth="2" fill="none" strokeLinecap="round">
        <path d="M414 38q8 0 12 7 1-7 10-10M447 28q6 0 9 4 2-5 7-6M447 53q4 0 7 4 2-5 7-5" />
      </g>
      <rect width="100%" height="100%" filter="url(#paper)" opacity=".09" />
      <path fill="url(#mist)" d="M0 0H840V260H0Z" />
    </svg>
  );
});
