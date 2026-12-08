import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

// https://vitejs.dev/config/
// VITE_BASE is the path the site lives under: '/football-games/' on GitHub Pages, '/' elsewhere.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  server: {
    open: true,
    host: '0.0.0.0',
  },
});
