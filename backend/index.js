import { createServer } from 'node:http';
import { createApp, allowedOriginsFromEnv } from './app.js';
import { createStore } from './store.js';

process.env.TZ = 'Asia/Jakarta';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const store = await createStore();
const app = createApp({ store, corsOrigins: allowedOriginsFromEnv() });
const server = createServer(app);

server.listen(port, host, () => {
  console.log(`Stok Patawi API berjalan di http://${host}:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(error => {
      if (error) {
        console.error('Gagal menghentikan server API dengan bersih.', error);
        process.exitCode = 1;
        return;
      }
      store.close().catch(closeError => {
        console.error('Gagal menutup koneksi database.', closeError);
        process.exitCode = 1;
      });
    });
  });
}
