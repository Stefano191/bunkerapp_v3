const fs = require('fs');
const path = require('path');

/** Extends app.json with the languages of the app, so the system dialogs follow them too. */
module.exports = ({ config }) => {
  const directory = path.join(__dirname, 'src/i18n/locales');
  const locales = Object.fromEntries(
    fs.readdirSync(directory).map((file) => {
      const { permissions } = require(path.join(directory, file)).app;
      const code = path.basename(file, '.json');
      return [
        // The system knows Norwegian as Bokmål.
        code === 'no' ? 'nb' : code,
        {
          ios: {
            NSLocationWhenInUseUsageDescription: permissions.location,
            NSLocationAlwaysAndWhenInUseUsageDescription: permissions.location,
            NSLocationAlwaysUsageDescription: permissions.location,
            NSPhotoLibraryUsageDescription: permissions.photos,
            NSCameraUsageDescription: permissions.camera,
          },
        },
      ];
    }),
  );

  // scripts/build-web.js builds for any folder of a website.
  const baseUrl = process.env.WEB_BASE_PLACEHOLDER;

  return {
    ...config,
    ...(baseUrl && { experiments: { ...config.experiments, baseUrl } }),
    locales,
    plugins: config.plugins.map((plugin) =>
      plugin === 'expo-localization'
        ? [plugin, { supportedLocales: Object.keys(locales) }]
        : plugin,
    ),
  };
};
