import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ourlittleworld.app',
  appName: 'Our Little World',
  webDir: 'dist',
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
  plugins: {
    SplashScreen: { launchShowDuration: 800, backgroundColor: '#FFF8F5' },
    Keyboard: { resizeOnFullScreen: true },
    PushNotifications: { presentationOptions: [] },
  },
};
export default config;
