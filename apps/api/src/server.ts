import { setTimeout as sleep } from 'node:timers/promises';
import { createFastify, registerApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createContainer } from './container.ts';

const config = loadConfig();
const app = createFastify(config.LOG_LEVEL);
const container = await createContainer(config, app.log);

let shuttingDown = false;
await registerApp(app, { ...container, isShuttingDown: () => shuttingDown });
await app.listen({ host: config.HOST, port: config.PORT });

// Scale-in and deploys: report "not ready", let the load balancer notice, finish what is running.
async function shutDown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'shutting down');
  await sleep(config.NODE_ENV === 'production' ? 2000 : 0);
  await app.close();
  await container.close();
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
