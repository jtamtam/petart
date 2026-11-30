// Centered card used by the login and signup pages.
export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="mx-auto max-w-md px-6 py-20">
      <div className="card p-8 sm:p-10">
        <h1 className="text-3xl text-ink">{title}</h1>
        {subtitle && <p className="mt-2 text-stone">{subtitle}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </div>
  );
}
