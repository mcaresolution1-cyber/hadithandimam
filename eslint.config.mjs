import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/node_modules/**',
      'packages/db/drizzle/**',
      'data/raw/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // A raw <a> reloads the whole document. Internal links use next/link (<Link>) or the UI
    // kit's <UiLink>, which also opens external links in a new tab. File downloads (`download`)
    // and in-page "#" links may stay anchors.
    files: ['apps/web/**/*.tsx', 'packages/ui/src/**/*.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "JSXOpeningElement[name.name='a']:not(:has(JSXAttribute[name.name='download'])):not(:has(JSXAttribute[name.name='href'] > Literal[value=/^#/]))",
          message: 'Use <Link> from next/link (or <UiLink> from @hl/ui) instead of a raw <a>.',
        },
      ],
    },
  },
);
