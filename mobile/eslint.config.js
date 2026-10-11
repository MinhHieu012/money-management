const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  // `i18n.use(...)` and `i18n.changeLanguage(...)` on the default export are i18next's documented API.
  { rules: { 'import/no-named-as-default-member': 'off' } },
  { ignores: ['dist/*', '.expo/*'] },
])
