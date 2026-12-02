// Narrow centred column used by the log-in, sign-up and callback pages.
export default function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="mx-auto w-full max-w-sm px-6 py-20 sm:py-28">
      <h1 className="text-4xl font-medium">{title}</h1>
      {subtitle && <p className="mt-3 text-muted-foreground">{subtitle}</p>}
      <div className="mt-10">{children}</div>
    </div>
  );
}
