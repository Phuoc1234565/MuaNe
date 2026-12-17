import js from '@eslint/js';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/dist/**', '**/.turbo/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  { files: ['**/*.mjs'], languageOptions: { globals: {
    process: 'readonly', console: 'readonly', fetch: 'readonly',
    AbortSignal: 'readonly', setTimeout: 'readonly', URL: 'readonly'
  } } }
);
