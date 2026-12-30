import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      // @capacitor-firebase/authentication provides native Android runtime hooks via Capacitor.Plugins;
      // keeping it external prevents Rollup/Rolldown from bundling native-only stubs into web output.
      external: ['@capacitor-firebase/authentication'],
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/firebase')) return 'vendor-firebase';
          if (id.includes('node_modules/leaflet') || id.includes('node_modules/react-leaflet')) return 'vendor-map';
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
          if (id.includes('node_modules/html5-qrcode') || id.includes('node_modules/react-qr-code')) return 'vendor-qr';
          if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) return 'vendor-react';
          return undefined;
        },
      },
    },
    chunkSizeWarningLimit: 700,
  },
})
