import { wrapRoot } from './src/lib/sentry';
import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(wrapRoot(App));
