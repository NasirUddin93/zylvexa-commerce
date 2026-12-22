// @ts-check
const globals = require('globals');
const tseslint = require('typescript-eslint');
const base = require('./index.js');

module.exports = tseslint.config(...base, {
  languageOptions: { globals: { ...globals.browser, ...globals.node } },
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            group: ['@prisma/*', '@zylvexa/api', '**/apps/api/**'],
            message: 'Frontends must not import backend code or database models.',
          },
        ],
      },
    ],
  },
});
