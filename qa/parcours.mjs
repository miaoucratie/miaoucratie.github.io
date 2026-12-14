/* Parcours des services */
import {
  JOUR_FIGE, MOT_DE_PASSE_ESSAI, attendre, envoisDepuis, jourDecale, nouveauContexte, pageReservation,
} from './qa.mjs';

const CONTACT = { nom: 'Exemple', prenom: 'Claire', telephone: '06 39 98 12 34', email: 'essai@exemple.fr' };

const verifier = (echecs, nom, vu, voulu) => {
  if (JSON.stringify(vu) !== JSON.stringify(voulu)) {
    echecs.push(`${nom} : « ${JSON.stringify(vu)} », attendu « ${JSON.stringify(voulu)} »`);
  }
};

async function ouvrir(page, base, suite = '') {
  await page.goto(`${base}/reservation.html${suite}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('.flatpickr-input').length === 2, null, { timeout: 12000 });
}

const choisir = (page, service) => page.check(`input[name="service"][value="${service}"]`);
const serviceCoche = (page) => page.$eval('input[name="service"]:checked', (c) => c.value);

async function remplir(page, champs) {
  for (const [id, valeur] of Object.entries(champs)) await page.fill(`#${id}`, valeur);
}

const poserDates = (page, debut, fin) => page.evaluate(([d, f]) => {
  document.getElementById('dateDebut')._flatpickr.setDate(d, true);
  document.getElementById('dateFin')._flatpickr.setDate(f, true);
}, [debut, fin]);

const visibles = (page, ids) => Promise.all(ids.map((id) => page.locator(`[data-field="${id}"]`).isVisible()));

const texte = (page, selecteur) => page.$eval(selecteur, (e) => (e.hidden ? '' : e.textContent.replace(/\s+/g, ' ').trim()));

/* Envoi et lecture */
async function envoyer(page, reseau) {
  const depart = reseau.worker.envois.length;
  await page.waitForFunction(() => window.__antirobot?.rendus === 1, null, { timeout: 5000 });
  await page.click('#submit-button');
  await page.locator('#success-panel').waitFor({ state: 'visible', timeout: 8000 });
  return JSON.parse(envoisDepuis(reseau, depart).find((e) => e.chemin === '/public/reservations').corps);
}

const extraire = (objet, cles) => Object.fromEntries(cles.map((c) => [c, objet[c]]));

const SCENARIOS = [
  {
    nom: 'visite',
    async jouer({ page, base, reseau, noter }) {
      await ouvrir(page, base);
      await choisir(page, 'visite');
      noter('champs', await visibles(page, ['traitement', 'creneaux', 'preoccupation', 'dateDebut', 'frequence']), [true, true, false, false, false]);
      noter('tarif', await texte(page, '#prix-total'), '15 € par chat et par passage');
      const depart = reseau.worker.envois.length;
      await page.click('#submit-button');
      await attendre(300);
      noter('envoi incomplet retenu', reseau.worker.envois.length - depart, 0);
      noter('message sous le traitement', (await texte(page, '#traitement-error')) !== '', true);
      await remplir(page, { ...CONTACT, nombreChats: '1', traitement: 'Insuline', creneaux: 'Vers 8 h' });
      await page.check('input[name="urgent"]');
      const recu = await envoyer(page, reseau);
      noter('demande', extraire(recu, ['service', 'traitement', 'creneaux', 'urgent', 'email']),
        { service: 'visite', traitement: 'Insuline', creneaux: 'Vers 8 h', urgent: true, email: CONTACT.email });
    },
  },
  {
    nom: 'bilan',
    async jouer({ page, base, reseau, noter }) {
      await ouvrir(page, base);
      await choisir(page, 'bilan');
      noter('champs', await visibles(page, ['preoccupation', 'traitement', 'nombreChats', 'dateDebut']), [true, false, false, false]);
      noter('aucun tarif', await page.locator('#prix').isVisible(), false);
      await remplir(page, { ...CONTACT, preoccupation: 'Il griffe' });
      const recu = await envoyer(page, reseau);
      noter('demande', extraire(recu, ['service', 'preoccupation']), { service: 'bilan', preoccupation: 'Il griffe' });
    },
  },
  {
    nom: 'déjà client',
    async jouer({ page, base, reseau, noter }) {
      await ouvrir(page, base);
      await remplir(page, { ...CONTACT, commune: 'Domagné', nombreChats: '1' });
      await page.check('#deja_client');
      noter('coordonnées masquées', await visibles(page, ['telephone', 'email', 'commune', 'adresse']), [false, false, false, false]);
      await poserDates(page, jourDecale(30), jourDecale(32));
      const recu = await envoyer(page, reseau);
      noter('demande', extraire(recu, ['dejaClient', 'telephone', 'email', 'commune', 'nom']),
        { dejaClient: true, telephone: '', email: '', commune: '', nom: CONTACT.nom });
    },
  },
  {
    nom: 'lien direct',
    async jouer({ page, base, noter }) {
      for (const [suite, voulu] of [['?service=visite', 'visite'], ['?service=bilan', 'bilan'], ['?service=autre', 'garde']]) {
        await page.evaluate(() => localStorage.clear()).catch(() => {});
        await ouvrir(page, base, suite);
        noter(suite, await serviceCoche(page), voulu);
      }
    },
  },
  {
    nom: 'brouillon',
    async jouer({ page, base, noter }) {
      await ouvrir(page, base);
      await choisir(page, 'bilan');
      await remplir(page, { nom: 'Exemple', preoccupation: 'Il griffe' });
      await attendre(800);
      await ouvrir(page, base);
      noter('repris', [await serviceCoche(page), await page.inputValue('#preoccupation'), await page.inputValue('#nom')],
        ['bilan', 'Il griffe', 'Exemple']);
      await ouvrir(page, base, '?service=visite');
      noter('le lien prime', await serviceCoche(page), 'visite');
    },
  },
  {
    nom: 'dates puis visite',
    preparer: (contexte) => contexte.route('https://cdn.jsdelivr.net/**', (route) => route.abort()),
    async jouer({ page, base, reseau, noter }) {
      await page.goto(`${base}/reservation.html`, { waitUntil: 'networkidle' });
      await remplir(page, { dateDebut: jourDecale(30), dateFin: jourDecale(32) });
      await remplir(page, { dateDebut: jourDecale(40) });
      await choisir(page, 'visite');
      await remplir(page, { ...CONTACT, nombreChats: '1', traitement: 'Insuline', creneaux: 'Vers 8 h' });
      noter('envoyée', (await envoyer(page, reseau)).service, 'visite');
    },
  },
  {
    nom: 'estimation',
    figee: true,
    async jouer({ page, base, noter }) {
      await ouvrir(page, base);
      await remplir(page, { nombreChats: '2' });
      await poserDates(page, '2027-02-01', '2027-02-08');
      noter('séjour long', await texte(page, '#prix-total'), 'Total séjour136 €');
      await page.selectOption('#frequence', '2 visites par jour');
      noter('deux visites par jour', await texte(page, '#prix-total'), 'Total séjour272 €');
      await page.selectOption('#frequence', '1 visite par jour');
      await page.check('input[name="solidaire"]');
      noter('avec remise sur justificatif', await texte(page, '#prix-total'), 'Total séjour128 €');
      noter('lignes', await page.locator('#prix-lignes .prix__ligne').count(), 3);
      await poserDates(page, '2027-04-30', '2027-05-02');
      noter('1er mai majoré', (await texte(page, '#prix-lignes')).includes('Majoration du 1er mai+ 9 €'), true);
      await remplir(page, { nombreChats: '6' });
      noter('six chats sur devis', [await page.locator('#prix-total').isVisible(), (await texte(page, '#prix-note')).includes('devis')], [false, true]);
      await choisir(page, 'visite');
      await choisir(page, 'garde');
      noter('retour à la garde', await page.locator('#prix').isVisible(), true);
    },
  },
];

const soumiseIlYa = (jours) => new Date(Date.now() - jours * 86400000).toISOString().slice(0, 19).replace('T', ' ');

const DEMANDES_SERVICES = () => [
  { prenom: 'Paul', nom: 'Visite', soumiseLe: soumiseIlYa(1), statut: 'relayee', service: 'visite', urgent: 1,
    commune: 'Vitré', nombreChats: 1, details: 'Traitement : insuline', email: 'paul@example.com' },
  { prenom: 'Marie', nom: 'Bilan', soumiseLe: soumiseIlYa(2), statut: 'relayee', service: 'bilan', dejaClient: 1,
    nombreChats: 0, details: 'Préoccupation : griffes' },
  { prenom: 'Léa', nom: 'Garde', soumiseLe: soumiseIlYa(3), statut: 'relayee', service: 'garde', solidaire: 1,
    dateDebut: jourDecale(20), dateFin: jourDecale(22), commune: 'Domagné', nombreChats: 2, frequence: '1 visite par jour' },
];

/* Écran des demandes */
async function testerDemandesServices(navigateur, base, reseau, echecs) {
  const contexte = await nouveauContexte(navigateur, reseau, { viewport: { width: 1280, height: 900 } });
  const page = await contexte.newPage();
  reseau.worker.reglages.demandes = DEMANDES_SERVICES();
  try {
    await page.goto(`${base}/administration.html`, { waitUntil: 'load' });
    await page.fill('#admin-password', MOT_DE_PASSE_ESSAI);
    await page.press('#admin-password', 'Enter');
    await page.locator('#demande-list .demande-card').first().waitFor({ timeout: 5000 });
    const cartes = await page.$$eval('#demande-list .demande-card', (liste) => liste.map((c) => ({
      alerte: c.querySelector('.demande-card__alerte')?.textContent || '',
      titre: c.querySelector('.period-card__dates').textContent.split(' · ')[0],
      intitules: [...c.querySelectorAll('dt')].map((d) => d.textContent),
    })));
    verifier(echecs, 'admin (services)', cartes, [
      { alerte: '⚠ Urgent', titre: 'Visite traitement', intitules: ['Commune', 'Chats', 'Contact', 'Demande'] },
      { alerte: '', titre: 'Bilan comportemental', intitules: ['Client', 'Demande'] },
      { alerte: '', titre: 'Garde à domicile', intitules: ['Commune', 'Chats', 'Visites', 'Justificatif à recevoir'] },
    ]);
  } finally {
    reseau.worker.reglages.demandes = [];
    await contexte.close();
  }
}

async function aLesServices(navigateur, base, reseau) {
  const { contexte, page } = await pageReservation(navigateur, reseau);
  try {
    await page.goto(`${base}/reservation.html`, { waitUntil: 'load' });
    return (await page.locator('input[name="service"]').count()) > 0;
  } finally {
    await contexte.close();
  }
}

export async function testerServices(navigateur, base, reseau, echecs) {
  if (!(await aLesServices(navigateur, base, reseau))) return;

  for (const { nom, figee, preparer, jouer } of SCENARIOS) {
    const { contexte, page } = await pageReservation(navigateur, reseau, preparer);
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    const noter = (quoi, vu, voulu) => verifier(echecs, `reservation (${nom}, ${quoi})`, vu, voulu);
    try {
      if (figee) await page.clock.setFixedTime(JOUR_FIGE);
      await jouer({ page, base, reseau, noter });
      noter('erreurs de script', erreurs, []);
    } catch (e) {
      echecs.push(`reservation (${nom}) : interrompu — ${e.message.split('\n')[0]}`);
    } finally {
      await contexte.close();
    }
  }

  await testerDemandesServices(navigateur, base, reseau, echecs);
}
