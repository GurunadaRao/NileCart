import { listProducts } from '../src/lib/db.js';
import { indexProduct, isOsReady, createIndex } from '../src/lib/opensearch.js';
import { toIndexedDoc } from '../src/modules/catalog/catalog.service.js';
async function main() {
    if (!(await isOsReady())) {
        console.warn('[sync-opensearch] OpenSearch not reachable; aborting.');
        process.exit(0);
    }
    await createIndex();
    let cursor;
    let total = 0;
    do {
        const { items, nextCursor } = await listProducts({ limit: 100, cursor });
        for (const row of items) {
            await indexProduct(toIndexedDoc(row));
            total++;
        }
        cursor = nextCursor || undefined;
    } while (cursor);
    console.log(`[sync-opensearch] indexed ${total} products`);
}
main().then(() => process.exit(0)).catch((e) => {
    console.error('[sync-opensearch] failed', e);
    process.exit(1);
});
//# sourceMappingURL=sync-opensearch.js.map