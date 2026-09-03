import 'dotenv/config';

export const config = {
  port: parseInt(process.env.PORT || '3002', 10),
  host: process.env.HOST || '0.0.0.0',
  databaseUrl: process.env.DATABASE_URL || 'postgres://nilecaer:password123@localhost:5432/nilecaer_db',
  opensearchUrl: process.env.OPENSEARCH_URL || 'http://localhost:9200',
  opensearchIndex: process.env.OPENSEARCH_INDEX || 'products',
  kafkaBrokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(',').map((s) => s.trim()),
  kafkaTopic: process.env.KAFKA_TOPIC || 'catalog.events',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
};

export const OPENSEARCH_MAPPING = {
  mappings: {
    properties: {
      id: { type: 'keyword' },
      sku: { type: 'keyword' },
      name: { type: 'text', fields: { keyword: { type: 'keyword' } } },
      description: { type: 'text' },
      category: { type: 'keyword' },
      categoryPath: { type: 'keyword' },
      brand: { type: 'keyword' },
      price: { type: 'float' },
      currency: { type: 'keyword' },
      rating: { type: 'float' },
      reviewCount: { type: 'integer' },
      inStock: { type: 'boolean' },
      stockQty: { type: 'integer' },
      attributes: { type: 'object', enabled: true },
      tags: { type: 'keyword' },
      createdAt: { type: 'date' },
      updatedAt: { type: 'date' },
    },
  },
} as const;
