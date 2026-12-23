/* Tests des dates */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { datesIncompletes, blocsDonnees, clesEnDouble } from './dates.mjs';

const refusee = (noeud) => assert.equal(datesIncompletes(noeud).length, 1, JSON.stringify(noeud));
const acceptee = (noeud) => assert.deepEqual(datesIncompletes(noeud), [], JSON.stringify(noeud));

test('date avec heure et heure de Paris : acceptée', () => {
  acceptee({ dateCreated: '2026-11-27T17:02:41+01:00', datePublished: '2026-07-10T12:00:00+02:00' });
  acceptee({ dateModified: '2028-02-29T12:00+01:00' });
});

test('date sans heure ou sans fuseau : refusée', () => {
  refusee({ dateCreated: '2026-11-27' });
  refusee({ dateModified: '2026-11-27T12:00:00' });
});

test('date ou heure impossible : refusée', () => {
  for (const d of ['2026-02-31T12:00:00+01:00', '2026-11-31T12:00:00+01:00', '2027-02-29T12:00:00+01:00',
    '2026-13-01T12:00:00+01:00', '2026-11-27T24:00:00+01:00', '2026-11-27T12:60:00+01:00',
    '2026-02-31T99:99:99+99:00']) refusee({ datePublished: d });
});

test('décalage autre que Paris : refusé', () => {
  for (const d of ['2026-01-10T12:00:00+02:00', '2026-07-10T12:00:00+01:00', '2026-01-10T12:00:00Z']) refusee({ datePublished: d });
});

test('valeur qui n\'est pas un texte : refusée', () => {
  for (const d of [20261127, null, ['2026-11-27T12:00:00+01:00']]) refusee({ datePublished: d });
});

test('nom de date mal écrit : refusé', () => {
  for (const cle of ['datepublished', 'DateCreated', 'datePublised', 'date_modified', 'dadePublished']) {
    refusee({ [cle]: '2026-11-27T12:00:00+01:00' });
  }
});

test('date imbriquée : trouvée', () => {
  refusee({ '@graph': [{ blogPost: [{ datePublished: '2026-11-27' }] }] });
});

test('date d\'un avis : jour seul accepté, jour impossible refusé', () => {
  acceptee({ review: [{ '@type': 'Review', datePublished: '2026-11-27' }] });
  refusee({ review: [{ '@type': 'Review', datePublished: '2026-02-31' }] });
  refusee({ '@type': 'Review', author: { dateCreated: '2026-11-27' } });
});

test('bloc trouvé quelle que soit l\'écriture de la balise', () => {
  for (const balise of ['<script type="application/ld+json">', "<script type='application/ld+json'>",
    '<script type=application/ld+json>', '<script id="a" type="application/ld+json">',
    '<script type="application/ld+json" data-a="x>y">', '<SCRIPT TYPE="Application/LD+JSON">',
    '<script\n  type = " application/ld+json "\n>', '<script type="application/ld&#43;json">']) {
    assert.deepEqual(blocsDonnees(`<head>${balise}{"a":1}</script ></head>`), ['{"a":1}'], balise);
  }
});

test('bloc non fermé : signalé illisible', () => {
  assert.throws(() => JSON.parse(blocsDonnees('<script type="application/ld+json">{"a":1}')[0]));
});

test('autre script ou simple commentaire : ignoré', () => {
  assert.deepEqual(blocsDonnees('<script>var a = "application/ld+json";</script>'), []);
  assert.deepEqual(blocsDonnees('<!-- bloc application/ld+json -->'), []);
  assert.deepEqual(blocsDonnees('<script>var a = "<!--";</script><script type="application/ld+json">{}</script>'), ['{}']);
});

const BLOC = '<script type="application/ld+json">';
const illisible = (html) => assert.throws(() => blocsDonnees(html).forEach((b) => JSON.parse(b)), undefined, html);
const liste = (html, attendu) => assert.deepEqual(blocsDonnees(html), attendu, html);

test('balise mal écrite : signalée illisible', () => {
  for (const balise of ['<script type="application/ld+json>', '<script type="application/ld+json"">',
    '<script type=application/ld+json">', '<script type=“application/ld+json”>', '<script type="application/ld+jsno">',
    '<script tyep="application/ld+json">', '<script type="application/json+ld">', '<script type="application/ld+json" ">']) {
    illisible(`<head>${balise}{"datePublished":"2026"}</script></head><body><p class="a">x</p></body>`);
  }
});

test('faux début de commentaire : le bloc suivant reste lu', () => {
  for (const avant of ['<meta content="<!--">', '<style>/* <!-- */</style>', '<!-->', '<!--->', '<!-- a --!>',
    '<textarea><!--</textarea>', '<title><!--</title>']) liste(`${avant}${BLOC}{}</script>`, ['{}']);
});

test('autre balise ou autre type de script : ignoré', () => {
  liste('<scripts type="x">y</scripts>', []);
  liste('<script type="module">x</script><script type="text/javascript">y</script><script src="a.js"></script>', []);
  liste('<script type="application/javascript">x</script><script type="text/template">y</script>', []);
  liste(`${BLOC}{"encodingFormat":"application/ld+json"}</script>`, ['{"encodingFormat":"application/ld+json"}']);
});

