// The landing examples, one per test dog (A to J), written by `npm run landing-examples`.
// import.meta.glob matches nothing when the files don't exist yet, so the build never breaks;
// the page then rotates drawn placeholders instead.
const indexFiles = import.meta.glob('../assets/examples/index.json', { eager: true, import: 'default' });
const imageUrls = import.meta.glob('../assets/examples/*.{webp,png}', { eager: true, query: '?url', import: 'default' });

const DOGS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

function fromIndex() {
  const index = Object.values(indexFiles)[0];
  const list = Array.isArray(index?.examples) ? index.examples : [];
  return list
    .map((ex) => ({ dog: ex.dog, src: imageUrls[`../assets/examples/${ex.file}`] || null }))
    .filter((ex) => ex.src);
}

// Placeholders alternate ear shapes so the rotation is visible.
const placeholders = DOGS.map((dog, i) => ({ dog, src: null, ears: i % 2 ? 'drop' : 'upright' }));

const real = fromIndex();
export const EXAMPLES = real.length ? real : placeholders;
export const USING_PLACEHOLDERS = real.length === 0;
