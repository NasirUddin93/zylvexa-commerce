// @ts-check
const globals = require('globals');
const tseslint = require('typescript-eslint');
const base = require('./index.js');

module.exports = tseslint.config(...base, {
  languageOptions: { globals: { ...globals.node, ...globals.jest } },
  rules: {
    // NestJS dependency injection needs runtime class references in constructor params.
    '@typescript-eslint/consistent-type-imports': 'off',
  },
});
