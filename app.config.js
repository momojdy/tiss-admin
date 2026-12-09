module.exports = ({config}) => ({
  ...config,
  plugins:[
    ...(config.plugins ?? []),
    ['@sentry/react-native/expo', {organization:'wantiss', project:'wantiss-admin', url:'https://us.sentry.io/', useNativeInit:false, disableAutoUpload:!process.env.SENTRY_AUTH_TOKEN}],
  ],
});
