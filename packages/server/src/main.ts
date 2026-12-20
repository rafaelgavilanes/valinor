import { startApp } from './app';
import { ConfigError, loadConfig } from './config';
import { DataError } from './data/loader';

async function main(): Promise<void> {
  const config = loadConfig();
  const app = await startApp(config, { onStopped: () => process.exit(0) });
  const rooms = app.game.world.rooms.size;
  console.log(`[aurinor] ouvindo em http://${config.host}:${config.port} — login ${config.authMode}, ${rooms} salas`);

  let stopping = false;
  const stop = (signal: string): void => {
    if (stopping) return;
    stopping = true;
    console.log(`[aurinor] ${signal}: salvando e desligando`);
    app.stop().then(
      () => process.exit(0),
      (err) => {
        console.error(err);
        process.exit(1);
      },
    );
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

main().catch((err) => {
  if (err instanceof DataError) {
    console.error('[aurinor] os arquivos de dados têm erros:');
    for (const p of err.problems) console.error(`  ${p.where}: ${p.message}`);
  } else if (err instanceof ConfigError) {
    console.error(`[aurinor] configuração: ${err.message}`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
