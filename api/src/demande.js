import { SERVICES, SERVICE_LIBELLES, adresseComplete, formatDateFr } from "../../shared/booking-utils.js";

export const TEXTE_NOTION_MAX = 2000;

const OBJETS = Object.freeze({
  garde: "garde",
  visite: "visite traitement",
  bilan: "bilan comportemental",
});

export function serviceRefuse(valeur) {
  return valeur !== undefined && valeur !== null && valeur !== "" && !SERVICES.includes(valeur);
}

// Champs propres au service
export function champsDuService(demande) {
  const { service } = demande;
  const horsGarde = { dateDebut: "", dateFin: "", frequence: "", autreFrequence: "", solidaire: false, observations: "" };

  return {
    ...demande,
    ...(service === "garde" ? { urgent: false } : horsGarde),
    ...(service === "bilan" ? { nombreChats: 0 } : {}),
    ...(service === "visite" ? {} : { traitement: "", creneaux: "" }),
    ...(service === "bilan" ? {} : { preoccupation: "" }),
  };
}

export function detailsDemande({ traitement, creneaux, preoccupation }) {
  return [
    traitement && `Traitement : ${traitement}`,
    creneaux && `Jours et heures : ${creneaux}`,
    preoccupation && `Préoccupation : ${preoccupation}`,
  ].filter(Boolean).join("\n\n");
}

export function couper(texte, max) {
  if (texte.length <= max) {
    return texte;
  }
  return `${texte.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

function frequenceLisible({ frequence, frequence_autre: autre }) {
  return frequence === "autre" ? `Autre besoin à préciser${autre ? ` : ${autre}` : ""}` : frequence;
}

function periode({ date_debut: debut, date_fin: fin }) {
  return debut && fin ? `du ${formatDateFr(debut)} au ${formatDateFr(fin)}` : "";
}

function recueLe(demande) {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Europe/Paris",
  }).format(new Date(`${String(demande.submitted_at).replace(" ", "T")}Z`));
}

function texteNotion(demande, adresse, date) {
  const corps = [
    (adresse || !demande.deja_client) && `Adresse : ${adresse || "non renseignée"}`,
    demande.frequence && `Fréquence demandée : ${frequenceLisible(demande)}`,
    demande.solidaire && "Famille d'accueil ou adoptant : justificatif à recevoir",
    demande.observations && `Observations : ${demande.observations}`,
    demande.details,
  ].filter(Boolean).join("\n\n");
  const pied = `\n\nDemande reçue le : ${date}`;

  return `${couper(corps, TEXTE_NOTION_MAX - pied.length)}${pied}`;
}

function objetEmail(demande) {
  const dates = periode(demande).replace(/^du /, "");

  return [
    demande.urgent ? "URGENT" : "",
    `Nouvelle demande de ${OBJETS[demande.service]}`,
    `${demande.prenom} ${demande.nom}`,
    dates,
  ].filter(Boolean).join(" – ");
}

const numeroAppel = (telephone) => telephone.replace(/[^0-9+]/g, "");

// Carte de l'e-mail
const echapper = (valeur) => String(valeur)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const SERIF = "font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;";

function ligne(libelle, valeur) {
  return `<tr><td width="96" class="m-lib" valign="top" style="padding:3px 12px 3px 0;font-size:14px;line-height:22px;color:#7A6B5E;">${libelle}</td><td valign="top" style="padding:3px 0;font-size:15px;line-height:22px;font-weight:bold;color:#1E1812;word-break:break-word;">${valeur}</td></tr>`;
}

function tableau(lignes, table, cellule) {
  if (!lignes.length) {
    return "";
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="${table}"><tr><td class="m-boite" style="${cellule}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${lignes.join("")}</table></td></tr></table>`;
}

function lignesDemande(demande) {
  const adresse = demande.adresse || (demande.service === "garde" && !demande.deja_client ? "Non renseignée" : "");

  return [
    demande.deja_client && ligne("Client", "Déjà client"),
    demande.commune && ligne("Commune", echapper(demande.commune)),
    adresse && ligne("Adresse", echapper(adresse)),
    demande.nombre_chats > 0 && ligne("Chats", Number(demande.nombre_chats)),
    demande.frequence && ligne("Visites", echapper(frequenceLisible(demande))),
    demande.solidaire && ligne("Remise", "Famille d’accueil ou adoptant, justificatif à recevoir"),
  ].filter(Boolean);
}

