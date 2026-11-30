// A CSS + SVG "framed oil painting" used as the hero visual. No image files.
const BG = { black: '#141414', red: '#6e1717', green: '#1f4a32', blue: '#1e3561', white: '#efe9de' };

export default function PaintingMock({ color = 'black', className = '' }) {
  return (
    <div className={`rounded-sm bg-gradient-to-br from-[#c9a96a] via-[#8a6a35] to-[#c9a96a] p-3 shadow-2xl shadow-ink/30 ${className}`}>
      <div className="rounded-[2px] bg-[#3b2a14] p-1.5">
        <div className="relative aspect-[2/3] overflow-hidden" style={{ background: BG[color] }}>
          <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 40%, rgba(255,240,210,0.18), transparent 60%), radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.45))' }} />
          <svg viewBox="0 0 200 300" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id="coat" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#e3b874" />
                <stop offset="1" stopColor="#9a6a2f" />
              </linearGradient>
            </defs>
            {/* shoulders and ruff */}
            <path d="M30 300 C40 220 70 195 100 195 C130 195 160 220 170 300 Z" fill="url(#coat)" />
            <path d="M70 215 C85 235 115 235 130 215 L125 250 C110 260 90 260 75 250 Z" fill="#f3dcae" opacity="0.7" />
            {/* ears */}
            <path d="M62 95 C40 105 38 160 55 175 C68 160 72 125 78 105 Z" fill="#8c5a24" />
            <path d="M138 95 C160 105 162 160 145 175 C132 160 128 125 122 105 Z" fill="#8c5a24" />
            {/* head */}
            <ellipse cx="100" cy="125" rx="42" ry="48" fill="url(#coat)" />
            <ellipse cx="100" cy="160" rx="24" ry="20" fill="#f0d39b" />
            <ellipse cx="100" cy="150" rx="9" ry="6.5" fill="#2a1a10" />
            <circle cx="84" cy="118" r="4.5" fill="#2a1a10" />
            <circle cx="116" cy="118" r="4.5" fill="#2a1a10" />
            <circle cx="85.5" cy="116.5" r="1.2" fill="#fff" opacity="0.8" />
            <circle cx="117.5" cy="116.5" r="1.2" fill="#fff" opacity="0.8" />
            {/* collar with medallion */}
            <path d="M68 190 C85 202 115 202 132 190" stroke="#7a2e2a" strokeWidth="6" fill="none" />
            <circle cx="100" cy="204" r="6" fill="#c9a96a" />
          </svg>
        </div>
      </div>
    </div>
  );
}
