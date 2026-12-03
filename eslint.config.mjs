// ESLint flat config. Core rules only, so it runs with a plain `eslint` and no plugins or presets to install.
const browser = Object.fromEntries([
  'window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage', 'console',
  'fetch', 'Response', 'Request', 'Headers', 'Blob', 'URL', 'URLSearchParams', 'DecompressionStream', 'TextDecoder', 'TextEncoder',
  'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'devicePixelRatio', 'matchMedia', 'getComputedStyle', 'innerWidth', 'innerHeight', 'addEventListener', 'removeEventListener',
  'ResizeObserver', 'IntersectionObserver', 'HTMLElement', 'Node', 'Event', 'CustomEvent', 'performance', 'structuredClone',
  'WebGL2RenderingContext', 'AbortController', 'queueMicrotask', 'globalThis',
].map((k) => [k, 'readonly']));
const node = Object.fromEntries(['process', 'Buffer', 'console', 'URL', 'Response', 'fetch', 'globalThis', 'setTimeout'].map((k) => [k, 'readonly']));

const rules = {
  // likely bugs
  'no-undef': 'error', 'no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'none' }],
  'no-dupe-keys': 'error', 'no-duplicate-case': 'error', 'no-dupe-args': 'error', 'no-dupe-else-if': 'error',
  'no-unreachable': 'error', 'no-unsafe-finally': 'error', 'no-unsafe-negation': 'error', 'no-unsafe-optional-chaining': 'error',
  'no-self-assign': 'error', 'no-self-compare': 'error', 'no-cond-assign': 'error', 'no-constant-binary-expression': 'error',
  'no-const-assign': 'error', 'no-func-assign': 'error', 'no-import-assign': 'error', 'no-redeclare': 'error',
  'no-shadow-restricted-names': 'error', 'no-sparse-arrays': 'error', 'no-loss-of-precision': 'error',
  'use-isnan': 'error', 'valid-typeof': 'error', 'getter-return': 'error', 'no-async-promise-executor': 'error',
  'no-compare-neg-zero': 'error', 'no-empty-pattern': 'error', 'no-invalid-regexp': 'error', 'no-irregular-whitespace': 'error',
  'no-useless-backreference': 'error', 'no-unused-private-class-members': 'error', 'require-yield': 'error',
  'no-unmodified-loop-condition': 'error', 'no-template-curly-in-string': 'warn', 'array-callback-return': 'error',
  // safety: nothing in this app should build code from strings
  'no-eval': 'error', 'no-implied-eval': 'error', 'no-new-func': 'error', 'no-script-url': 'error',
  // tidiness
  'no-var': 'error', 'prefer-const': ['error', { destructuring: 'all' }], 'eqeqeq': ['error', 'always', { null: 'ignore' }],
  'no-useless-escape': 'error', 'no-extra-boolean-cast': 'error', 'no-empty': ['error', { allowEmptyCatch: true }],
};

export default [
  { ignores: ['rust/target/**'] },
  { files: ['web/js/**/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: browser }, rules },
  { files: ['tests/**/*.mjs', 'eslint.config.mjs'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...browser, ...node } }, rules },
];
