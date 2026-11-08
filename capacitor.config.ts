import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.gaurav.grandline',
  appName: 'Grand Line',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
