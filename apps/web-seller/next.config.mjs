import { resolve } from 'node:path';

export default {
  outputFileTracingRoot: resolve(import.meta.dirname, '../..'),
  experimental: { cpus: 2 },
  poweredByHeader: false
};
