/* Préparation d'une demande */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { TEXTE_NOTION_MAX, couper, messageRelais } from './demande.js';

const demande = {
  id: 'essai', submitted_at: '2030-01-01 09:00:00', service: 'garde', nom: 'Essai', prenom: 'Claire',
  telephone: '06 39 98 12 34', whatsapp: '', email: 'claire@exemple.fr', commune: 'Domagné (35113)',
  commune_code_postal: '35113', adresse: '3 rue des Lilas', nombre_chats: 2, date_debut: '2030-02-01',
  date_fin: '2030-02-05', frequence: '1 visite par jour', frequence_autre: '', observations: '',
  deja_client: 0, urgent: 0, solidaire: 0, details: '',
};

describe('texte trop long', () => {
  test('un texte à la limite reste entier', () => {
    assert.equal(couper('abcd', 4), 'abcd');
  });

  test('au-delà, il se termine par des points de suspension sans dépasser', () => {
    assert.equal(couper('abcde', 4), 'abc…');
  });

  test('un émoji à cheval sur la coupure n’est pas cassé', () => {
    assert.equal(couper('ab\u{1F431}cd', 4), 'ab…');
  });

  test('la fiche Notion tient dans la limite et garde la date de réception', () => {
    const { brief } = messageRelais({ ...demande, observations: 'a'.repeat(4000) });
    assert.equal(brief.length, TEXTE_NOTION_MAX);
    assert.match(brief, /…\n\nDemande reçue le : /);
  });
});

describe('champs absents', () => {
  test('une ancienne fréquence « autre » sans précision reste lisible', () => {
    assert.equal(messageRelais({ ...demande, frequence: 'autre' }).frequence, 'Autre besoin à préciser');
    assert.equal(messageRelais({ ...demande, frequence: 'autre', frequence_autre: 'le soir' }).frequence, 'Autre besoin à préciser : le soir');
  });

  test('sans adresse ni commune, la fiche le dit', () => {
    const { brief } = messageRelais({ ...demande, adresse: '', commune: '', commune_code_postal: '' });
    assert.match(brief, /^Adresse : non renseignée/);
  });

  test('un client connu sans adresse n’a pas de ligne d’adresse', () => {
    const { brief } = messageRelais({
      ...demande, service: 'bilan', deja_client: 1, adresse: '', commune: '', commune_code_postal: '',
      nombre_chats: 0, date_debut: '', date_fin: '', frequence: '', details: 'Préoccupation : essai',
    });
    assert.doesNotMatch(brief, /Adresse/);
    assert.match(brief, /^Préoccupation : essai\n\nDemande reçue le : /);
  });

  test('sans dates, ni le résumé ni l’objet n’en inventent', () => {
    const { resume, objet } = messageRelais({ ...demande, date_debut: '', date_fin: '' });
    assert.equal(resume, 'Claire Essai, Domagné (35113)');
    assert.equal(objet, 'Nouvelle demande de garde – Claire Essai');
  });

  test('le numéro du bouton d’appel ne garde que les chiffres', () => {
    const { carte } = messageRelais({ ...demande, telephone: '+33 6.39.98.12.34' });
    assert.equal(carte.match(/href="tel:\+33639981234"/g).length, 2);
  });
});

describe('remise sur justificatif', () => {
  test('la fiche et l’e-mail demandent le justificatif', () => {
    const { brief, carte } = messageRelais({ ...demande, solidaire: 1 });
    assert.match(brief, /justificatif à recevoir/);
    assert.match(carte, /justificatif à recevoir/);
  });

  test('sans remise, aucun justificatif', () => {
    const { brief, carte } = messageRelais(demande);
    assert.doesNotMatch(`${brief}${carte}`, /justificatif/);
  });
});
