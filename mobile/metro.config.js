// Local worktree dependency support; no runtime or resolver aliases.
// Sentry's wrapper is Expo's default config plus debug IDs, so release stack traces map to source.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');
const fs = require('node:fs');
const path = require('node:path');
const config = getSentryExpoConfig(__dirname);
// Shared pure data contracts are consumed by mobile and the coach dashboard.
config.watchFolders = [...new Set([...config.watchFolders, path.resolve(__dirname, '../shared')])];
const modules = fs.realpathSync(path.join(__dirname, 'node_modules'));
config.resolver.useWatchman = false;
// Read-only web prototype copy (design-reference/): never crawled or bundled.
config.resolver.blockList = [...[].concat(config.resolver.blockList ?? []), /[/\\]design-reference[/\\].*/];
// ../shared has no node_modules of its own; EAS and CI install only mobile/.
config.resolver.nodeModulesPaths = [modules];
if (modules !== path.join(__dirname, 'node_modules')) {
  config.watchFolders = [...config.watchFolders, modules];
}
module.exports = config;
