// @ts-check
import eslint from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/'] },

  eslint.configs.recommended,

  // Type-aware rules catch unhandled promises, e.g. an un-awaited API call in an event handler.
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      // Allow `onSubmit={handleSubmit}` with an async handler: React ignores the returned promise,
      // and handlers deal with their own errors.
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },

  reactHooks.configs.flat['recommended-latest'],
  reactRefresh.configs.vite,
  // Accessibility: labels, alt text, keyboard support for interactive elements.
  jsxA11y.flatConfigs.recommended,

  {
    files: ['**/*.js'],
    ...tseslint.configs.disableTypeChecked,
  },

  // Must stay last: turns off stylistic rules that would conflict with Prettier.
  prettier,
);
