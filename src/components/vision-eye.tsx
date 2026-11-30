export function VisionEye() {
  return <div className="visual-eye" aria-hidden="true">
    <svg viewBox="0 0 500 300" role="presentation">
      <defs><radialGradient id="iris"><stop offset="0" stopColor="var(--primary)" stopOpacity=".4"/><stop offset="1" stopColor="var(--primary)" stopOpacity="0"/></radialGradient></defs>
      <circle cx="250" cy="150" r="125" fill="url(#iris)"/>
      <g className="eye-orbit eye-blue" opacity=".35"><circle cx="250" cy="150" r="117" strokeDasharray="2 8"/><circle cx="250" cy="150" r="98" strokeDasharray="60 22 1 22"/><path d="M250 14v15M250 271v15M114 150h15M371 150h15"/></g>
      <g className="eye-line"><path d="M105 150Q250 2 395 150Q250 298 105 150Z" strokeWidth="1.3"/><path d="M122 150Q250 31 378 150Q250 269 122 150Z" opacity=".2"/><circle cx="250" cy="150" r="58" strokeWidth="1.5"/><circle cx="250" cy="150" r="49" opacity=".5" strokeDasharray="1 5"/><circle cx="250" cy="150" r="35" opacity=".6"/><circle cx="250" cy="150" r="21" strokeWidth="2"/><path d="M250 79v12M250 209v12M179 150h12M309 150h12"/><path d="M70 106V85h22M408 85h22v21M70 194v21h22M408 215h22v-21" opacity=".45"/></g>
      <circle className="eye-core" cx="250" cy="150" r="7"/>
      <g className="eye-blue" opacity=".5"><path d="M5 150h76M419 150h76M145 48l-20-20H83M355 252l20 20h42"/><circle cx="81" cy="150" r="3"/><circle cx="419" cy="150" r="3"/></g>
      <text x="250" y="287" textAnchor="middle" className="eye-label">A LITTLE VISION. A WORLD OF POSSIBILITY.</text>
      <text x="50" y="49" className="eye-label">VISION SYSTEM</text><text x="387" y="249" className="eye-label">01 / READY</text>
    </svg>
  </div>;
}