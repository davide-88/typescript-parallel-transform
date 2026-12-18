import pluginJs from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default [
  { files: ['**/*.{js,mjs,cjs,ts}'] },
  { languageOptions: { globals: globals.browser } },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message: 'Enums are not erasable; use a const object + union type.',
        },
        {
          selector: 'TSModuleDeclaration[kind!="global"][declare!=true]',
          message: 'Namespaces are not erasable.',
        },
        {
          selector: 'TSParameterProperty',
          message:
            'Parameter properties are not erasable; declare fields explicitly.',
        },
        {
          selector: 'TSImportEqualsDeclaration',
          message: 'import = require is not erasable.',
        },
        {
          selector: 'TSExportAssignment',
          message: 'export = is not erasable.',
        },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'separate-type-imports' },
      ],
    },
  },
  {
    ignores: [
      '.env*',
      '*.log*',
      '.vscode/*',
      '.idea',
      '.DS_Store',
      '.eslintcache',
      '.stylelintcache',
      '.prettiercache',
      'node_modules',
      'jspm_packages',
      '.npm',
      '.pnp/',
      '.pnp.*',
      '.yarn/*',
      '.yarn-integrity',
      '*.tsbuildinfo',
      'lib',
      'dist',
      'coverage',
      'package-lock.json',
      'yarn.lock',
      'pnpm-lock.yaml',
      'release-it',
      'CHANGELOG.md',
    ],
  },
];
