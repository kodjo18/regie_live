import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Refus } from './app.ts';

const FORMATS = ['jpeg', 'png', 'webp', 'gif', 'avif', 'heif'];
const GARDE = 30 * 24 * 3600 * 1000;

export function routesAffiches(app: FastifyInstance): void {
  const { base, reglage } = app;
  const chemin = (id: string) => join(reglage.donnees, 'affiches', id + '.jpg');

  app.post('/api/affiches', async (req) => {
    const f = req.isMultipart() ? await req.file() : undefined;
    if (!f) throw new Refus(400, 'Choisissez une image.', 'affiche');
    const recu = await f.toBuffer();
    let jpg: Buffer;
    try {
      const image = sharp(recu, { limitInputPixels: 80_000_000 });
      if (!FORMATS.includes((await image.metadata()).format ?? '')) throw new Error('format');
      // L'image est entièrement refaite : ce qui n'est pas de l'image (position GPS, etc.) disparaît.
      jpg = await image.rotate().resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer();
    } catch {
      throw new Refus(400, "Ce fichier ne s'ouvre pas comme une image. Choisissez une photo JPG ou PNG.", 'affiche');
    }
    const id = randomUUID(), nom = f.filename.replace(/[\u0000-\u001f]/g, '').slice(-120) || 'affiche';
    await writeFile(chemin(id), jpg);
    base.prepare('INSERT INTO affiches VALUES (?, ?, ?)').run(id, nom, Date.now());
    return { id, nom };
  });

  app.get<{ Params: { id: string } }>('/api/affiches/:id', async (req, rep) => {
    const { id } = req.params;
    if (!base.prepare('SELECT 1 FROM affiches WHERE id = ?').get(id) || !existsSync(chemin(id))) throw new Refus(404, 'Affiche introuvable.');
    return rep.type('image/jpeg').header('cache-control', 'private, max-age=31536000, immutable').send(createReadStream(chemin(id)));
  });

  // Efface les affiches qui ne servent plus. Le délai protège celles d'un live en préparation.
  const nettoyer = async () => {
    const vieilles = base.prepare(`SELECT id FROM affiches WHERE creeLe < ?
      AND id NOT IN (SELECT reglages ->> 'afficheId' FROM lives WHERE reglages ->> 'afficheId' IS NOT NULL)
      AND id NOT IN (SELECT reglages ->> 'afficheId' FROM types WHERE reglages ->> 'afficheId' IS NOT NULL)
      AND id NOT IN (SELECT valeur ->> '$.live.afficheId' FROM regie WHERE valeur ->> '$.live.afficheId' IS NOT NULL)`).all(Date.now() - GARDE) as { id: string }[];
    for (const { id } of vieilles) {
      base.prepare('DELETE FROM affiches WHERE id = ?').run(id);
      await rm(chemin(id), { force: true });
    }
  };
  const minuterie = setInterval(() => void nettoyer().catch((e) => app.log.error(e)), 24 * 3600 * 1000).unref();
  app.addHook('onReady', nettoyer);
  app.addHook('onClose', async () => clearInterval(minuterie));
}
