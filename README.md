# Flow DJ Pro 3.1

[Ouvrir les platines](https://kordjeedhoirif-ship-it.github.io/Flow-dj-pro/)

Station DJ web à deux platines pour écran tactile et ordinateur. Les extraits originaux **Mirage Azul** et **Soleil Rouge** démarrent en pause au neuvième temps. Ils sont fournis pour essayer le mixage immédiatement. Les morceaux importés restent sur l'appareil.

## Premier mix

1. Lance A. Sur B, touche **SYNC** puis lecture. Le lecteur adapte la vitesse et rapproche les temps des deux pistes.
2. Déplace le crossfader vers B. Essaie une boucle de quatre temps, l'écho synchronisé et le filtre.
3. Importe un morceau en touchant une pochette sur une platine en pause. La bibliothèque gère plusieurs imports, la recherche et le chargement vers A ou B.
4. Appuie sur **REC** pour démarrer puis terminer le mix. Télécharge ou partage le fichier avant de quitter la page.

## Commandes

| Commande | Fonction |
| --- | --- |
| Disque et forme d'onde | Déplacer la tête de lecture par glissement. La bande miniature permet un accès direct. |
| CUE | En pause, mémoriser la position. En lecture, revenir au repère en pause. |
| Hot Cues | Poser ou rappeler huit points. Maintenir 550 ms ou utiliser Maj + clic pour effacer. En portrait, choisir Deck 1 ou Deck 2 pour afficher ses huit pads. |
| FX | Écho ¼, ½ ou 1 temps, réverbération, passe-bas, passe-haut, Dub et Tout OFF. |
| Loop | Boucles de ¼ à 32 temps. |
| Stems | Séparer localement ou importer 4 fichiers alignés. Ligne haute pour couper et réactiver, ligne basse pour le solo. Retoucher Stems pour revenir à l’original. |
| BPM | Modifier la grille, taper le rythme, recaler le premier temps ou ajuster le décalage. |
| Q | Quantifier les nouveaux repères et les débuts de boucle. |
| Mixer | Glisser les potentiomètres de haut en bas. Double-cliquer pour remettre à zéro. En portrait, sélectionner la platine puis Mixeur en bas. |
| Clavier | A / L pour les lectures, S / K pour CUE, espace pour le transport commun. |

Dans Safari sur iPhone, ouvrir l'adresse HTTPS, puis utiliser **Partager → Sur l'écran d'accueil**. Après le premier chargement complet et l'installation du cache, l'interface et les démos sont utilisables hors connexion. Les imports et les mix enregistrés restent en mémoire pendant la session. Les repères et corrections manuelles sont conservés dans le stockage local du navigateur si disponible. Réimporter le même fichier pour les retrouver.

## Architecture

- Rust et WebAssembly calculent les gains à puissance constante, les bandes de fréquences, le tempo et la phase. Les deux canaux sont pris en compte. Le calcul se fait par blocs dans un worker avec une solution de repli JavaScript.
- Web Audio gère les sources, les boucles sur l'horloge audio, le mix stéréo, l'EQ trois bandes, les filtres, l'écho, la réverbération et la compression du master.
- Les formes d'onde Canvas sont calculées à partir des données PCM. Les pads des démos sont prépositionnés pour l'essai. Les fichiers personnels démarrent sans points prédéfinis.
- Les fichiers du lecteur sont statiques. Aucun serveur de traitement musical, téléversement ou service de suivi.

## Développement

Avec Rust stable, wasm-pack, Node 24 et Python 3, exécuter depuis la racine du dépôt.

```sh
cargo test
node --test tests/*.mjs
wasm-pack build --release --target web --out-dir web/pkg
python3 -m http.server 8765 --directory web
```

Ouvrir http://localhost:8765/ dans un navigateur. Sans compilation, le lecteur utilise l'analyse de secours JavaScript. Pour le test navigateur, installer playwright-core et exécuter `CHROME_BIN=/chemin/vers/chrome node tests/browser.cjs` pendant que le serveur tourne. Le test utilise uniquement les extraits intégrés. GitHub Actions construit et publie le contenu de web sur GitHub Pages depuis main. Changer la version du cache dans web/sw.js à chaque livraison.

## Limites

L'analyse ajuste une grille fixe et peut confondre le tempo et ses multiples. SYNC effectue un calage ponctuel, sans suivi du tempo variable. Dans le panneau BPM, Key Lock compense les variations de hauteur via AudioWorklet. La correction peut colorer le son, surtout aux grands écarts de tempo. Le disque joue de courts fragments dans les deux sens pour le scratch tactile. Le format de sortie dépend de MediaRecorder et les formats d'entrée des décodeurs du navigateur. Les deux titres sont décodés entièrement en mémoire, ce qui peut limiter les longs sets sur mobile. Aucun engagement de fonctionnement en arrière-plan sur iOS. La séparation locale (6 min maximum) estime voix, batterie, basse et résidu par filtrage et détection des attaques. Elle peut laisser des instruments dans la voix. Les fichiers séparés importés doivent avoir la même durée (±80 ms) et le même départ que le morceau. Ils restent en mémoire pour cette session. Pas de mapping MIDI ou de préécoute casque séparée dans cette version.
