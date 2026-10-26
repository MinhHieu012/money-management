const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  // `i18n.use(...)` and `i18n.changeLanguage(...)` on the default export are i18next's documented API.
  { rules: { 'import/no-named-as-default-member': 'off' } },
  // Importing lucide-react-native directly bundles every icon; components get server data from api/hooks.ts.
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/components/icons.ts', 'src/api/**', 'src/**/*.test.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', {
        paths: [{ name: 'lucide-react-native', message: 'Import icons from components/icons.ts.', allowTypeImports: true }],
        patterns: [{ group: ['**/api/client'], importNames: ['api', 'apiDownload'], message: 'Add a hook in api/hooks.ts instead.' }],
      }],
    },
  },
  { ignores: ['dist/*', '.expo/*'] },
])
