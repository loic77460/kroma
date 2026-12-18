# À faire au moment de publier (préparé dans les artefacts le 18/12)
1. Règles Firestore : ajouter `|| isAdmin()` aux suppressions de bookings, slots, state, avail, media (bouton « Supprimer le compte » de la console).
   Puis codeOk(c) = codes/{c} existe et on != false (après que la console a enregistré les 4 codes de lancement dans `codes`), retirer la liste en dur.
2. Netlify : remplacer public/console.html par la console de Loïc (hub console.html, avec le bloc « Console en ligne »). Supprimer ma console simple.
3. Netlify : inscription.html = version du hub (textes par spécialité, étape 3 sans IA) + realSignup + KS Firestore (patchs déjà dans public/inscription.html).
   realSignup : si e-mail déjà utilisé (compte supprimé), tenter signInWithEmailAndPassword avec le mot de passe saisi.
   cfg : ajouter about et engage.
4. Netlify : index.html = version du hub (bouton Se connecter + Trouver un pro) + lecture du bandeau dans Firestore. Page /compte (espace client multi-pros) à créer.
5. Netlify : tpl-app.html = app.html du hub (plein écran ordinateur, bouton « Améliorer mon site avec mon IA »).
6. Fonction mail.mjs : nouveaux e-mails colorés (déjà modifiés localement, pas encore poussés).
7. Photos « Mon site » → site public (kr-layer : envoyer les images de SITE_EDIT dans media + avail).
8. Isabelle : site Bella Nails dans Kroma, puis sa base.
