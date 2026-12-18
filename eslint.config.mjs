import js from '@eslint/js';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/dist/**', '**/.turbo/**', '**/.next/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ['**/*.mjs'], languageOptions: { globals: {
    process: 'readonly', console: 'readonly', fetch: 'readonly',
    AbortSignal: 'readonly', setTimeout: 'readonly', URL: 'readonly',
    Buffer: 'readonly', Blob: 'readonly', FormData: 'readonly', URLSearchParams: 'readonly'
  } } }
);
