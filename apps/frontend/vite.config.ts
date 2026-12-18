// Vite configuration file for a React project

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => {
  const debugBuild = mode === 'debug';

  return {
    envDir: false,
    plugins: react(),
    base: './', // or '' for relative paths
    build: {
      sourcemap: debugBuild,
      minify: debugBuild ? false : undefined,
      outDir: 'build',
      emptyOutDir: true,
      rolldownOptions: {
        output: {
          // Content hashes in the file names, so a browser never mixes chunks from different builds after an update
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash].[ext]',
          // One group whose name() returns the vendor chunk of each module: the same split as the former manualChunks
          codeSplitting: {
            groups: [
              {
                debugName: 'vendor',
                name(id) {
                  if (id.includes('@mdi')) {
                    return 'vendor_mdi';
                  }
                  if (id.includes('@mui')) {
                    return 'vendor_mui';
                  }
                  if (id.includes('@emotion')) {
                    return 'vendor_emotion';
                  }
                  if (
                    id.includes('/@rjsf/') ||
                    id.includes('/ajv/') ||
                    id.includes('/ajv-formats/') ||
                    id.includes('/json-schema-compare/') ||
                    id.includes('/json-schema-traverse/') ||
                    id.includes('/json-schema-merge/')
                  ) {
                    return 'vendor_rjsf';
                  }
                  if (id.includes('notistack')) {
                    return 'vendor_notistack';
                  }
                  if (id.includes('qrcode.react')) {
                    return 'vendor_qrcode';
                  }
                  if (id.includes('lodash')) {
                    return 'vendor_lodash';
                  }
                  if (id.includes('node_modules')) {
                    // console.log('node_modules chunk:', id);
                    return 'vendor_node_modules';
                  }
                  return null;
                },
              },
            ],
          },
        },
      },
    },
  };
});
