// A drawn dog-head silhouette that peeks up from the bottom edge of a 3:2 frame.
// Stands in for the landing examples until the real portraits exist.
const EARS = {
  upright: 'M560 560 L600 330 L700 470 Z M976 560 L936 330 L836 470 Z',
  drop: 'M520 520 C470 600 470 800 540 900 L620 640 Z M1016 520 C1066 600 1066 800 996 900 L916 640 Z',
};

export default function DogPlaceholder({ ears = 'upright', className }) {
  return (
    <svg viewBox="0 0 1536 1024" className={className} aria-hidden="true">
      <g fill="#8A8A8A">
        <path d={EARS[ears] || EARS.upright} />
        <path d="M768 420 C600 420 540 540 540 680 C540 800 600 900 660 1024 L876 1024 C936 900 996 800 996 680 C996 540 936 420 768 420 Z" />
      </g>
      <g fill="#5C5C5C">
        <circle cx="690" cy="640" r="22" />
        <circle cx="846" cy="640" r="22" />
        <ellipse cx="768" cy="830" rx="56" ry="38" />
      </g>
    </svg>
  );
}
