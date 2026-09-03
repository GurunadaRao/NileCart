import fs from 'node:fs';
import path from 'node:path';
import { catalogService } from '../src/modules/catalog/catalog.service.js';
import { createProductSchema } from '../src/modules/catalog/catalog.schema.js';
import { countProducts } from '../src/lib/db.js';
async function main() {
    const file = path.join(import.meta.dirname, '..', 'data', 'products.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    console.log(`[seed] loading ${raw.length} products...`);
    let created = 0;
    let skipped = 0;
    for (const item of raw) {
        const parsed = createProductSchema.safeParse(item);
        if (!parsed.success) {
            console.warn('[seed] skipping invalid', item.sku, parsed.error.flatten().fieldErrors);
            skipped++;
            continue;
        }
        try {
            await catalogService.create(parsed.data);
            created++;
        }
        catch (e) {
            if (e.statusCode === 409) {
                skipped++;
                continue;
            }
            console.warn('[seed] error on', item.sku, e.message);
        }
    }
    const total = await countProducts();
    console.log(`[seed] done. created=${created} skipped=${skipped} totalInStore=${total}`);
}
main().then(() => process.exit(0)).catch((e) => {
    console.error('[seed] failed', e);
    process.exit(1);
});
//# sourceMappingURL=seed.js.map