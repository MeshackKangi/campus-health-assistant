import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Needs both FHIR servers: docker compose up -d
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: { include: ['tests/live/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 60_000, fileParallelism: false },
});
