import { defineConfig, globalIgnores } from 'eslint/config';
import { FlatCompat } from '@eslint/eslintrc';
import prettier from 'eslint-config-prettier/flat';

// eslint-config-next 15.x 仍是 eslintrc 风格配置（{ extends, rules }），
// 需用 FlatCompat 转成 flat config；v16 才提供可直接展开的 flat 导出。
// 与 package.json 中 next@15 / eslint-config-next@15 的大版本保持一致。
const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

const eslintConfig = defineConfig([
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      // v16 引入的 React Compiler 规则，在 v15 规则集中不存在；
      // 显式关闭以便将来升级到 v16 时行为可控（对未知规则设 off 是安全的）。
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/static-components': 'off',

      // 允许 any（很多地方确实需要，逐个修收益低）
      '@typescript-eslint/no-explicit-any': 'off',

      // 允许未使用变量（以 _ 开头）
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],

      // JSX 里 " ' 不用转义（现代 JSX 不需要）
      'react/no-unescaped-entities': 'off',
    },
  },
  prettier,
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);

export default eslintConfig;
