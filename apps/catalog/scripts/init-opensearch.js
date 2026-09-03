import { createIndex, isOsReady } from '../src/lib/opensearch.js';
async function main() {
    if (!(await isOsReady())) {
        console.warn('[init-opensearch] OpenSearch not reachable; skipping index creation.');
        process.exit(0);
    }
    await createIndex();
    console.log('[init-opensearch] index ready');
}
main().then(() => process.exit(0)).catch((e) => {
    console.error('[init-opensearch] failed', e);
    process.exit(1);
});
//# sourceMappingURL=init-opensearch.js.map