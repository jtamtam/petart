import { Link } from 'react-router-dom';
import PaintingMock from '../components/PaintingMock.jsx';
import { BACKGROUNDS } from '../components/validation.js';

const features = [
  { icon: '✦', title: 'Unmistakably your dog', text: 'We keep the breed, coat, markings and eyes that make your dog who they are — painted in the manner of the old masters.' },
  { icon: '◐', title: 'Five rich backgrounds', text: 'Black, white, red, green or blue. Pick the one that suits your dog and your wall, and switch until it feels right.' },
  { icon: '✉', title: 'Order without paying', text: 'Confirm your print size and address in one short form. Our team is in touch personally about next steps.' },
];

const steps = [
  'Upload one clear photo of your dog — we check it is a real, single dog before anything else happens.',
  'Choose a background color and we paint a classical oil portrait in under a minute.',
  'Try a few versions, pick your favourite, and confirm your order with a print size and address.',
];

const logos = ['Northwind', 'Acme', 'Globex', 'Initech', 'Hooli'];

export default function LandingPage() {
  return (
    <div>
      {/* Hero */}
      <section className="border-b border-linen">
        <div className="mx-auto grid max-w-[1200px] items-center gap-16 px-6 py-20 md:grid-cols-2 md:py-28">
          <div>
            <p className="eyebrow">Classical pet portraiture</p>
            <h1 className="mt-5 text-5xl leading-[1.05] tracking-tight text-ink md:text-6xl">
              Your dog, painted like an old master would.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-stone">
              Upload one photo and PetArt creates a Renaissance-style oil portrait of your dog on the background you choose — in about a minute.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-5">
              <Link to="/create" className="btn-primary bg-gradient-to-b from-ink to-[#2d2622] px-8 py-4 text-base" data-testid="hero-cta-create">
                Create your portrait
              </Link>
              <Link to="/login" className="btn-link" data-testid="hero-login">Log in</Link>
            </div>
            <p className="mt-6 text-sm text-stone">
              No account needed to try it.{' '}
              <Link to="/signup" className="btn-link" data-testid="hero-cta-signup">Or sign up to keep your portraits.</Link>
            </p>
          </div>
          <div className="relative mx-auto w-full max-w-sm">
            <PaintingMock color="red" className="rotate-1" />
            <div className="absolute -bottom-6 -left-6 hidden items-center gap-2 rounded-full border border-linen bg-white px-4 py-2 shadow-lg sm:flex">
              {BACKGROUNDS.map((b) => (
                <span key={b.value} title={b.label} className="h-5 w-5 rounded-full border border-ink/10" style={{ background: b.swatch }} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <p className="eyebrow">Why PetArt</p>
          <h2 className="mt-3 max-w-2xl text-4xl tracking-tight">One portrait style, perfected.</h2>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="card p-8">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-parchment text-lg text-accent">{f.icon}</span>
                <h3 className="mt-6 text-xl">{f.title}</h3>
                <p className="mt-3 leading-relaxed text-stone">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="bg-parchment py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <p className="eyebrow">How it works</p>
          <h2 className="mt-3 text-4xl tracking-tight">From phone photo to portrait in three steps.</h2>
          <ol className="mt-14 grid gap-10 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={i}>
                <span className="font-serif text-5xl text-gilt">{String(i + 1).padStart(2, '0')}</span>
                <p className="mt-4 leading-relaxed text-ink">{s}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Social proof */}
      <section className="py-24">
        <div className="mx-auto max-w-[1200px] px-6 text-center">
          <p className="text-sm text-stone">Loved by dog people at</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-14 gap-y-6">
            {logos.map((l) => (
              <span key={l} className="font-serif text-2xl font-semibold tracking-tight text-stone/50">{l}</span>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="bg-ink py-24 text-ivory">
        <div className="mx-auto max-w-[1200px] px-6 text-center">
          <h2 className="text-4xl tracking-tight md:text-5xl">Ready to hang your dog on the wall?</h2>
          <p className="mx-auto mt-4 max-w-xl text-ivory/70">Try it with one photo. You only confirm an order once you love the result.</p>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Link to="/create" className="btn bg-ivory px-8 py-4 text-base text-ink hover:bg-gilt" data-testid="footer-cta-create">
              Create your portrait
            </Link>
            <Link to="/signup" className="btn border border-ivory/30 px-8 py-4 text-base text-ivory hover:border-ivory" data-testid="footer-cta-signup">
              Sign up
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
