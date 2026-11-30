# Rapport de la nuit design

Spec suivie : `design/DESIGN_NIGHT.md` (elle prime sur la section 9 de KALIMA_SPEC.md).
Un commit par tâche, tous poussés sur `main`.

## Fait

| Tâche | Commit | Contenu |
|---|---|---|
| D1 | c64aba7 | Tokens night et bleu, Inter auto-hébergée, anciennes polices retirées |
| D2 | 877b82c | Logo B3 en ligne, favicon, icônes PWA, couleurs du manifest |
| D3 | c2028e1 | Shell avec barre latérale claire repliable (cours, récents, New chat, recherche, état de l'appareil) |
| D4 + D5 | c6b0774 | Espace de travail (Assignment / Revision, bouton Board, fil, puces, composer avec la règle du micro) et tableau (Type / Pen / Eraser, Pen, menu Pace, papiers, Next line / Show all) |
| D6 | b1eee20 | Figures (modèle, rendu SVG trait par trait, champ du schéma, règles de fuite sur les étiquettes) et classe démo Geometry GEO305 (Mrs. Sow, Pythagore) |
| D7 | a5346d5 | Tiroir d'écriture : poignée, saisie avec embellisseur math, pad manuscrit, Clear, Add to board, vérification de l'écriture |
| D8 | 5f27f5c | Page de cours `/learn/:classId` |
| D9 | 9e0b883 | Landing, les 13 sections, avec `/demo` qui ouvre directement l'exercice DEMO42 |
| D10 | a62e211 | Pages enseignant restylées, aucune fonction changée |
| D11 | 000a3d3 | Responsive 1100 / 760 px, Escape, prefers-reduced-motion |
| D12 | 8e3e04b | Captures et sélecteurs e2e mis à jour, correctif du stylo |
| D13 | (déploiement) | Build de production, jeton de debug absent du bundle, hébergement déployé |

L'addendum est respecté : le moteur d'écriture existant est gardé et seulement restylé (Web Animations, 9 cps ±20 %, pauses, Calm / Normal / Quick, un clic ou Entrée termine, le stylo suit le trait). Ses réglages sont dans la barre du tableau, la grille reste à 19 / 38 px, et les lignes longues passent à la règle suivante sans réduire la police (test unitaire `wrap.test.ts` avec une note longue).

Vérifications : tsc, eslint, 112 tests unitaires et `npm run contrast` passent.

## Captures à regarder (`docs/screenshots/`)

- `workspace-assignment-1440x900.png`, `workspace-revision-pythagoras-1440x900.png`, `workspace-handwriting-tray-1440x900.png`, `workspace-collapsed-1440x900.png`
- `course-page-1440x900.png`, `landing-full-1440x900.png`, `teacher-home-1440x900.png`
- Mêmes écrans en `1024x768` et `390x844` : `workspace-*`, `course-page-*`, `landing-*`
- Tableau : `sheet-lined`, `sheet-grid`, `sheet-plain`, `sheet-writing`, `sheet-feedback-grid` (1440x900)

Certaines anciennes captures (`home-*`, `join-*`, `session-*`, `devui-*`) datent d'avant la refonte : elles ne sont mises à jour que par leurs specs e2e.

## Écarts avec les maquettes, et pourquoi

- `--ink-3` est un peu plus foncé (#667281 au lieu de #6B7785) pour passer AA sur `--surface-2`. Le bouton pilule bleu (blanc sur #1877F2, 4,23:1) n'est AA que pour le gros texte, ce qui est le cas de ses usages.
- Les anciens noms de variables CSS (ember, sage, paper...) sont des alias vers la nouvelle palette, pour ne pas réécrire tout le CSS existant.
- L'élève est anonyme : le bas de la barre latérale affiche « Student / On this computer » et l'état de l'appareil, qui ouvre le panneau appareil (il n'est plus dans une barre du haut).
- Assignment | Revision bascule entre le devoir et le cours de la même classe. En Revision, le composer garde « Show me on paper » et « Quiz » à la place de Check / Hint.
- Le compteur de confidentialité devient un bouton bouclier dans l'en-tête ; il dit « Nothing » et jamais « 0 bytes ». Finish session est une icône drapeau dans l'en-tête.
- Le bouton Plain text est dans le pied du tableau (pas de place dans la barre). Pace est un petit bouton icône avec un menu, caché en Plain text et en mouvement réduit.
- La gomme efface aussi les lignes de l'élève sur le tableau. Une marque « circle » entoure la note (« sign? ») comme dans la maquette.
- Les tableaux écrits par l'enseignant dans le pack (classe Geometry) s'affichent avec une puce « From the course » : la figure s'affiche même sans modèle.
- Écriture manuscrite : en mode cloud, chaque ligne est lue par une transcription photo (comptée dans le panneau confidentialité). En Strict ou hors ligne, Kalima demande « Type what you wrote so Kalima can check it ». Une ligne manuscrite compte comme un premier essai pour débloquer les indices.
- Page de cours : les « Course documents » sont les packs de l'enseignant (tuiles NOTES et SHEET). Les packs n'ont pas de fichiers PDF ni de tailles, donc je n'en invente pas.
- Landing : « Log in » mène à `/teach`. Le lien GitHub du pied de page pointe vers le dépôt. Les cartes de recherche s'ouvrent au survol, au focus clavier, au toucher, et au milieu de l'écran sur les appareils tactiles.
- Sous 1100 px, le tableau passe par-dessus le fil avec un voile (Escape ou un clic sur le voile le ferme) au lieu de l'écraser.

## Ce qui reste

1. **Specs e2e cloud bloquées par le quota.** Après les captures et les tests de la nuit, le cloud Gemini répond 429 (« The cloud is busy right now ») à chaque appel, même plusieurs minutes plus tard. C'est sans doute le quota journalier du palier gratuit. Bloquées pour cette seule raison : `dev-ai`, `teacher` (2 tests), `redteam`, `tutor-cloud`, et 2 des 3 tests de `session` (le premier « Check my work » de `session` est passé avant la coupure). J'ai vérifié que leurs sélecteurs existent tous dans le code. À relancer quand le quota revient, un fichier à la fois : `npx playwright test tests/e2e/<nom>.spec.ts`.
2. **`sheet-gap.spec.ts` échoue à cause du modèle, pas de la refonte.** Le modèle cloud voit sur l'échantillon « Missing step » une erreur de distribution à la ligne 2 au lieu d'une étape sautée, de façon stable (3 essais). J'ai vérifié que le travail envoyé est exact (`1: 2(x − 4) = 3x − 11`, `2: −x − 8 = −11`) et que retirer mes ajouts au prompt (règle des figures) ne change rien. Le test n'est ni modifié ni supprimé. Piste : renforcer la consigne MISSING STEP du prompt `check`.
3. **Passent :** `data`, `device`, `photo`, `sheet-paper` (3 tests), `offline` (sur la preview de production), le test « revision flow » de `session`.
4. La classe GEO305 vient du code (démos embarquées), comme DEMO42 et ALGO24. `scripts/seed.mjs` la connaît, mais je n'ai pas relancé `npm run seed` (aucun changement de console ou de Firestore cette nuit).

## Version hébergée

URL : https://kalima-13fde.web.app

- Le build de production ne contient pas le jeton de debug App Check : la valeur de `.env` est absente de `dist/`, et seul le SDK Firebase y lit le nom de la variable.
- Vérification automatique : la landing s'affiche, « Try the student demo » ouvre directement l'exercice Algebra en Assignment, la classe GEO305 dessine le triangle, et il n'y a aucune erreur JavaScript.
- **Le chemin cloud hébergé doit être vérifié à la main.** Comme hier, App Check refuse les requêtes dans Chrome automatisé (« The cloud refused this request (App Check) »), donc `hosted.spec.ts` échoue à cause de reCAPTCHA. À faire : fenêtre privée de Chrome, https://kalima-13fde.web.app, Try the student demo (ou code DEMO42), Linear equations, demander « how do I start? », et vérifier qu'une réponse arrive avec la puce Cloud.

# Passe du matin

Spec suivie : `KALIMA_PROMPT_FINAL_MATIN.md` (avec ses deux ajouts du M5). Un commit par tâche, tsc, eslint et tests unitaires avant chaque commit, push après chaque commit. Les specs e2e cloud n'ont pas été lancées (quota Gemini réservé à la vidéo et au jury).

## Fait

| Tâche | Commit | Contenu |
|---|---|---|
| M1 | 5df29ca | Hero : hors ligne et sur l'appareil, pastille Wi-Fi off, formules de toutes les matières en fond |
| M2 | 8859199 | Animations d'entrée, apparition au défilement, nombres qui comptent, nav collante, fondu entre les pages de l'app |
| M3 | 9140354 | Recherche : le problème puis la promesse (carte MIT 83 %, étiquettes, ligne Gerlich, bandeau promesse, slogan du pied de page) |
| M4 | e79731f | Matières : Geometry par défaut, dessinée par le moteur du tableau ; onglets Physics et Algebra nouveaux |
| M5 | 4c61328 | Pied de page, FAQ hors ligne, infobulles, vocabulaire du tuteur filtré, service worker qui prend la main |
| Addendum | c93d38c | Aucun code dans le parcours démo (`/demo/geometry`, `/demo/teacher`) |
| M6 | 0657f84 | Mots produit jamais traduits par le navigateur |
| M7 | (déploiement) | Build vérifié, jeton absent ; déploiement non fait, voir « Ce qui reste » |
| M8 | cad4a8a | Landing sur téléphone |
| M9 | ca14fa7 | App sur téléphone, test Playwright de débordement |
| M10 | fa8f273 | Captures 390 x 844 de chaque page |
| M11 | a8d27d7 | Installer l'app (bouton, manifest, zones sûres) |
| M12 | efbf152 | Thème sombre |
| M13 | (ce commit) | Build final, rapport |

Vérifications à chaque commit : tsc, eslint, tests unitaires (123, contre 112 hier soir). `npm run contrast` passe dans les deux thèmes. `tests/e2e/phone.spec.ts` passe (390 et 360 px). Aucune spec e2e cloud lancée.

## Décisions

- M1. Dix formules autour du hero : quatre de chimie (CH₃–CH₂–OH, éthanol développé en SVG, benzène en SVG, photosynthèse), trois de physique (F = m·a, E = mc², PV = nRT), deux d'université (∫₀¹ x² dx, la limite de sin x / x) et P(A∩B). Aucune d'algèbre, et v = d / t n'y est pas : l'onglet Physics l'écrit déjà plus bas, et la spec demande 8 à 10 éléments.
- M1. Les formules sont placées par rapport à la colonne de texte (`right: calc(100% + n)`), pas par rapport à l'écran : elles ne peuvent pas passer derrière le texte, quelle que soit la largeur. Entre 1100 et 1320 px, les plus longues et celles à côté du cadre produit sont cachées (elles seraient coupées par le bord). Sous 1100 px, il en reste quatre, petites, dans les coins du hero.
- M1. Le badge a une version courte sur téléphone (« Maths, physics, chemistry · Works offline ») pour tenir sur une ligne.
- M2. Un seul module `src/ui/reveal.tsx` (aucune bibliothèque) : `useReveal` (IntersectionObserver, seuil 0,15, une seule fois), `CountUp` (900 ms, la valeur finale est lue par les lecteurs d'écran) et `useRouteFade` (220 ms, montée de 6 px, Web Animations sur la zone principale du shell). L'animation d'apparition ne remplit que vers l'arrière (`backwards`) : une fois finie, la carte retrouve ses propres styles (survol, assombrissement des autres cartes).
- M2. La nav sort du bloc hero et devient `sticky` (72 px, posée sur la grille par une marge négative). `.lp` passe de `overflow-x: hidden` à `overflow-x: clip`, sinon le sticky ne fonctionne pas. Le tableau du cadre produit commence à écrire 1,1 s après le chargement, quand le cadre est monté.
- M3. La carte 0.98 garde ses deux sources (Mayer et Rey et al., 2019) comme deux liens. Le titre de la section est coupé en deux phrases sur deux lignes (42 px) : en un bloc il prenait trois lignes. Les étiquettes des cartes ont une hauteur minimale de trois lignes pour que les nombres restent alignés.
- M4. Le triangle de l'onglet Geometry est maintenant dessiné par `FigureView`, le moteur du tableau de l'app (exporté de `Sheet.tsx`), avec les données du triangle de la classe GEO305 lues dans `geometry.json` : mêmes traits bleus, même angle droit, mêmes étiquettes. Le tableau des matières passe aux règles de 38 px de l'app pour que le dessin (4 règles, 152 px) tombe sur les lignes. L'écriture ne commence qu'une fois la section visible (avant, elle était finie avant qu'on y arrive). Le dernier ² de c² était coupé par le `clip-path` final : il finit maintenant un peu hors de la boîte. Capture : `docs/screenshots/landing-subjects-geometry-1440x900.png` (scénario ajouté à `scripts/design-shots.mjs`).
- M5. Infobulles visibles : un attribut `data-tip` stylé dans `base.css` (pseudo-élément `::before`, au survol et au focus clavier, après 250 ms), utilisé pour Pace, le bouclier et le drapeau. Le `title` natif est retiré de ces trois boutons pour ne pas avoir deux bulles.
- M5. Vocabulaire du tuteur : les deux prompts (appareil et cloud) demandent « your teacher's notes » ou « the course ». Sur l'appareil, la consigne est fusionnée avec la règle « Use only the EXTRACTS » : le prompt de Nano est limité à 6 règles (test existant). Le filtre `src/domain/wording.ts` est appliqué à toute réponse dans `askTutor` (message, titre et lignes du tableau, notes des marques). Il réécrit aussi « the pack », « the context », « the sources », retire `sourceIndex` et les numéros de citation « [2] », et accorde le verbe (« The extract suggests » devient « Your teacher's notes suggest »). Tests : `wording.test.ts` et un test du pipeline dans `tutor.test.ts`.
- M5. Service worker : `skipWaiting`, `clientsClaim` et `cleanupOutdatedCaches` dans Workbox, et l'enregistrement passe par `registerSW({ immediate: true })` dans `main.tsx` (au lieu du script injecté) : en mode autoUpdate, la page se recharge une fois quand le nouveau worker prend la main. `firebase.json` sert aussi le HTML et le manifest en `no-cache`.
- Addendum « aucun code dans le parcours démo ». Nouvelles routes : `/demo/geometry` (rejoint GEO305 et ouvre son devoir, le triangle se dessine tout de suite) et `/demo/teacher` (hors du shell, ouvre directement le tableau de bord de la classe démo enseignant, en la créant à la première visite). « I'm a teacher », « Open the teacher demo », « Test my tutor » et « Teachers » du pied de page y mènent ; `/teach?demo=1` et « Open the demo class » redirigent aussi vers `/demo/teacher`. Le CTA final dit « No account, no code. Open the demo and start. ». Sous les tableaux des matières : « Try the student demo » et « Try Geometry ».
- Addendum. Les codes ne restent visibles que sur la page Join. Ailleurs : retirés de la bannière de la page de cours et de la bannière de la classe démo enseignant. La classe démo enseignant n'affiche pas sa tuile de code et la barre latérale dit « Demo class ». Les vraies classes d'un enseignant gardent leur code : c'est ce qu'il donne à ses élèves. Les specs e2e `teacher` et `redteam` attendent maintenant le bouton Test my tutor au lieu du code (non relancées : elles appellent le cloud).
- M6. `src/ui/Term.tsx` : `<Term>` (un `<span translate="no">`), `terms(texte)` qui entoure chaque terme de la liste dans une chaîne, et `withTerms(jsx)` qui fait de même dans un arbre JSX. La landing passe ses rendus par `withTerms`, donc tout son texte est couvert sans balisage à la main. « Cloud » n'est protégé qu'avec la majuscule (la puce) : « the cloud » dans une phrase peut être traduit. Dans l'app : puces On device / Cloud, Assignment / Revision, Next line / Show all, Test my tutor, le mot Kalima du logo, l'état de l'appareil. `translate="no"` aussi sur la feuille du tableau, les tableaux manuscrits de la landing, les blocs de code des énoncés, les codes de classe et les boutons de code de la page Join. Test : `Term.test.tsx`.
- M8. Le h1 garde 40 px sur téléphone : « Written step by step. » ne tient pas sur une ligne à 390 px, donc chaque phrase est un bloc avec `text-wrap: balance` (« Written step / by step. » au lieu d'un « step. » seul). « Built with » devient une grille 2 x 2 de petits libellés gris. La nav de téléphone fait 60 px ; son menu ouvre une feuille sous la nav (liens des sections et Log in, Échap ou un tap à côté la ferme). Sur téléphone, le dégradé de la section recherche commence plus bas (les cartes empilées la rendent haute) et la ligne Gerlich a un fond blanc pour rester lisible. La page passe de 9 390 à environ 8 400 px à 390 px de large.
- M8. Les spans `translate="no"` sont des éléments : dans les listes en flex, ils prenaient l'écart du flex (« with the   Wi-Fi off ») et les sélecteurs `span` descendants les stylaient (« Kalima » en bleu). Le texte des listes est maintenant dans un span et ces sélecteurs ciblent des enfants directs ou une classe.
- M9. Sous 760 px, le shell affiche une vraie barre du haut (56 px, blanche, bordure basse) : bouton menu (le tiroir), titre de la page, actions de la page. Les pages y mettent leur titre et leurs actions par `<PageBar>` (un portail, rien n'est rendu sur grand écran). Le bouton flottant n'existe plus sur téléphone. L'espace de travail garde son propre en-tête, qui joue déjà ce rôle. Le fondu de route s'applique maintenant à la zone de page (`.shell__page`), plus à la barre.
- M9. Composer sur téléphone : +, More, micro, envoyer sur une ligne. More ouvre un petit menu au-dessus avec Check my work et Hint (ou Show me on paper et Quiz en Revision) ; les mêmes actions, avec les mêmes conditions, alimentent les boutons larges et le menu. Le tableau en plein écran a un bouton « Close » bien visible sur la première ligne de sa barre (Pen, Pace et papiers passent sur la deuxième).
- M9. Aussi corrigé en vérifiant : les onglets de la classe enseignant défilaient hors de l'écran (ils défilent maintenant dans leur rangée) et les lignes de pack étaient écrasées (texte au-dessus, boutons dessous). Test Playwright `tests/e2e/phone.spec.ts` : chaque route à 390 et 360 px, aucun élément plus large que l'écran hors des rangées défilantes, `scrollWidth === clientWidth`, plus le tableau ouvert. Les appels au cloud Gemini y sont bloqués.
- M10. Captures 390 x 844 de chaque page dans `docs/screenshots/` (`join`, `course-page`, `workspace-assignment`, `workspace-board`, `workspace-revision-pythagoras`, `workspace-handwriting-tray`, `teacher-home`, `teacher-class`, `landing-full`, `landing-subjects-geometry`), toutes regardées. `scripts/design-shots.mjs` simule un téléphone tactile sous 760 px, bloque le cloud Gemini, et fait défiler la landing avant la capture pleine page (les sections apparaissent au défilement). En les regardant : « Show all » passait à la ligne dans le pied du tableau (le libellé « Kalima's lines » est caché sur téléphone) et la carte de la classe démo montrait encore son code sur la page enseignant (elle affiche « Demo »).
- M11. `src/ui/install.tsx` : `main.tsx` capte `beforeinstallprompt` avant le rendu de React (l'événement n'arrive qu'une fois, tôt) et le garde ; « Install app » appelle `prompt()`. Le bouton n'apparaît que si l'événement est là, et jamais dans l'app installée (`display-mode: standalone`) ni après `appinstalled`. Il est dans la nav de la landing (dans la feuille du menu sur téléphone, faute de place dans la barre) et dans le pied de la barre latérale. Vérifié avec un `beforeinstallprompt` simulé : Chrome automatisé ne le déclenche pas.
- M11. Manifest : `id`, `scope`, description, `categories`, deux captures de l'espace de travail (`public/screenshots/workspace-wide.png` 1440 x 900, `workspace-narrow.png` 390 x 844, exclues du précache) et deux raccourcis (Join a class, Teacher). Zones sûres : `viewport-fit=cover`, et en mode standalone le shell et la landing laissent la place de l'encoche et de la barre du bas (`env(safe-area-inset-*)`, regroupé dans `base.css`).
- M12. Thème sombre : `:root[data-theme='dark']` dans `tokens.css` avec les valeurs de la spec. Un script en ligne dans `index.html` pose `data-theme` sur `<html>` avant React (pas de flash) : le choix gardé dans `localStorage` (`kalima.theme`), sinon le système. `src/ui/theme.tsx` suit le système tant qu'aucun choix n'est fait ; le bouton soleil / lune est dans la nav de la landing (dans la feuille du menu sur téléphone) et dans le pied de la barre latérale. La meta `theme-color` suit aussi.
- M12. Pour que le thème change en un seul endroit, les couleurs écrites en dur sont devenues des jetons (`--line-card`, `--line-panel`, `--paper-bg`, `--surface-card`, `--hero-bg`, `--hero-grid`, `--glass`, `--science-grad`, `--doodle`, `--chart-1..3`, `--pen-ink`, `--logo-board`, bordures d'état...). Le bleu nuit avait trois rôles, séparés en trois jetons : `--heading` (titres, encre claire en sombre), `--fill-dark` / `--on-fill-dark` (boutons et pastilles foncés, qui s'inversent en sombre, sinon ils disparaissaient sur le fond) et `--banner` (les bandeaux restent nuit, avec une bordure de 1 px #1F2E45).
- M12. Écart avec la spec : en sombre, le texte blanc sur le bleu #4D9BFF n'a que 2,9:1 (échec AA même pour le gros texte). Les boutons bleus utilisent `--on-blue`, blanc en clair et nuit (#0A1628) en sombre (6,2:1).
- M12. Tableau en ardoise : papier #0F1B2D, règles et grille à 8 % et 6 % de blanc, encre élève #E7EDF5, encre et marques du tuteur #6AAEFF (les traits, marques et étiquettes du tableau utilisent `--tutor-ink`), stylo clair. Le logo prend la variante sur fond nuit. Les couleurs SVG passent par `style` et non par les attributs, pour que `var()` soit bien résolu.
- M12. `npm run contrast` lit les deux blocs de `tokens.css`, mélange les jetons translucides sur la surface du thème, et vérifie 25 paires dans chaque thème : tout passe AA. Captures sombres (regardées) : `landing-full-dark`, `workspace-revision-pythagoras-dark`, `teacher-home-dark`, `teacher-class-dark`, en 1440 x 900 et 390 x 844.

## Ce qui reste

1. **Les deux déploiements (M7 après le groupe A, M10 après le groupe B) et celui de M13 n'ont pas été faits.** La commande `npx firebase-tools deploy --only hosting` a été refusée par le contrôle des permissions de Claude Code (action vers l'extérieur). Tout le reste est prêt : le build de production est à jour, le jeton de debug App Check est absent de `dist/`, et tout est poussé sur `main`. À lancer à la main dans `C:\dev\kalima` : `npm run build` puis `npx firebase-tools deploy --only hosting`.
2. **Après le déploiement, vérifier `/demo` sur un profil neuf** (fenêtre privée) sur https://kalima-13fde.web.app. En local, sur le build de production servi par `vite preview` et un profil neuf : `/demo` et `/demo/geometry` ouvrent directement l'exercice, le service worker prend la main, rien ne dit « This page doesn't exist ». Le site hébergé encore en ligne est l'ancien build : la prise de main du nouveau service worker ne jouera qu'à partir de ce déploiement.
3. Le bouton « Install app » a été vérifié avec un `beforeinstallprompt` simulé (Chrome automatisé ne le déclenche pas). À regarder une fois sur le site hébergé, dans Chrome, sur ordinateur et sur téléphone : la boîte d'installation doit montrer les deux captures.
4. Comme hier, les specs e2e cloud (`dev-ai`, `teacher`, `redteam`, `tutor-cloud`, `session`, `sheet-gap`, `hosted`) n'ont pas été relancées, pour garder le quota Gemini. Les sélecteurs de `teacher` et `redteam` ont été mis à jour (la classe démo n'affiche plus de code).
5. Le thème sombre n'est pas appliqué aux pages de développement cachées (`/dev/ui`, `/dev/ai`, `/lab/photo`), qui gardent leur ancienne barre du haut.

## Journée Notebook

Site hébergé : https://kalima-13fde.web.app (démo : /demo). **Le déploiement est en attente** : les permissions de Claude Code refusent `npx firebase-tools deploy --only hosting`, comme ce matin. Tout est commité et poussé sur main ; le build passe et le jeton App Check de debug n'est pas dans dist/. À lancer à la main depuis C:\dev\kalima : `npm run build && npx firebase-tools deploy --only hosting`. Les 14 commits du matin et ceux de la journée partiront ensemble.

### Fait (un commit par tâche, tsc + eslint + 159 tests unitaires avant chaque commit)

**P1**
- N0. Build vérifié, jeton absent de dist/, déploiement en attente (voir plus haut).
- N1. Un seul tableau. La feuille est la surface d'écriture : une couche d'encre SVG (traits vectoriels) couvre tout le papier ligné, on écrit partout, y compris à côté des lignes du tuteur. Les lignes tapées et celles de Kalima se posent sur la première règle libre sous ce qui est déjà écrit. Barre fine « Type a line » en bas (prettifier conservé), plus de poignée ni de zone séparée. La page s'allonge de 10 règles à la fois. Les traits sont enregistrés par page dans la session Dexie (points, couleur, épaisseur, outil, heure). « Check my work » regroupe les traits par bande de règle : chaque bande est lue en cloud (photo de la bande) ou tapée par l'élève sous la ligne en Strict et hors ligne. Animation d'écriture, icône du stylo, Next line, Show all, figures, papier et rythme inchangés.
- N2. Poignées entre barre latérale, chat et tableau : zone de 6 px, trait de 2 px au survol, col-resize, role="separator", flèches de 24 px, double-clic pour réinitialiser. Limites respectées (barre 220 à 360 px, chat 380 px minimum, tableau 360 px à 70 %), tailles en localStorage. Téléphone inchangé.
- N3. Menu de compte comme Claude : nom, rôle et état de l'appareil, Settings (apparence, papier par défaut, rythme, stylo, langue du tuteur, remise à zéro avec confirmation), thème clair / sombre / système, raccourcis (aussi avec « ? »), Install app, page /help, About (version, Apache-2.0, GitHub, Built with Firebase AI Logic), Leave this demo. Flèches, Échap, retour du focus au bouton.
- N4. Démo vivante, sans appel cloud : cinq cours (Algebra 1, Geometry, Physics avec Mr. Faye, Intro to Algorithms, Chemistry avec Mrs. Ba ; packs Physics et Chemistry écrits à la main, indices sans corrigé), sept chats passés sur la semaine, en Assignment et en Revision, chacun ouvert sur une page déjà écrite (lignes tapées, écriture manuscrite tracée par une petite police à un trait, surligneur, lignes bleues du tuteur, marques de correction). Le chat courant (Linear equations) garde son premier message.

**P2**
- N5. Onglets du cahier : une page par exercice, « + » pour une page ou la page Draft, renommer (double-clic, F2 ou menu), supprimer avec confirmation, glisser ou Alt + flèches pour réordonner, papier et contenu propres à chaque page, le tuteur écrit sur l'onglet de son exercice. Défilement horizontal sur téléphone.
- N6. Outils façon Goodnotes : Pen (3 couleurs, 3 épaisseurs), Highlighter (jaune, vert, bleu, sous l'encre), Eraser (trait entier ou précis, option surligneur seulement), gribouiller pour effacer, maintenir 600 ms pour redresser (segment, polygone, ellipse), Lasso (déplacer, redimensionner, couleur, dupliquer, Tidy, supprimer), Undo / Redo par page, zoom 75 à 200 % (pincement, Ctrl + molette, Fit width), rejet de la paume. Le trait en cours n'est jamais un état React (getCoalescedEvents, chemin dessiné directement, commit au pointerup).
- N7. PDF hors ligne, sans dépendance : « Download page (PDF) » dans le menu de l'onglet, « Download notebook » sur la page du cours (couverture puis une page par onglet). A4, marges de 15 mm, en-tête, feuille complète, pied « Written with Kalima », toujours en clair, print-color-adjust: exact. Capture : docs/screenshots/print-page.png.

**P3**
- N8. Questions générales : réponse courte (3 à 6 phrases, un exemple) avec la puce « General answer · not from your course », le contenu du cours d'abord, sur l'appareil ou en cloud selon la règle de la classe. En Assignment seulement si la question ne livre pas l'exercice, et les règles anti-fuite tournent sur chaque réponse. Refus limités à ce qu'un outil scolaire refuserait. Tests unitaires avec réponses de modèle simulées dans les deux modes.
- N9. Captures 1440 x 900 et 390 x 844, clair et sombre, dans docs/screenshots : notebook-workspace, notebook-lasso, notebook-eraser, account-menu, settings, help, course-notebook, print-view. Corrigé après relecture : Échap ferme un menu du tableau sans fermer le tableau sur téléphone, le tableau ne se décale plus de côté sur téléphone (overflow: clip), couverture du PDF centrée, rôle non répété dans le menu.

### Derrière un drapeau
Aucun. Les drapeaux sont dans src/ui/features.ts (scribbleToErase, holdToStraighten, lasso, zoom, tabs, print) et tous sont activés : chaque fonction a été testée dans Chrome avant 16 h 30.

### Décisions
- La mise en page reste un flux de lignes DOM pour garder le moteur d'animation tel quel. Des espaces vides poussent chaque ligne sous l'encre plus ancienne, donc l'encre n'est jamais recouverte.
- Toutes les réponses du tuteur pour une page restent écrites dessus (un vrai cahier) ; Next line agit sur la dernière, ou sur celle ouverte depuis le chat.
- Sur un écran tactile sans souris, l'outil de départ est Type pour que le doigt fasse défiler la page. Dès qu'un stylet est utilisé, le toucher ne dessine plus.
- Les couleurs d'encre sont des noms dessinés avec des tokens, lisibles en clair comme en sombre. Le surligneur se mélange (multiply en clair, screen en sombre).
- Une page d'exercice ne peut pas être supprimée, seulement renommée : elle revient avec son exercice. Les pages ajoutées et Draft se suppriment avec confirmation.
- Le papier choisi sur une page est gardé par cette page et devient aussi le papier par défaut des nouvelles pages (et de la page d'accueil).
- Le titre « Board » est réservé aux lecteurs d'écran et le bouton du stylo animé n'a plus de texte : la barre d'outils tient dans 460 px.
- Une question qui parle de faire l'exercice (« how do I start? », « what next? ») ou qui partage les mots du cours reste au tuteur normal ; seule une vraie question hors cours reçoit une réponse générale.
- Corrections trouvées en route : une sauvegarde en attente est écrite quand la page se ferme, et la reprise choisit le chat utilisé en dernier (en dev, StrictMode créait deux sessions).
- Les e2e cloud n'ont pas été lancés. sheet-paper.spec passe (cloud simulé, test du rythme adapté au menu de rythme du matin). phone.spec expire sur /demo/teacher parce que Firestore est injoignable depuis ce poste aujourd'hui ; j'ai refait sa vérification de débordement à 360 et 390 px sur toutes les pages élève, tableau ouvert compris : rien ne dépasse.

### Reste à faire
- Déployer (commande ci-dessus), puis vérifier /demo sur le site hébergé depuis le téléphone.
- Relancer phone.spec quand Firestore répond (la route enseignant en dépend).
- Pistes : afficher un mini-aperçu de la page dans les onglets, et ne pas compter une figure dessinée à la main comme une ligne à lire dans « Check my work ».

## Après-midi

### Fait

**P1**
- A1. Version du seed de la démo : une table `meta` dans Dexie (version 2 du schéma) garde `demoSeed`. Quand la version gardée est plus ancienne que `DEMO_SEED_VERSION` (2), le seed ajoute seulement ce qui manque : les cours démo absents et les chats démo absents (par identifiant). Un cours ou un chat déjà là n'est jamais réécrit, donc rien de ce que l'élève a écrit ne bouge. Le contrôle tourne aussi depuis la barre latérale dès qu'un cours démo est présent, pour un navigateur qui revient directement sur un chat sans passer par /demo. Une fois à jour, un chat démo supprimé par l'élève ne revient pas. Test unitaire (fake-indexeddb) et e2e `demo-seed.spec.ts` qui pose d'abord l'ancien état (un cours, un chat de l'élève), cloud bloqué.
- A2. Texte répété : la phrase « Kalima gives hints, never the final answer. » sous le composer est retirée. Sur l'espace de travail, l'idée « des indices, pas la réponse » n'apparaît plus qu'une fois, dans la ligne de mode en haut du fil (« Assignment · hints only »). Le message d'accueil commence maintenant par « Hi! Write your steps on the board... », et la puce d'un refus dit « Your turn » au lieu de « Hints, not answers ». Sous le composer ne reste que ce qui change avec l'état : « Voice is off during assignments. » (seulement si le navigateur a la voix), « Reading your photo… », ou une erreur ; en Revision, rien. Les autres écrans élève (accueil du cours, récap, quiz, aide) la disent au plus une fois.
- A3. Le composer suit sa propre largeur (`container: composer / inline-size`, mesurée sur sa boîte de contenu) : 560 px et plus comme avant ; de 420 à 560 px icône + libellé court (« Check », « Hint », « On paper », « Quiz ») ; sous 420 px icônes seules, avec `aria-label` (le nom complet) et l'info-bulle. Le menu More du téléphone n'a plus de raison d'être et est retiré : les icônes tiennent sur une ligne dès 320 px. La rangée ne passe jamais à la ligne, l'envoi reste à droite. La zone de texte grandit jusqu'à 6 lignes puis défile. `composer.spec.ts` vérifie de 320 à 900 px par pas de 20 px, en Assignment et en Revision, deux fois : en changeant la fenêtre, puis en changeant la largeur du composer dans une fenêtre de 1440 px (aucun retour à la ligne, aucun débordement, le bon palier de libellés). `scripts/shot.mjs` fait une capture rapide d'une route.
- A4. Panneaux repliables en glissant, comme Claude. La poignée chat | tableau : tirée loin à droite, le tableau passerait sous 360 px et se ferme ; tirée loin à gauche, le chat passerait sous 380 px et se ferme (le tableau prend la place). La barre latérale tirée sous 200 px se ferme aussi. Un panneau fermé laisse un bord de 16 px avec une icône et une info-bulle (« Show chat », « Show board », « Show sidebar ») qui le rouvre à sa dernière largeur : la largeur d'avant le glissement est rétablie au moment du repli, elle n'est donc jamais perdue. Clavier : sur la poignée, les flèches au-delà de la limite ferment le panneau, Entrée ferme le panneau que la poignée règle et le focus passe au bord, où Entrée le rouvre (bascule). Le double-clic remet toujours la taille par défaut.
- A4. Décision : l'en-tête de l'espace de travail (titre, mode, bouton Board) passe au-dessus des panneaux, sur toute la largeur, pour rester visible quand le chat est replié. La logique des panneaux ouverts est dans `workspace/panels.ts` (pure, testée) pour préparer le troisième panneau d'A6. `panels.spec.ts` : glisser à droite, à gauche, la barre latérale, retour par le bord à la même largeur, et le clavier.
- A5. Les exercices deviennent une rangée d'onglets en haut de la colonne du chat, sous l'en-tête et hors du fil qui défile (donc toujours visibles) : « 1 Two steps », « 2 Brackets... », « 3 Phone plan », avec le nombre d'indices utilisés. `role="tablist"`, flèches, Début et Fin. Une seule rangée, qui défile de côté sur téléphone. L'énoncé a sa propre carte en tête du fil : 3 lignes, puis « Show more » / « Show less » quand il est plus long (fondu en bas de la coupe), et « Open as document » quand la classe a un cours à lire (branché sur le panneau Document en A6). Les exemples « Try a sample » restent dans la carte. Test `statement.spec.ts`.
- A6. Panneau Document : le matériel de cours de l'exercice en cours, rien d'autre. Des pages texte construites depuis la classe (`workspace/courseDoc.ts`) : l'énoncé, puis une page par notion du cours (résumé, points clés, exemple), puis « What you need first » et « Common mistakes » ; jamais les indices ni la méthode de l'exercice (test unitaire). Puis le PDF du professeur quand le pack de cours en a un (`sourcePdf`, champ optionnel du pack), rendu par pdf.js chargé à l'ouverture seulement, avec son texte pour les lecteurs d'écran et pour la recherche. La démo Geometry a des notes de cours originales en PDF (`public/demo/geometry-right-triangles.pdf`, écrit par `scripts/make-demo-pdf.mjs`, sans dépendance, mis en cache hors ligne). Navigation par page (« 3 / 10 »), zoom de 75 à 200 %, recherche sans casse ni accents (Entrée, Maj + Entrée, compteur), Ctrl + F dans le panneau.
- A6. La puce « From the course » d'une réponse (et la puce de la notion citée) ouvre le document au passage d'où vient la réponse, surligné comme au surligneur ; une source que le document n'a pas (la méthode d'un exercice) ouvre l'énoncé. « Open as document » de la carte d'énoncé fait pareil.
- A6. Trois panneaux au plus : la barre latérale plus deux parmi Chat, Board et Document. Un sélecteur de vues dans l'en-tête (trois boutons bascule, icônes seules sous 1280 px). Ouvrir un troisième panneau ferme celui utilisé le moins récemment (par défaut le Chat, puisque le tableau a été ouvert après) ; un clic ou une saisie dans un panneau le rend récent, donc cliquer « From the course » dans le chat ferme plutôt le tableau. À l'écran l'ordre est fixe : Chat, Document, Board. Le panneau de gauche remplit, celui de droite a sa largeur, avec une poignée qui replie comme en A4. Sur téléphone et tablette, un panneau à la fois par-dessus le chat, Échap le ferme. `document.spec.ts` (puce, surlignage, panneau le moins récent, recherche, zoom, pages, PDF peint et cherchable, téléphone).
