import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);

// Expo's floating Tools control is independent of the application's Account UI.
// Keep development menus available through the normal gesture/Metro shortcuts.
if (__DEV__) {
  void import('expo-dev-menu')
    .then(DevMenu => DevMenu.setToolsButtonVisible(false))
    .catch(() => { /* No dev-menu native module in non-development runtimes. */ });
}
