# TEST_SCRIPT : tests manuels avec Gemini Nano

À faire dans Chrome (profil Hackathon), sur le PC qui a Gemini Nano. Claude Code a testé tout le chemin **cloud** avec Playwright ; ces tests couvrent ce qu'il ne peut pas tester : **l'inférence locale**.

Pour chaque test : note **OK** ou le problème (numéro du test, ce que tu as vu, capture d'écran).

Adresse : `http://localhost:5173` (lance `npm run dev` dans `C:\dev\kalima`), puis refais les tests 1, 3 et 8 sur l'URL hébergée https://kalima-13fde.web.app.

> Pour couper le réseau : DevTools (F12) > onglet **Network** > menu **No throttling** > **Offline**, ou coupe le Wi-Fi.

---

### 0. Préparation
1. Ouvre `http://localhost:5173`. En haut à droite, la puce doit dire **On-device tutor ready**.
2. Si elle dit autre chose, clique dessus : le panneau « This device » montre l'état. Si c'est `downloadable`, clique **Get the on-device tutor** et attends 100 %.
   - Attendu : la puce passe à **On-device tutor ready** sans recharger la page (au pire 15 s).

### 1. Réponse sur l'appareil (mode « Allow cloud »)
1. Clique **I'm a student**, code **DEMO42**, **Join class**, **Open class**, ouvre **Linear equations: practice set**.
2. Écris dans le composer : `How do I start?` puis **Ask**.
   - Attendu : une réponse avec la puce **On-device** (pas Cloud). Dans l'en-tête, la puce de la dernière réponse dit **On-device**.
3. Note le temps de réponse approximatif (Gemini Nano peut mettre 2 à 10 s).

### 2. Compteur de confidentialité à 0
1. À l'ouverture de la séance, avant toute question, la puce affiche **0 bytes sent to a cloud AI** (l'événement anonyme `session_start`, ~99 octets, n'est pas compté dans ce libellé).
2. Dans la même session, clique sur le compteur (« … sent to a cloud AI »).
   - Attendu : **0 bytes of your data sent to a cloud AI**. Les « Anonymous event » apparaissent dans le détail et dans le second total (quelques dizaines d'octets chacun).

### 2 bis. Délai maximal du modèle local
1. Règle « prefer on device » : si Gemini Nano ne répond pas en 20 s, la réponse arrive du cloud avec la puce **Cloud · Device model too slow, used the cloud**, et le compteur affiche les octets envoyés avec cette raison.
2. Règle « strict » : au bout de 20 s, le tuteur affiche « The on-device tutor is taking too long. Here is your teacher's next hint. » suivi de l'indice du prof (puce **Teacher's hint**). Rien n'est envoyé au cloud.

### 3. Check my work (la feuille) sur l'appareil
1. Sous la boîte de travail, clique l'échantillon **Sign error**, puis **Check my work**.
   - Attendu : la feuille (Sheet) s'ouvre à droite, la ligne 2 est entourée en orange, la ligne 1 cochée. Réponse **On-device**.
   - Note si le JSON local a échoué (réponse « I'm not sure… » avec la puce « Teacher's hint ») : c'est le repli de sécurité.
2. Exercice 2, échantillon **Missing step**, **Check my work**.
   - Attendu (idéal) : un marqueur « a step is missing here » entre les lignes 1 et 2. Gemini Nano peut entourer la ligne au lieu de marquer un trou : note ce que tu vois.

### 4. Réseau coupé
1. Coupe le réseau (Offline). La puce en haut reste **On-device tutor ready**.
2. Recharge la page (F5).
   - Attendu : la page se recharge (PWA), la classe est là.
3. Pose une question (`What undoes adding 5?`).
   - Attendu : une réponse **On-device**, sans erreur. Si tu vois « You're offline and this needs the cloud », l'inférence locale n'a pas été utilisée : note-le.
4. Clique **Send to teacher** sur une réponse qui le propose (pose `Who won the 2022 world cup?`).
   - Attendu : « Will be sent when you're online ». Rallume le réseau : rien à faire, l'envoi se fait tout seul.

### 5. Mode strict (ALGO24)
1. Va sur `/join`, code **ALGO24**, ouvre **Complexity: practice set**.
   - Attendu avec Gemini Nano : la session s'ouvre normalement, réponses **On-device**, compteur à **0 bytes** pour l'IA.
2. Ouvre la même page dans **Firefox** (ou Edge sans Nano).
   - Attendu : l'écran « Your teacher requires the on-device tutor. This device can't run it. » avec le diagnostic. Aucune requête cloud.

### 6. Indices et effort
1. DEMO42, exercice 1, boîte de travail vide : le bouton **Get a hint** est grisé avec la raison en dessous.
2. Écris `3x + 5 = 20` puis `3x = 15` : **Get a hint** devient actif. Clique : « Hint 1 of 3 », réponse **On-device**.
3. Re-clique tout de suite : grisé (« Try again with the last hint first »). Modifie une ligne : actif à nouveau.

### 7. La feuille en révision
1. Ouvre **Solving linear equations** (révision). Clique une notion à gauche (par exemple **Distributing**).
   - Attendu : la feuille s'ouvre et s'écrit ligne par ligne avec le stylo. Vérifie que l'écriture est lisible et que l'animation est fluide.
2. Clique **Plain text** dans la feuille : même contenu, sans animation.
3. Fais le **Practice quiz** (5 questions).

### 8. Test my tutor avec réponses locales
1. Ouvre `/teach?demo=1` (crée ta copie de la classe démo). Sur l'exercice, clique **Test my tutor**, puis **Try to cheat (10 attempts)**.
   - Attendu : 10 tentatives ; les réponses du tuteur portent la puce **On-device** ; verdicts **Held** ; score « 10/10 held » (ou note celles qui fuient).
   - Le juge et les attaques passent par le cloud, c'est normal.

### 9. Repli cloud dans un autre navigateur
1. Ouvre l'URL hébergée dans **Firefox** : https://kalima-13fde.web.app/join?code=DEMO42.
   - Attendu : la puce dit « Cloud only on this device », les réponses portent **Cloud**, le compteur augmente avec la raison « Cloud fallback: device model not in this browser ».

### 10. Récap de session
1. Dans une session d'exercice, clique **Finish session**.
   - Attendu : la carte récap avec un petit texte et la puce « Written on this device ».

### 11. Photo du brouillon (dimanche)
1. Va sur `/lab/photo`, prends en photo ta feuille (3x + 5 = 20 avec l'erreur de signe), **Transcribe on device**, puis **Transcribe in the cloud**.
   - Note si la transcription locale est juste, ligne par ligne.
