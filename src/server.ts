import { createApp } from './app';
import { config } from './config/env';
import { startMonitor } from './lib/monitor';

const app = createApp();

app.listen(config.port, () => {
  console.log(`VIA module server running on port ${config.port} -> ${config.via.baseUrl}`);
  startMonitor();
});
