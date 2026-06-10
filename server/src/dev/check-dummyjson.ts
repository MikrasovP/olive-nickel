/**
 * Smoke-test script for the DummyJSON client.
 * Run with:  npm run check:api
 */
import { searchProducts, browseCategory } from '../lib/dummyjson-client.js';

async function main() {
  console.log('=== DummyJSON Client smoke test ===\n');

  // 1. Search for "lipstick"
  console.log('--- searchProducts({ query: "lipstick" }) ---');
  const searchResult = await searchProducts({ query: 'lipstick', limit: 5 });
  console.log(`  totalAvailable: ${searchResult.totalAvailable}`);
  console.log(`  products returned: ${searchResult.products.length}`);
  searchResult.products.forEach((p) => {
    console.log(`    [${p.id}] ${p.title} — $${p.price} (${p.category})`);
  });
  if (searchResult.hint) {
    console.log(`  hint: ${searchResult.hint}`);
  }
  console.log();

  // 2. Browse "laptops" sorted by price asc with maxPrice 1500
  console.log('--- browseCategory({ category: "laptops", sortBy: "price", order: "asc", maxPrice: 1500 }) ---');
  const browseResult = await browseCategory({
    category: 'laptops',
    sortBy: 'price',
    order: 'asc',
    maxPrice: 1500,
    limit: 8,
  });
  console.log(`  totalAvailable (after price filter): ${browseResult.totalAvailable}`);
  console.log(`  products returned: ${browseResult.products.length}`);
  browseResult.products.forEach((p) => {
    console.log(`    [${p.id}] ${p.title} — $${p.price} (rating: ${p.rating})`);
  });
  if (browseResult.hint) {
    console.log(`  hint: ${browseResult.hint}`);
  }
  console.log();

  console.log('=== All checks passed ===');
}

main().catch((err) => {
  console.error('Check failed:', err);
  process.exit(1);
});