test('bloc perdu : signalé illisible', () => {
  const corps = '{"datePublished":"2026"}</script>';
  for (const page of [`<scirpt type="application/ld+json">${corps}`, `< script type="application/ld+json">${corps}`,
    `script type="application/ld+json">${corps}`, `<title>a${BLOC}${corps}`, `<meta content="a>${BLOC}${corps}`,
    `<!-- a ${BLOC}${corps}`, `<p title='${BLOC}'>x</p>`, `<textarea>${BLOC}x</script></textarea>`,
    '<script data-type="application/ld+json">x</script>', `<!-- ${BLOC}x</script> -->`,
    `<!- a --> <!-- b ->\n${BLOC}${corps}\n<!-- c -->`, `<!-- b ->\n${BLOC}${corps}\n<!-- c -->`,
    `<script src="a.js"></scrip>\n${BLOC}${corps}`]) illisible(page);
});

test('guillemet en trop avant le bloc : bloc lu', () => {
  for (const avant of ['<meta charset="utf-8"">', '<meta a=b">', "<p data-a='x''>"]) liste(`${avant}${BLOC}{}</script><p a="1">`, ['{}']);
});

test('plus et barre écrits en entité : bloc lu', () => {
  liste('<script type="application&sol;ld&plus;json">{}</script>', ['{}']);
});

test('clé écrite deux fois : signalée', () => {
  assert.deepEqual(clesEnDouble('{"datePublished":"2026","a":{"x":1},"datePublished":"y"}'), ['datePublished']);
  assert.deepEqual(clesEnDouble('{"a":[{"x":1},{"x":2}],"b":{"a":"a","x":"x:"},"c":["c","c"]}'), []);
});

test('date de mise en ligne : contrôlée', () => {
  acceptee({ uploadDate: '2026-11-27T12:00:00+01:00' });
  refusee({ uploadDate: '2026-11-27' });
  for (const cle of ['uploaddate', 'UploadDate', 'upload_date', 'uplaodDate', 'uploadDat', ' uploadDate', 'publishedDate']) {
    refusee({ [cle]: '2026-11-27T12:00:00+01:00' });
  }
});

test('secondes impossibles : refusées', () => {
  refusee({ datePublished: '2026-11-27T12:00:60+01:00' });
});

test('écritures valides : acceptées', () => {
  acceptee({ datePublished: '2026-11-27T12:00:00+0100' });
  acceptee({ datePublished: { '@value': '2026-11-27T12:00:00+01:00' } });
  acceptee({ 'schema:datePublished': '2026-11-27T12:00:00+01:00' });
  acceptee({ datePosted: '2026-11-27', dateIssued: '2026-11-27', sdDatePublished: '2026-11-27', dateline: 'Domagné',
    dateDeleted: '2026-11-27', dateRead: '2026-11-27', dateVehicleFirstRegistered: '2026-11-27', startDate: '2026-11-27',
    foundingDate: '2026', publisher: {},
    orderDate: '2026-11-27', paymentDueDate: '2026-11-27', previousStartDate: '2026-11-27' });
  refusee({ 'schema:datePublished': '2026-11-27' });
  refusee({ datePublished: { '@value': '2026-11-27' } });
});

test('toutes les sortes d\'avis : jour seul accepté', () => {
  for (const type of [['Review'], 'CriticReview', 'UserReview', 'ClaimReview', 'EmployerReview', 'schema:Review']) {
    acceptee({ '@type': type, datePublished: '2026-11-27' });
  }
  refusee({ '@type': 'ReviewNewsArticle', datePublished: '2026-11-27' });
});

/* Audit complet */
const auditer = (bloc, rangement = '') => {
  const racine = mkdtempSync(join(tmpdir(), 'dates-'));
  try {
    mkdirSync(join(racine, 'qa'));
    mkdirSync(join(racine, 'dossier'));
    for (const f of ['seo.mjs', 'dates.mjs']) copyFileSync(new URL(f, import.meta.url), join(racine, 'qa', f));
    writeFileSync(join(racine, 'package.json'), '{"type":"module"}');
    const chemin = `${rangement}page.html`;
    writeFileSync(join(racine, 'sitemap.xml'), `<loc>https://miaoucratie.fr/${chemin}</loc>`);
    writeFileSync(join(racine, chemin), `<html lang="fr"><head>${bloc}</head><body></body></html>`);
    return spawnSync(process.execPath, [join(racine, 'qa', 'seo.mjs'), '--strict'], { encoding: 'utf8' }).stderr;
  } finally {
    rmSync(racine, { recursive: true, force: true });
  }
};

test('audit strict : bloque les données fautives, y compris en sous-dossier', () => {
  const refus = /Donnees structurees/;
  for (const corps of ['{"a":}', '{"datePublished":"2026"}', '{"name":"a","name":"b"}']) {
    assert.match(auditer(`${BLOC}${corps}</script>`), refus, corps);
    assert.match(auditer(`${BLOC}${corps}</script>`, 'dossier/'), refus, corps);
  }
  assert.doesNotMatch(auditer(`${BLOC}{"datePublished":"2026-11-27T12:00:00+01:00"}</script>`), refus);
});
