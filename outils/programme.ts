// Fabrique programme/RegieLive.exe : le programme à installer sur l'ordinateur de la chapelle (Windows 64 bits).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'rolldown';

const dossier = resolve(import.meta.dirname, '../programme'), chemin = (n: string) => resolve(dossier, n);
mkdirSync(dossier, { recursive: true });
await build({ input: resolve(import.meta.dirname, '../agent/index.ts'), platform: 'node', external: ['bufferutil', 'utf-8-validate'], output: { file: chemin('agent.mjs'), format: 'esm' } });
writeFileSync(chemin('sea.json'), JSON.stringify({ main: chemin('agent.mjs'), mainFormat: 'module', output: chemin('RegieLive.exe'), disableExperimentalSEAWarning: true }));
execFileSync(process.execPath, ['--build-sea', chemin('sea.json')], { stdio: 'inherit' });
rmSync(chemin('sea.json')); rmSync(chemin('agent.mjs'));
console.log(`Programme prêt : ${chemin('RegieLive.exe')} (${Math.round(statSync(chemin('RegieLive.exe')).size / 1e6)} Mo)`);
