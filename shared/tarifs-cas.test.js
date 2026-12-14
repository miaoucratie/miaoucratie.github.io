/** Table de cas des tarifs */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './tarifs.js';

const { estimerSejour, estimerGarde } = globalThis.MiaouTarifs;

const PRIX_PUBLIE = { 1: 18, 2: 18, 3: 22, 4: 26, 5: 29 };

function centimes(montant) {
  return Math.round(montant * 100) / 100;
}

function attendu({ chats, visites, solidaire, periode, km }) {
  const prix = PRIX_PUBLIE[chats];
  const sejourLong = visites >= 7;
  const nombreRemises = (sejourLong ? 1 : 0) + (solidaire ? 1 : 0);
  const remises = periode ? Math.min(nombreRemises, 1) : nombreRemises;
  const deplacement = km * 2 * 0.7 * visites;
  const total = centimes((prix - remises) * visites + deplacement);
  const acompte = centimes(total * 0.3);
  return { total, acompte, solde: centimes(total - acompte), deplacement: centimes(deplacement) };
}

describe('table croisée des règles publiées', () => {
  for (const chats of [1, 2, 3, 4, 5]) {
    for (const visites of [1, 2, 6, 7, 8, 14, 30]) {
      for (const solidaire of [false, true]) {
        for (const periode of [false, true]) {
          for (const km of [0, 1, 2.5, 5, 25]) {
            const cas = { chats, visites, solidaire, periode, km };
            test(JSON.stringify(cas), () => {
              const e = estimerSejour(cas);
              const a = attendu(cas);
              assert.equal(e.total, a.total);
              assert.equal(e.acompte, a.acompte);
              assert.equal(e.solde, a.solde);
              assert.equal(e.supplementKm, a.deplacement);
              assert.equal(e.remiseSejour + e.remiseSolidaire, PRIX_PUBLIE[chats] - e.tarifNet);
            });
          }
        }
      }
    }
  }
});

describe('cas calculés à la main', () => {
  const cas = [
    // [paramètres, total, détail]
    [{ chats: 2, visites: 4 }, 72, '4 × 18'],
    [{ chats: 1, visites: 7 }, 119, '7 × 17, séjour long'],
    [{ chats: 1, visites: 4, solidaire: true }, 68, '4 × 17, solidaire'],
    [{ chats: 2, visites: 10, solidaire: true }, 160, '10 × 16, les deux remises'],
    [{ chats: 2, visites: 10, solidaire: true, periode: true }, 170, '10 × 17, une seule remise en été'],
    [{ chats: 2, visites: 6, solidaire: true, periode: true }, 102, '6 × 17, solidaire seule en été'],
    [{ chats: 1, visites: 6, periode: true }, 108, '6 × 18, période sans remise'],
    [{ chats: 3, visites: 10, solidaire: true, km: 5 }, 270, '10 × 20 + 5 × 2 × 0,70 × 10'],
    [{ chats: 4, visites: 3, km: 25 }, 183, '3 × 26 + 25 × 2 × 0,70 × 3'],
    [{ chats: 5, visites: 14, solidaire: true, periode: true }, 392, '14 × 28'],
    [{ chats: 5, visites: 14, solidaire: true }, 378, '14 × 27'],
    [{ chats: 1, visites: 1, km: 2.5 }, 21.5, '18 + 2,5 × 2 × 0,70'],
  ];
  for (const [parametres, total, detail] of cas) {
    test(detail, () => {
      assert.equal(estimerSejour(parametres).total, total);
    });
  }
});

describe('saisies hors normes', () => {
  test('zéro, négatif ou vide : une visite, un chat, aucun kilomètre', () => {
    for (const e of [
      estimerSejour({ chats: 0, visites: 0, km: -3 }),
      estimerSejour({ chats: 'x', visites: 'y', km: 'z' }),
      estimerSejour(),
    ]) {
      assert.equal(e.visites, 1);
      assert.equal(e.base, 18);
      assert.equal(e.supplementKm, 0);
      assert.equal(e.total, 18);
    }
  });

  test("un nombre de visites décimal est arrondi à l'entier inférieur", () => {
    assert.equal(estimerSejour({ visites: 6.9 }).visites, 6);
    assert.equal(estimerSejour({ visites: 6.9 }).remiseSejour, 0);
  });

  test('au-delà de 5 chats, tout est sur devis, sans aucun montant', () => {
    for (const chats of [6, 7, 10, 25]) {
      for (const options of [{}, { visites: 10, solidaire: true, periode: true, km: 5 }]) {
        const e = estimerSejour({ chats, ...options });
        assert.equal(e.surDevis, true);
        assert.equal(e.total, undefined);
        assert.equal(e.base, undefined);
      }
    }
  });

  test("jusqu'à 5 chats, jamais sur devis", () => {
    for (const chats of [1, 2, 3, 4, 5]) assert.equal(estimerSejour({ chats }).surDevis, false);
  });
});

const periode = (startDate, endDate = startDate) => ({ startDate, endDate });

