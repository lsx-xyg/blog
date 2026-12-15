import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // Next 的 tsconfig 是 jsx: preserve，vitest/oxc 需显式覆盖为 automatic 运行时，
  // 否则 lib 下 .tsx 服务端模块（如 lib/mdx/server/render.tsx）无法在测试中导入
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('.', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts', 'lib/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['lib/**/*.ts'],
      exclude: ['lib/**/*.test.ts', 'lib/**/*.test.tsx', 'lib/**/index.ts'],
    },
  },
});
