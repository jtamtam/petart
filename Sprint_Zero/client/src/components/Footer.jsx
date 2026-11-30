const columns = [
  { title: 'Product', links: ['Create a portrait', 'Backgrounds', 'Print sizes'] },
  { title: 'Company', links: ['About', 'Contact', 'Press'] },
  { title: 'Resources', links: ['Photo tips', 'FAQ', 'Privacy'] },
];

export default function Footer() {
  return (
    <footer className="border-t border-linen bg-parchment">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-6 py-16 sm:grid-cols-4">
        <div>
          <p className="font-serif text-2xl">Pet<span className="text-accent">Art</span></p>
          <p className="mt-3 text-sm text-stone">Classical portraits of the dogs we love.</p>
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <p className="eyebrow">{col.title}</p>
            <ul className="mt-4 space-y-2 text-sm text-stone">
              {col.links.map((l) => <li key={l}><a href="#" className="hover:text-ink">{l}</a></li>)}
            </ul>
          </div>
        ))}
      </div>
      <p className="border-t border-linen py-6 text-center text-xs text-stone">
        © {new Date().getFullYear()} PetArt. All rights reserved.
      </p>
    </footer>
  );
}
