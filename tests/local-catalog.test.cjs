const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

test('SQLite catalog seeding inserts once and preserves existing hotels', () => {
  const originalCwd = process.cwd();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astana-catalog-test-'));
  fs.mkdirSync(path.join(tempDir, 'data'));

  let localDb;
  try {
    process.chdir(tempDir);
    const modulePath = require.resolve('../src/server/local-db');
    delete require.cache[modulePath];
    localDb = require(modulePath);

    const initialHotels = [
      { id: 'hotel-a', name: 'Hotel A', price: 100 },
      { id: 'hotel-b', name: 'Hotel B', price: 200 }
    ];
    assert.equal(localDb.seedCatalogHotels(initialHotels), 2);
    assert.deepEqual(localDb.listCatalogHotels(), initialHotels);
    assert.equal(localDb.seedCatalogHotels([{ id: 'hotel-c', name: 'Hotel C' }]), 0);
    assert.deepEqual(localDb.listCatalogHotels(), initialHotels);
  } finally {
    localDb?.db.close();
    process.chdir(originalCwd);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