describe('gardes datées calculées à la main', () => {
  const cas = [
    [{ segments: [periode('2027-04-28', '2027-05-04')] }, 129, '6 × 17 + 27, le 1er mai dans le séjour'],
    [{ segments: [periode('2027-05-01')] }, 27, '1er mai seul'],
    [{ segments: [periode('2027-05-01')], solidaire: true }, 27, '1er mai, aucune remise'],
    [{ segments: [periode('2027-05-01')], visitesParJour: 2 }, 54, '1er mai, 2 visites'],
    [{ segments: [periode('2027-05-01')], chats: 5 }, 43.5, '1er mai, 5 chats'],
    [{ segments: [periode('2027-05-01')], km: 4 }, 32.6, '1er mai, trajet non majoré'],
    [{ segments: [periode('2027-07-16', '2027-07-24')] }, 153, '9 × 17'],
    [{ segments: [periode('2027-03-01', '2027-03-10')], chats: 2, solidaire: true }, 160, '10 × 16'],
    [{ segments: [periode('2027-03-01', '2027-03-07')], km: 4 }, 158.2, '119 + 39,20'],
    [{ segments: [periode('2027-07-18', '2027-07-24')], solidaire: true }, 116, '3 × 16 + 4 × 17, début de l’été'],
    [{ segments: [periode('2027-08-29', '2027-09-04')], solidaire: true }, 115, '3 × 17 + 4 × 16, fin de l’été'],
    [{ segments: [periode('2027-07-21')], solidaire: true }, 17, 'une visite d’été, solidaire'],
    [{ segments: [periode('2027-03-01', '2027-03-04')], visitesParJour: 2 }, 136, '8 × 17, 2 visites par jour'],
    [{ segments: [periode('2027-03-01', '2027-03-03')], visitesParJour: 2 }, 108, '6 × 18'],
    [{ segments: [periode('2027-03-01', '2027-03-08'), periode('2027-03-12', '2027-03-14')] }, 190, 'deux périodes, deux devis : 8 × 17 puis 3 × 18'],
    [{ segments: [periode('2027-03-01', '2027-03-08'), periode('2027-03-12', '2027-03-19')] }, 272, 'deux périodes longues : 16 × 17'],
    [{ segments: [periode('2027-03-01', '2027-03-05'), periode('2027-03-10', '2027-03-14')] }, 180, '5 puis 5, jamais 7 de suite : 10 × 18'],
    [{ segments: [periode('2027-03-27', '2027-03-29')] }, 54, 'passage à l’heure d’été'],
    [{ segments: [periode('2027-10-30', '2027-11-01')] }, 54, 'passage à l’heure d’hiver'],
    [{ segments: [periode('2027-12-31', '2028-01-01')], visitesParJour: '2' }, 72, 'à cheval sur deux années'],
    [{ segments: [periode('2028-02-28', '2028-03-01')] }, 54, 'année bissextile'],
  ];
  for (const [parametres, total, detail] of cas) {
    test(detail, () => {
      assert.equal(estimerGarde(parametres).total, total);
    });
  }

  test('le détail se recompose', () => {
    const e = estimerGarde({ segments: [periode('2027-04-28', '2027-05-04')], km: 5 });
    assert.deepEqual(
      [e.base, e.visites, e.remise, e.visitesMajorees, e.majoration, e.supplementKm],
      [18, 7, 6, 1, 9, 49],
    );
    assert.equal(e.total, 18 * 7 - e.remise + e.majoration + e.supplementKm);
    assert.equal(centimes(e.acompte + e.solde), e.total);
    assert.equal(e.acompte, centimes(e.total * 0.3));
  });

  test('plus de 5 chats : sur devis, sans aucun montant', () => {
    const e = estimerGarde({ chats: 6, segments: [periode('2027-05-01', '2027-05-09')] });
    assert.deepEqual(e, { surDevis: true, chats: 6, visites: 9 });
  });

  test('sans dates exploitables, aucune estimation', () => {
    for (const segments of [[], [periode('')], [periode('2027-03-10', '2027-03-01')]]) {
      assert.equal(estimerGarde({ segments }), null);
    }
    assert.equal(estimerGarde(), null);
  });
});

describe('hors été et 1er mai, même prix que le simulateur', () => {
  for (const chats of [1, 2, 3, 4, 5]) {
    for (const jours of [1, 2, 6, 7, 8, 14, 30]) {
      for (const solidaire of [false, true]) {
        for (const km of [0, 2.5, 25]) {
          test(JSON.stringify({ chats, jours, solidaire, km }), () => {
            const fin = new Date(Date.UTC(2027, 1, jours)).toISOString().slice(0, 10);
            const date = estimerGarde({ chats, solidaire, km, segments: [periode('2027-02-01', fin)] });
            const simple = estimerSejour({ chats, solidaire, km, visites: jours });
            assert.equal(date.total, simple.total);
            assert.equal(date.acompte, simple.acompte);
          });
        }
      }
    }
  }
});

describe('visite traitement', () => {
  const { TARIF_TRAITEMENT_EUR } = globalThis.MiaouTarifs;
  const page = readFileSync(new URL('../visite-traitement.html', import.meta.url), 'utf8').replaceAll('&nbsp;', ' ');

  test('la page publie le prix du passage et du jour férié que le formulaire affiche', () => {
    assert.match(page, new RegExp(`<strong>${TARIF_TRAITEMENT_EUR.passage} €</strong> par chat`));
    assert.match(page, new RegExp(`${TARIF_TRAITEMENT_EUR.ferie.toFixed(2).replace('.', ',')} € les jours fériés`));
  });
});
