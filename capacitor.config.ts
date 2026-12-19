import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mtssuriname.baiseri',
  appName: 'SukuFeni',
  webDir: 'dist',
  server: {
    hostname: 'mts-baiseri.vercel.app',
    androidScheme: 'https',
  },
};

export default config;
