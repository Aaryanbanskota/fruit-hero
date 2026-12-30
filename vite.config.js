import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        devlogs: resolve(__dirname, 'devlogs.html'),
        ac: resolve(__dirname, 'ac/index.html'),
      },
    },
  },
});
