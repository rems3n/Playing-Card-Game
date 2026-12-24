// A miniature of the playable board in the opening position, viewed from Ivory.
export function BackgammonArt() {
  const top = [5, 0, 0, 0, -3, 0, -5, 0, 0, 0, 0, 2];
  return (
    <svg className="bg-art" viewBox="0 0 348 248" aria-hidden="true">
      <defs>
        <linearGradient id="rail" x2="0" y2="1">
          <stop stopColor="#d89a60" /><stop offset=".5" stopColor="#955031" />
          <stop offset="1" stopColor="#693721" />
        </linearGradient>
        <radialGradient id="cloth">
          <stop stopColor="#267067" /><stop offset="1" stopColor="#103537" />
        </radialGradient>
        <radialGradient id="ivory" cx=".4" cy=".3" r=".75">
          <stop stopColor="#fffff4" /><stop offset=".8" stopColor="#f6e3bf" />
          <stop offset="1" stopColor="#c19054" />
        </radialGradient>
        <radialGradient id="charcoal" cx=".4" cy=".3" r=".75">
          <stop stopColor="#52616a" /><stop offset="1" stopColor="#101621" />
        </radialGradient>
      </defs>
      <rect x="1" y="5" width="346" height="242" rx="12" fill="#41251b" />
      <rect x="1" y="1" width="346" height="240" rx="11" fill="url(#rail)" stroke="#e1b07a" strokeWidth="2" />
      {[12, 186].map(x => (
        <rect key={x} x={x} y="12" width="150" height="218" rx="3" fill="url(#cloth)" stroke="#502c1a" strokeWidth="3" />
      ))}
      {[37, 173].map(y => (
        <rect key={y} x="164" y={y} width="20" height="32" rx="3" fill="#edbb6d" stroke="#5f361d" />
      ))}
      {[0, 1].map(row => top.map((stack, i) => {
        const ivory = row ? stack < 0 : stack > 0;
        return (
          <g key={i} transform={`translate(${24.5 + i * 25 + (i >= 6 ? 24 : 0)} ${row ? 229 : 13})`}>
            <path d={`M-12 0H12L0 ${row ? -92 : 92}Z`} fill={(i + row) % 2 ? "#cf704b" : "#ebc891"} />
            {Array.from({ length: Math.abs(stack) }, (_, j) => (
              <g key={j} transform={`translate(0 ${(row ? -1 : 1) * (12 + j * 21)})`}>
                <circle cy="1.5" r="11.6" fill="#0d1518" opacity=".7" />
                <circle r="11.25" fill={ivory ? "url(#ivory)" : "url(#charcoal)"} stroke={ivory ? "#fff5e0" : "#798289"} />
                <circle r="7.4" fill="none" stroke={ivory ? "#8b603c" : "#cad3d8"} opacity=".4" />
              </g>
            ))}
          </g>
        );
      }))}
      {[[0, 2, 4, 6, 8], [0, 4, 8]].map((dots, i) => (
        <g key={i} transform={i ? "translate(271 130) rotate(16)" : "translate(231 111) rotate(-12)"}>
          <rect x="-16" y="-13" width="32" height="32" rx="6" fill="#a57650" />
          <rect x="-16" y="-16" width="32" height="32" rx="6" fill="#fff9e9" />
          {dots.map(n => <circle key={n} cx={(n % 3 - 1) * 8.5} cy={(Math.floor(n / 3) - 1) * 8.5} r="2.65" fill="#172e31" />)}
        </g>
      ))}
    </svg>
  );
}
