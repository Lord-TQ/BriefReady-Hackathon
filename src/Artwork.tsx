export function Artwork() {
  return (
    <svg className="art" viewBox="0 0 300 145" aria-hidden="true">
      <g
        stroke="#1a6555"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          d="M15 108 Q6 48 75 66T170 96T285 33"
          fill="none"
          strokeDasharray="3 7"
        />
        <g transform="rotate(-15 105 80)">
          <rect x="59" y="21" width="93" height="110" rx="9" fill="#b8e4ca" />
          <path d="M73 43h45M73 55h30M73 67h28" opacity=".5" />
        </g>
        <g transform="rotate(8 166 80)">
          <rect x="119" y="17" width="102" height="118" rx="9" fill="#276d5c" />
          <rect x="114" y="13" width="102" height="118" rx="9" fill="#fffefa" />
          <path d="M130 35h49M130 45h31" strokeWidth="4" />
          {[60, 81, 102].map((y) => (
            <g key={y}>
              <rect
                x="130"
                y={y}
                width="11"
                height="11"
                rx="3"
                fill="#c9f1d3"
              />
              <path d={"M133 " + (y + 5) + "l3 3 8 -9"} />
              <path
                d={"M152 " + (y + 6) + "h42"}
                stroke="#8ab6a6"
                strokeWidth="3"
              />
            </g>
          ))}
        </g>
        <circle cx="221" cy="104" r="24" fill="#f6d591" />
        <path d="M211 104l7 7 14 -16" strokeWidth="4" />
        <path
          d="M250 22q2 14 14 15-12 2-14 15-2-13-14-15 12-1 14-15ZM34 24q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z"
          fill="#ffdf90"
        />
      </g>
    </svg>
  );
}