function lignesContact(demande) {
  const lien = "color:#1E1812;text-decoration:none;";

  return [
    demande.telephone && ligne("Téléphone", `<a href="tel:${numeroAppel(demande.telephone)}" style="${lien}">${echapper(demande.telephone)}</a>`),
    (demande.whatsapp || !demande.deja_client) && ligne("WhatsApp", echapper(demande.whatsapp || "Non renseigné")),
    demande.email && ligne("E-mail", `<a href="mailto:${echapper(demande.email)}" style="${lien}">${echapper(demande.email)}</a>`),
  ].filter(Boolean);
}

function boutons(demande) {
  const commun = "display:inline-block;border-radius:999px;font-size:15px;line-height:20px;font-weight:bold;text-decoration:none;white-space:nowrap;";
  const sujet = encodeURIComponent(`Votre demande de ${OBJETS[demande.service]} Miaoucratie`);
  const liste = [
    demande.telephone && `<a href="tel:${numeroAppel(demande.telephone)}" style="${commun}margin:0 10px 10px 0;padding:12px 22px;background-color:#A8472A;color:#FFFFFF;">Appeler ${echapper(demande.prenom)}</a>`,
    demande.email && `<a href="mailto:${echapper(demande.email)}?subject=${sujet}" style="${commun}margin:0 0 10px 0;padding:10px 20px;border:2px solid #A8472A;color:#A8472A;">Répondre par e-mail</a>`,
  ].filter(Boolean);

  return liste.length ? `<p style="margin:24px 0 0 0;font-size:0;line-height:0;">${liste.join("")}</p>` : "";
}

function carteEmail(demande) {
  const garde = demande.service === "garde";
  const dates = periode(demande);
  const message = garde ? demande.observations || "Aucun message" : demande.details;

  return [
    `<p class="m-sur" style="margin:0 0 6px 0;font-size:12px;line-height:18px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;color:#A8472A;">${demande.urgent ? "Urgent · " : ""}Nouvelle demande de ${OBJETS[demande.service]}</p>`,
    `<h1 style="margin:0 0 ${dates ? "4px" : "24px"} 0;${SERIF}font-size:34px;line-height:40px;font-weight:bold;color:#1E1812;">${echapper(demande.prenom)} ${echapper(demande.nom)}</h1>`,
    dates && `<p class="m-dates" style="margin:0 0 24px 0;${SERIF}font-size:22px;line-height:30px;font-style:italic;color:#A8472A;">${dates}</p>`,
    tableau(lignesDemande(demande), "background-color:#FBF7F0;border-radius:12px;", "padding:12px 16px;"),
    `<p style="margin:24px 0 6px 0;font-size:12px;line-height:18px;color:#7A6B5E;">${garde ? "Son message" : "Sa demande"}</p>`,
    `<p style="margin:0;padding:2px 0 2px 14px;border-left:3px solid #F2CDB0;font-size:16px;line-height:24px;color:#4A3728;">${echapper(message).replace(/\n/g, "<br>")}</p>`,
    tableau(lignesContact(demande), "margin-top:24px;border-top:1px solid #F0E8DA;", "padding:16px 16px 0 16px;"),
    boutons(demande),
  ].filter(Boolean).join("\n");
}

export function messageRelais(demande) {
  const adresse = adresseComplete({
    adresse: demande.adresse,
    commune: demande.commune,
    communeCodePostal: demande.commune_code_postal,
  });
  const date = recueLe(demande);

  return {
    nom: demande.nom,
    prenom: demande.prenom,
    email: demande.email,
    telephone: demande.telephone,
    whatsapp: demande.whatsapp || "Non renseigné",
    commune: demande.commune,
    commune_code_postal: demande.commune_code_postal || "",
    nombre_chats: demande.nombre_chats > 0 ? Number(demande.nombre_chats) : "",
    date_debut: demande.date_debut,
    date_fin: demande.date_fin,
    frequence: frequenceLisible(demande),
    observations: demande.observations || "",
    submitted_at: date,
    reservation_id: demande.id,
    adresse: demande.adresse || "",
    adresse_complete: adresse,
    service: demande.service,
    service_libelle: SERVICE_LIBELLES[demande.service],
    deja_client: Boolean(demande.deja_client),
    urgent: Boolean(demande.urgent),
    solidaire: Boolean(demande.solidaire),
    details: demande.details,
    brief: texteNotion(demande, adresse, date),
    objet: objetEmail(demande),
    resume: [`${demande.prenom} ${demande.nom}`, demande.commune, periode(demande)].filter(Boolean).join(", "),
    carte: carteEmail(demande),
  };
}
