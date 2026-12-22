/* Dates des données structurées */
const CLES = ['dateCreated', 'datePublished', 'dateModified', 'uploadDate'];
const AUTRES = ['datePosted', 'dateIssued', 'sdDatePublished', 'dateline', 'dateDeleted', 'dateRead',
  'dateVehicleFirstRegistered', 'startDate', 'endDate', 'birthDate', 'deathDate', 'foundingDate',
  'dissolutionDate', 'expirationDate', 'releaseDate', 'orderDate', 'paymentDueDate', 'previousStartDate'];
const NOM_DE_DATE = /date|upload|(created|published|modified)$/i;
const FORME = /^(\d{4}-\d\d-\d\d)(?:T(\d\d):(\d\d)(?::(\d\d)(\.\d+)?)?([+-]\d\d):?(\d\d))?$/;

const decalageParis = (instant) => new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', timeZoneName: 'longOffset' })
  .formatToParts(instant).find((p) => p.type === 'timeZoneName').value.replace('GMT', '');

const jourReel = (jour) => {
  const d = new Date(`${jour}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(jour);
};

const dateValide = (valeur, jourSeulAdmis) => {
  const texte = valeur?.['@value'] ?? valeur;
  const m = typeof texte === 'string' && texte.match(FORME);
  if (!m || !jourReel(m[1])) return false;
  const [, jour, heure, minute, seconde = '00', , heures, minutes] = m;
  if (heure === undefined) return jourSeulAdmis;
  const decalage = `${heures}:${minutes}`;
  return heure < 24 && minute < 60 && seconde < 60
    && decalage === decalageParis(new Date(`${jour}T${heure}:${minute}:${seconde}${decalage}`));
};

const estUnAvis = (type) => [type].flat().some((t) => /Review$/.test(t));

export function datesIncompletes(noeud) {
  if (Array.isArray(noeud)) return noeud.flatMap(datesIncompletes);
  if (!noeud || typeof noeud !== 'object') return [];
  const avis = estUnAvis(noeud['@type']);
  return Object.entries(noeud).flatMap(([cle, valeur]) => {
    const nom = cle.replace(/^schema:/, '');
    if (CLES.includes(nom)) return dateValide(valeur, avis) ? [] : [`${cle} : ${JSON.stringify(valeur)}`];
    if (NOM_DE_DATE.test(nom) && !AUTRES.includes(nom)) return [`${cle} : nom inconnu`];
    return datesIncompletes(valeur);
  });
}

/* Clés répétées */
export function clesEnDouble(json) {
  const pile = [], doubles = [];
  for (const [jeton, chaine, deuxPoints] of json.matchAll(/("(?:\\.|[^"\\])*")(\s*:)?|[{}[\]]/g)) {
    if (jeton === '{' || jeton === '[') pile.push(new Set());
    else if (jeton === '}' || jeton === ']') pile.pop();
    else if (deuxPoints) {
      const cle = JSON.parse(chaine);
      if (pile.at(-1).has(cle)) doubles.push(cle);
      pile.at(-1).add(cle);
    }
  }
  return doubles;
}

/* Blocs JSON-LD */
const ATTRIBUTS = String.raw`(?:=\s*"[^"]*"|=\s*'[^']*'|=(?!\s*["'])|[^=>])*`;
const JETON = new RegExp([
  String.raw`<!--(?:-?>|[\s\S]*?(?:--!?>|$))`,
  String.raw`<(script|style|textarea|title)(?=[\s/>])(${ATTRIBUTS})>([\s\S]*?)(<\/\1(?=[\s/>])[^>]*>|$)`,
  String.raw`<\/?[a-z][^\s/>]*${ATTRIBUTS}>`,
].join('|'), 'gi');
const ATTRIBUT = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;
const BIEN_ECRIT = /^(?:[\s/]|[^\s=/>"'<]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"'<`]+))?)*$/;
const TYPES = ['', 'text/javascript', 'module', 'importmap', 'speculationrules', 'application/json', 'text/plain', 'application/javascript', 'text/template'];
const LD = 'application/ld+json';
const OUVRE = /<script/i;

const decoder = (texte) => texte
  .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
  .replace(/&plus;/g, '+').replace(/&sol;/g, '/')
  .trim().toLowerCase();

const typeDe = (attributs) => decoder([...attributs.matchAll(ATTRIBUT)]
  .filter((a) => a[1].toLowerCase() === 'type')
  .map((a) => a[2] ?? a[3] ?? a[4] ?? '')[0] ?? '');

export const blocsDonnees = (html) => {
  const blocs = [], ecartes = [];
  let attendus = 0;
  for (const { 0: jeton, 1: balise, 2: attributs, 3: contenu, 4: fin, index } of html.matchAll(JETON)) {
    if (jeton.startsWith('<!--') && /--!?>$/.test(jeton) && !OUVRE.test(jeton)) ecartes.push([index, index + jeton.length]);
    if (balise?.toLowerCase() !== 'script') continue;
    const type = typeDe(attributs);
    if (type === LD) {
      blocs.push(fin && BIEN_ECRIT.test(attributs) ? contenu : '');
      attendus++;
    } else if (!TYPES.includes(type)) blocs.push('');
    if (fin && !OUVRE.test(contenu)) ecartes.push([index + jeton.length - fin.length - contenu.length, index + jeton.length - fin.length]);
  }
  /* Mentions hors blocs */
  const reste = ecartes.reduceRight((texte, [debut, apres]) => texte.slice(0, debut) + texte.slice(apres), html);
  const mentions = decoder(reste).split('ld+json').length - 1;
  return mentions > attendus ? [...blocs, ''] : blocs;
};
