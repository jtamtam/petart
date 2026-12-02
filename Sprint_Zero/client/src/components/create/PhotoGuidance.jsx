// What makes a good photo (story 21).
import { CheckIcon } from 'lucide-react';

const TIPS = [
  'Just one dog',
  'Face looking at the camera',
  "Taken from a step back, at your dog's eye level",
  'Sharp, in good light',
];

export default function PhotoGuidance() {
  return (
    <div data-testid="photo-guidance">
      <h2 className="text-lg font-medium">Good photos</h2>
      <ul className="mt-4 flex flex-col gap-3 text-sm">
        {TIPS.map((tip) => (
          <li key={tip} className="flex items-start gap-2">
            <CheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {tip}
          </li>
        ))}
      </ul>
    </div>
  );
}
