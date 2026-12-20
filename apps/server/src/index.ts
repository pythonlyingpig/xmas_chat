import { buildApp } from './app';
import { config, ensureDirectories } from './config';

async function main(): Promise<void> {
  ensureDirectories();

  const app = await buildApp();

  // Graceful shutdown on Ctrl-C / `docker stop`: stop accepting connections,
  // then exit.
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      app.log.info(`Received ${signal}, shutting down`);
      void app
        .close()
        .catch((err) => app.log.error(err, 'Error while closing the server'))
        .finally(() => process.exit(0));
    });
  }

  await app.listen({ port: config.port, host: config.host });
  app.log.info(`Server listening on http://${config.host}:${config.port}`);
  app.log.info(`Characters: ${config.charactersDir}`);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Failed to start Server:', err);
  process.exit(1);
});
