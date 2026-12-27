import { defineConfig } from 'vite';

// Permintaan /api diteruskan ke backend Express, saat dev maupun preview.
const proxy = { '/api': process.env.API_URL || 'http://127.0.0.1:3000' };

export default defineConfig({ server: { proxy }, preview: { proxy } });
