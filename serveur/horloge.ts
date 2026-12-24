/** Date et heure actuelles dans le fuseau de l'église. */
export function maintenant(fuseau: string, instant = new Date()): { date: string; heure: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, heure: `${p.hour}:${p.minute}` };
}
/** Instant réel d'un jour et d'une heure de l'église. */
export function instant(fuseau: string, date: string, heure: string): Date {
  const voulu = Date.parse(`${date}T${heure}:00Z`);
  let t = voulu;
  // Deux passages suffisent, même un jour de changement d'heure.
  for (let i = 0; i < 2; i++) { const m = maintenant(fuseau, new Date(t)); t += voulu - Date.parse(`${m.date}T${m.heure}:00Z`); }
  return new Date(t);
}
