import { defineConfig } from "vitest/config";

// Deliberately separate from default *.test.ts discovery.
export default defineConfig({ test: { include: ["test/bulk-benchmark.ts"] } });
