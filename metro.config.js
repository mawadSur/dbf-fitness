const { getSentryExpoConfig } = require('@sentry/react-native/metro');
const { withNativeWind } = require('nativewind/metro');

// getSentryExpoConfig wraps expo's getDefaultConfig and injects Sentry debug ids into the
// bundle + source maps, so release crashes symbolicate. includeWebReplay: false stubs the web
// session-replay package out of the bundle — replay is never enabled (privacy), so it is dead
// weight. Without SENTRY_DSN at runtime none of this sends anything.
const config = getSentryExpoConfig(__dirname, { includeWebReplay: false });

module.exports = withNativeWind(config, { input: './global.css' });
