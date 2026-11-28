/* Composition des paragraphes justifiés */
(function () {
  'use strict';
  var BLOCS = '.justifie :is(p, figcaption)';
  var ESPACE = /[ \t\n\r\f]/;
  var originaux = new WeakMap();

  /* Mots */
  function lire(el) {
    var unites = [], courante = null, noeud, m;
    var marche = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var motif = /[ \t\n\r\f]+|[^ \t\n\r\f]+/g;
    while ((noeud = marche.nextNode())) {
      motif.lastIndex = 0;
      while ((m = motif.exec(noeud.nodeValue))) {
        if (ESPACE.test(m[0].charAt(0))) {
          if (courante) courante.espaces.push({ n: noeud, a: m.index, b: m.index + m[0].length });
        } else {
          if (!courante || courante.espaces.length) {
            courante = { debut: { n: noeud, o: m.index }, signes: 0, insecables: 0, espaces: [] };
            unites.push(courante);
          }
          courante.fin = { n: noeud, o: m.index + m[0].length };
          courante.signes += m[0].length;
          courante.insecables += m[0].split('\u00a0').length - 1;
        }
      }
    }
    return unites;
  }

  function mesurer(unites) {
    var plage = document.createRange(), avant = null;
    unites.forEach(function (u) {
      plage.setStart(u.debut.n, u.debut.o);
      plage.setEnd(u.fin.n, u.fin.o);
      var r = plage.getBoundingClientRect();
      u.largeur = r.width;
      if (avant) avant.u.blanc = r.left - avant.droite;
      avant = { u: u, droite: r.right };
    });
  }

  /* Réglage de ligne */
  function regler(reste, lettres, encre, legende, etroit) {
    var serre = reste < 0;
    var parLettre = serre ? (etroit ? 0.4 : 0.22) : 0.45, parCorps = legende || (serre && !etroit) ? 0.014 : 0.025;
    var part = Math.abs(reste) / (lettres * parLettre + encre * parCorps);
    if (serre && part > 1) return null;
    if (serre) return { signe: -part * parLettre, corps: -part * parCorps, cout: 150 * part * part * part + 2 };
    var corps = Math.min(part, 1) * parCorps;
    return { signe: (reste - encre * corps) / lettres, corps: corps, cout: 100 * Math.pow(part, 5) + 1 };
  }

  function couper(u, largeur, legende) {
    var n = u.length, suite = new Array(n + 1), poidsFin = legende ? 3000 : 1200;
    suite[n] = { cout: 0 };
    for (var i = n - 1; i >= 0; i--) {
      var pris = 0, lettres = 0, encre = 0, choix = null;
      for (var j = i; j < n; j++) {
        pris += u[j].largeur + (j > i ? u[j - 1].blanc : 0);
        lettres += u[j].signes - u[j].insecables;
        encre += u[j].largeur - u[j].insecables * u[j].espace;
        var fin = j === n - 1, ligne = null;
        if (fin && pris <= largeur) {
          /* Dernière ligne remplie */
          var vide = i > 0 ? Math.max(0, 0.75 - pris / largeur) : 0;
          ligne = { signe: 0, corps: 0, cout: (i === j && i > 0 && !u[j].insecables ? 20000 : 0) + poidsFin * vide * vide };
        } else {
          ligne = regler(largeur - pris, Math.max(lettres - 1, 1), encre, legende, largeur < 420);
          if (ligne && fin) ligne.pleine = true;
          if (!ligne && !fin && j > i) break;
        }
        if (!ligne && j === i) ligne = { signe: 0, corps: 0, cout: 1e7 };
        if (!ligne) continue;
        var cout = ligne.cout + suite[j + 1].cout;
        if (!choix || cout < choix.cout) choix = { cout: cout, fin: j, signe: ligne.signe, corps: ligne.corps, pleine: ligne.pleine || !fin };
      }
      suite[i] = choix;
    }
    var lignes = [];
    for (var k = 0; k < n; k = suite[k].fin + 1) lignes.push({ debut: k, fin: suite[k].fin, signe: suite[k].signe, corps: suite[k].corps, pleine: suite[k].pleine });
    return lignes;
  }

  function habiller(el, ligne, u, espace) {
    ligne.cadres = [];
    var debut = u[ligne.debut].debut, fin = u[ligne.fin].fin, noeuds = [], noeud;
    var marche = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), dedans = false;
    while ((noeud = marche.nextNode())) {
      if (noeud === debut.n) dedans = true;
      if (dedans) noeuds.push(noeud);
      if (noeud === fin.n) break;
    }
    for (var i = noeuds.length - 1; i >= 0; i--) {
      var t = noeuds[i], a = t === debut.n ? debut.o : 0, b = t === fin.n ? fin.o : t.length;
      if (b < t.length) t.splitText(b);
      if (a > 0) t = t.splitText(a);
      var cadre = document.createElement('span');
      cadre.style.wordSpacing = (-ligne.corps * espace - ligne.signe).toFixed(3) + 'px';
      cadre.style.letterSpacing = ligne.signe.toFixed(3) + 'px';
      cadre.style.fontSize = (100 + 100 * ligne.corps).toFixed(2) + '%';
      t.parentNode.replaceChild(cadre, t);
      cadre.appendChild(t);
      ligne.cadres.unshift(cadre);
    }
  }

  /* Bord droit exact */
  function ajuster(ligne, bord) {
    var dernier = ligne.cadres[ligne.cadres.length - 1].getClientRects();
    var lettres = ligne.cadres.reduce(function (n, c) { return n + c.textContent.replace(/[ \u00a0]/g, '').length; }, 0) - 1;
    if (lettres < 1 || !dernier.length) return;
    var plus = (bord - dernier[dernier.length - 1].right + ligne.signe) / lettres;
    ligne.cadres.forEach(function (c) {
      c.style.letterSpacing = (ligne.signe + plus).toFixed(4) + 'px';
      c.style.wordSpacing = (parseFloat(c.style.wordSpacing) - plus).toFixed(4) + 'px';
    });
  }

  function composer(el) {
    if (originaux.has(el)) { el.innerHTML = originaux.get(el); el.removeAttribute('style'); }
    var style = getComputedStyle(el);
    if (style.textAlign !== 'justify' || !el.getClientRects().length) return;
    originaux.set(el, el.innerHTML);
    var largeur = el.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 0.6;
    el.style.whiteSpace = 'nowrap';
    el.style.textAlign = 'left';
    var u = lire(el);
    mesurer(u);
    var espace = u.length > 1 ? Math.min.apply(null, u.slice(0, -1).map(function (x) { return x.blanc; })) : 0;
    u.forEach(function (x) { x.espace = espace; });
    var lignes = couper(u, largeur, el.tagName === 'FIGCAPTION');
    if (lignes.length < 2 && !lignes[0].pleine) { el.removeAttribute('style'); return; }
    for (var k = lignes.length - 1; k >= 0; k--) {
      if (k < lignes.length - 1) {
        var blancs = u[lignes[k].fin].espaces;
        for (var s = blancs.length - 1; s >= 0; s--) {
          var apres = blancs[s].n.splitText(blancs[s].a);
          apres.deleteData(0, blancs[s].b - blancs[s].a);
          if (!s) apres.parentNode.insertBefore(document.createElement('br'), apres);
        }
      }
      habiller(el, lignes[k], u, espace);
    }
    var bord = el.getBoundingClientRect().right - parseFloat(style.paddingRight);
    lignes.filter(function (l) { return l.pleine; }).forEach(function (l) { ajuster(l, bord); });
  }

  function tout() { document.querySelectorAll(BLOCS).forEach(composer); }

  /* Mots composés entiers */
  function souder() {
    var marche = document.createTreeWalker(document.querySelector('.justifie'), NodeFilter.SHOW_TEXT), noeud, textes = [];
    while ((noeud = marche.nextNode())) textes.push(noeud);
    textes.forEach(function (t) {
      var parts = t.nodeValue.split(/(\S*[A-Za-zÀ-ÿœŒ]-[A-Za-zÀ-ÿœŒ]\S*)/);
      if (parts.length < 2) return;
      var morceaux = document.createDocumentFragment();
      parts.forEach(function (texte, i) {
        var m = i % 2 ? document.createElement('span') : document.createTextNode(texte);
        if (i % 2) { m.className = 'insecable'; m.textContent = texte; }
        morceaux.appendChild(m);
      });
      t.parentNode.replaceChild(morceaux, t);
    });
  }

  var attente, largeurVue = 0;
  window.addEventListener('resize', function () {
    clearTimeout(attente);
    attente = setTimeout(function () {
      if (window.innerWidth === largeurVue) return;
      largeurVue = window.innerWidth;
      tout();
    }, 120);
  });
  document.fonts.ready.then(function () { largeurVue = window.innerWidth; souder(); tout(); });
})();
