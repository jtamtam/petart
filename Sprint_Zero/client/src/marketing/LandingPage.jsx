// / — a large rotating example, one promise, one button, three steps. Nothing else.
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import ExampleCarousel from './ExampleCarousel.jsx';

const STEPS = [
  { title: 'Add a photo', text: 'One photo of your dog, straight from your phone.' },
  { title: 'We make the portrait', text: 'A black-and-white studio portrait, ready in a minute or two.' },
  { title: 'Order a print', text: 'Download it, or order a print when you love it.' },
];

export default function LandingPage() {
  return (
    <div className="mx-auto max-w-6xl px-6">
      {/* Sized from the viewport height, so the frame, promise and button fit on the first screen. */}
      <section className="mx-auto w-[min(100%,calc((100svh-22rem)*1.5))] min-w-[min(100%,20rem)] pt-4 pb-24 sm:pt-8">
        <ExampleCarousel />
        <h1 className="mt-6 text-3xl leading-tight font-medium sm:text-4xl" data-testid="landing-promise">
          Your dog, in a studio portrait.
        </h1>
        <div className="mt-6">
          <Button size="lg" className="h-12 px-6 text-base" asChild>
            <Link to="/create" data-testid="hero-cta-create">Create your portrait</Link>
          </Button>
        </div>
      </section>

      <section className="border-t border-border py-24" aria-labelledby="how-it-works">
        <h2 id="how-it-works" className="sr-only">How it works</h2>
        <ol className="grid gap-12 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <p className="text-sm text-muted-foreground">{i + 1}</p>
              <h3 className="mt-3 text-2xl font-medium">{step.title}</h3>
              <p className="mt-2 text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
