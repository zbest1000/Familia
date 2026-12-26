// Expo finds the pnpm workspace and sets Metro's folders for it.
const { getDefaultConfig } = require("expo/metro-config");

module.exports = getDefaultConfig(__dirname);
