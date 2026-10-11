const path = require('node:path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

// Code shared with the rest of the repository, which Metro has to be allowed to read: the
// translations of the web app (plain objects) and the API that runs on the device (core).
// Neither imports a package.
config.watchFolders = ['../frontend/src/i18n/locales', '../core/src'].map((folder) => path.resolve(__dirname, folder))

module.exports = config
