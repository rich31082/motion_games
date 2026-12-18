import type { Server } from 'node:http';
import basicSsl from '@vitejs/plugin-basic-ssl';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { attachRelay, handleInfo } from './server/relay.ts';

// Runs the pairing relay inside the Vite server, so dev needs one process and one port.
function relayPlugin(): Plugin {
  return {
    name: 'motion-relay',
    configureServer(server) {
      if (server.httpServer) attachRelay(server.httpServer as unknown as Server);
      server.middlewares.use('/api/info', handleInfo);
    },
    configurePreviewServer(server) {
      attachRelay(server.httpServer as unknown as Server);
      server.middlewares.use('/api/info', handleInfo);
    },
  };
}

export default defineConfig({
  // The self-signed certificate is what lets a phone on the LAN use its camera.
  plugins: [basicSsl(), relayPlugin()],
  server: { host: true },
  preview: { host: true },
  build: {
    rolldownOptions: {
      input: { main: 'index.html', phone: 'phone.html' },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
