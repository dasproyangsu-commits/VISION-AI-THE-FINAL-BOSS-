// Fixed coordinates keep the decorative sky identical during SSR and hydration.
const stars = Array.from({ length: 92 }, (_, index) => ({
  x: ((index * 613 + 47) % 1440),
  y: ((index * 337 + 29) % 1000),
  radius: index % 13 === 0 ? 1.8 : index % 4 === 0 ? 1.2 : 0.7,
}));

export function GalaxyBackground() {
  return <div className="galaxy-background" aria-hidden="true">
    <svg className="galaxy-stars" viewBox="0 0 1440 1000" preserveAspectRatio="none" focusable="false">
      {[0, 1, 2].map(layer => <g key={layer} className={`galaxy-drift galaxy-drift-${layer}`}>
        {stars.map((star, index) => index % 3 === layer ? <circle key={index} className="galaxy-star" cx={star.x} cy={star.y} r={star.radius} /> : null)}
      </g>)}
    </svg>
    <svg className="galaxy-eye" viewBox="0 0 700 380" fill="none" focusable="false">
      <path d="M20 190Q350 -75 680 190Q350 455 20 190Z" />
      <circle cx="350" cy="190" r="122" />
      <circle cx="350" cy="190" r="43" />
    </svg>
    <div className="galaxy-arc galaxy-arc-left" />
    <div className="galaxy-arc galaxy-arc-right" />
  </div>;
}