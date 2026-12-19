import { resolve } from 'node:path';

export default {
  outputFileTracingRoot: resolve(import.meta.dirname, '../..'),
  experimental: { cpus: 2 },
  // Resolve product visibility before sending the response status to any user agent.
  htmlLimitedBots: /.*/,
  poweredByHeader: false
};
