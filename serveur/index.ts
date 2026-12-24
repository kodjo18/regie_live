import { construireApp } from './app.ts';
import { codeInstallation, fichierCode } from './compte.ts';
import { lireConfig } from './config.ts';

const config = lireConfig();
const app = await construireApp(config, true);
await app.listen({ port: config.port, host: config.hote });
console.log(`Régie Live est prête : http://localhost:${config.port} (heure de l'église : ${config.fuseau})`);
const code = codeInstallation(app);
if (code) console.log(`Première utilisation. Code d'installation : ${code} (aussi dans ${fichierCode(config.donnees)})`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.close().then(() => process.exit(0)));
