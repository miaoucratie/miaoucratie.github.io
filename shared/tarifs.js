/** Tarifs et estimation d'un séjour */

(function (racine) {
  'use strict';

  /** Frais km hors zone */
  const FRAIS_KM_EUR = 0.7;

  /** Acompte */
  const TAUX_ACOMPTE = 0.3;

  /** Tarif par nombre de chats */
  const TARIF_VISITE_EUR = Object.freeze({
    1: 18,
    2: 18,
    3: 22,
    4: 26,
    5: 29,
  });

  /** Nombre maximal de chats tarifés */
  const MAX_CHATS_TARIF = 5;

  /** Seuil séjour long */
  const SEUIL_SEJOUR_LONG = 7;

  /** Remise par visite */
  const REMISE_PAR_VISITE_EUR = 1;

  /** Jour majoré */
  const JOUR_MAJORE = '05-01';
  const MAJORATION = 0.5;

  /** Forte demande */
  const FORTE_DEMANDE = Object.freeze({ debut: '07-21', fin: '08-31' });

  /** Visite traitement */
  const TARIF_TRAITEMENT_EUR = Object.freeze({ passage: 15, ferie: 22.5 });

  /** Durée d'un jour */
  const JOUR_MS = 86400000;

  /** Tarif d'une visite */
  function nombreDeChats(chats) {
    return Math.max(1, Math.trunc(Number(chats) || 1));
  }

  function tarifVisite(chats) {
    return TARIF_VISITE_EUR[nombreDeChats(chats)] ?? null;
  }

  /** Arrondi au centime */
  function arrondirCentimes(montant) {
    return Math.round(Number(montant) * 100) / 100;
  }

  /** Format euros */
  function formatEuros(montant) {
    return `${Number(montant).toFixed(2).replace('.', ',')} €`;
  }

  /** Estimation d'un séjour */
  function estimerSejour({ chats = 1, visites = 1, solidaire = false, periode = false, km = 0 } = {}) {
    const nombreVisites = Math.max(1, Math.trunc(Number(visites) || 1));
    const distance = Math.max(0, Number(km) || 0);

    if (nombreDeChats(chats) > MAX_CHATS_TARIF) {
      return { surDevis: true, chats: nombreDeChats(chats), visites: nombreVisites };
    }

    const base = tarifVisite(chats);
    const remiseSejour = nombreVisites >= SEUIL_SEJOUR_LONG ? REMISE_PAR_VISITE_EUR : 0;
    const cumulBloque = Boolean(solidaire && periode && remiseSejour > 0);
    const remiseSolidaire = solidaire && !cumulBloque ? REMISE_PAR_VISITE_EUR : 0;

    const tarifNet = base - remiseSejour - remiseSolidaire;
    const supplementKm = distance * 2 * FRAIS_KM_EUR * nombreVisites;
    const total = arrondirCentimes(tarifNet * nombreVisites + supplementKm);
    const acompte = arrondirCentimes(total * TAUX_ACOMPTE);

    return {
      surDevis: false,
      base,
      visites: nombreVisites,
      remiseSejour,
      remiseSolidaire,
      cumulBloque,
      tarifNet,
      supplementKm: arrondirCentimes(supplementKm),
      total,
      acompte,
      solde: arrondirCentimes(total - acompte),
    };
  }

  /** Jours d'une période */
  function joursDe({ startDate, endDate }) {
    const jours = [];
    for (let t = Date.parse(startDate); t <= Date.parse(endDate); t += JOUR_MS) {
      jours.push(new Date(t).toISOString().slice(5, 10));
    }
    return jours;
  }

  /** Estimation d'une garde */
  function estimerGarde({ chats = 1, segments = [], visitesParJour = 1, solidaire = false, km = 0 } = {}) {
    const parJour = Number(visitesParJour) === 2 ? 2 : 1;
    const morceaux = segments.map(joursDe);
    const jours = morceaux.flat();
    const visites = jours.length * parJour;

    if (!visites) {
      return null;
    }

    if (nombreDeChats(chats) > MAX_CHATS_TARIF) {
      return { surDevis: true, chats: nombreDeChats(chats), visites };
    }

    const base = tarifVisite(chats);
    let remises = 0;
    let visitesMajorees = 0;

    for (const morceau of morceaux) {
      const sejourLong = morceau.length * parJour >= SEUIL_SEJOUR_LONG;
      const droits = Number(sejourLong) + Number(Boolean(solidaire));

      for (const jour of morceau) {
        if (jour === JOUR_MAJORE) {
          visitesMajorees += parJour;
          continue;
        }
        const remiseUnique = jour >= FORTE_DEMANDE.debut && jour <= FORTE_DEMANDE.fin;
        remises += (remiseUnique ? Math.min(droits, 1) : droits) * parJour;
      }
    }

    const remise = remises * REMISE_PAR_VISITE_EUR;
    const majoration = arrondirCentimes(visitesMajorees * base * MAJORATION);
    const supplementKm = Math.max(0, Number(km) || 0) * 2 * FRAIS_KM_EUR * visites;
    const total = arrondirCentimes(base * visites - remise + majoration + supplementKm);
    const acompte = arrondirCentimes(total * TAUX_ACOMPTE);

    return {
      surDevis: false,
      base,
      visites,
      remise,
      visitesMajorees,
      majoration,
      supplementKm: arrondirCentimes(supplementKm),
      total,
      acompte,
      solde: arrondirCentimes(total - acompte),
    };
  }

  racine.MiaouTarifs = Object.freeze({
    FRAIS_KM_EUR,
    TAUX_ACOMPTE,
    TARIF_VISITE_EUR,
    TARIF_TRAITEMENT_EUR,
    MAX_CHATS_TARIF,
    SEUIL_SEJOUR_LONG,
    REMISE_PAR_VISITE_EUR,
    tarifVisite,
    arrondirCentimes,
    formatEuros,
    estimerSejour,
    estimerGarde,
  });
})(globalThis);
