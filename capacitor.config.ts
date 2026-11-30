import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.evalmate.app',
  appName: 'EvalMate',
  webDir: 'dist',
  backgroundColor: '#09090b',
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: true,
      backgroundColor: '#09090b',
    },
  },
};

export default config;
