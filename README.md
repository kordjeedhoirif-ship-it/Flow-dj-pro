# Flow DJ Pro 5.17.0

[Ouvrir les platines](https://kordjeedhoirif-ship-it.github.io/Flow-dj-pro/)
 
FX 1 donne accès à Reverb, Roll ¼, ½ et 1 temps, Echo Out, Backspin, Vinyl Stop et Tout OFF. Maintiens un Roll puis relâche. Touche de nouveau l’onglet FX des pads pour retrouver les effets classiques sur FX 2. Sur mobile, une deuxième pression sur FX dans la barre du bas ouvre les réglages.
 
**Plan** affiche les estimations de structure par platine. Intro correspond au premier signal, Break et Drop aux variations d’énergie et Refrain à une paire de passages similaires. Les marqueurs peuvent manquer ou être décalés. Corrige-les au curseur sans modifier les Hot Cues. La restauration automatique efface les corrections de structure.

Dans le menu FX, maintiens Beat Roll puis relâche pour reprendre la progression normale. Slip Mode applique cette reprise au scratch. Echo Out, Backspin et Vinyl Stop sont des sorties synchronisées au tempo qui arrêtent la lecture.

 
Dans Musique, + conserve une copie locale du titre dans ce navigateur et ✓ la retire. Tout garder copie les imports dans la limite du stockage disponible. Les favoris des titres épinglés persistent. Le menu BPM permet de choisir une longueur de phrase et son début manuel. Pince les ondes pour ajuster le zoom. Réglages propose le gain auto estimé sur le niveau moyen et une courbe scratch optionnelle.

Après séparation, retouche Stems pour parcourir les quatre formes d’onde, doser le filtre et l’écho par piste ou conserver une copie locale des pistes brutes dans IndexedDB. Pour restaurer, recharge le même fichier dans le même navigateur et ouvre Stems. Les réglages de mixage ne sont pas sauvegardés. La copie dépend du quota du navigateur.
Les MP3 avec tags TBPM et TKEY (ID3v2.3 et 2.4 courants) utilisent ces indications après les corrections manuelles et avant la détection audio. Une seconde analyse rythmique recherche les répétitions si la première échoue. Après séparation, touche à nouveau Stems pour ajuster les volumes ou exporter chaque piste brute en WAV 16 bits.


Station DJ web à deux platines pour écran tactile et ordinateur. Les extraits originaux **Mirage Azul** et **Soleil Rouge** démarrent en pause au neuvième temps. Ils sont fournis pour essayer le mixage immédiatement. Les morceaux importés restent sur l'appareil.

## Premier mix

1. Lance A. Sur B, touche **SYNC** puis lecture. Le lecteur adapte la vitesse et rapproche les temps des deux pistes.
2. Déplace le crossfader vers B. Essaie une boucle de quatre temps, l'écho synchronisé et le filtre.
3. Importe un morceau en touchant une pochette sur une platine en pause. La bibliothèque gère plusieurs imports, la recherche et le chargement vers A ou B.
4. Appuie sur **REC** pour démarrer puis terminer le mix. Télécharge ou partage le fichier avant de quitter la page.

## Nouveautés de la V4

- **FX tactiles.** Touche un effet pour le basculer ou glisse vers le haut et le bas pour doser son intensité. La barre du pad et son pourcentage suivent le geste.
- **Sampler.** Sur chaque platine, touche un pad vide pour capturer 1, 2, 4 ou 8 temps à partir du curseur ou importer un son de 15 secondes maximum. La capture tient compte des stems, avant les effets. Active Boucle pour arrêter le son à la deuxième pression. Maintiens un pad rempli pour le modifier, l’effacer ou arrêter les samples. La banque reste en mémoire pendant la session. Le bouton ■ SMP arrête tous les samples. Les captures suivent le tempo de la platine au déclenchement.
- **Ondes RGB.** Graves en rouge, médiums en turquoise, aigus en violet. Désactive RGB dans Réglages pour retrouver les couleurs de chaque platine.
- **Mix harmonique.** Touche le code Camelot près du titre pour régler la tonalité d’origine. Un ? signale une estimation incertaine. Dans la bibliothèque, utilise Analyser les titres puis Accord A ou Accord B pour trouver un voisin de roue, la même tonalité ou la relative. La comparaison tient compte de la vitesse et de Key Lock sur la platine de référence. Elle suppose une vitesse normale pour le prochain morceau.
- **Smart Sync.** Active le suivi dans Réglages puis appuie sur SYNC sur la platine qui doit suivre. Le témoin central montre l’écart estimé en millisecondes. Une valeur positive indique que B est en retard. Le suivi corrige progressivement la vitesse dans une limite de ±2,5 % autour du tempo cible. Il peut être désactivé sans couper le son.
- **Mode Live.** Sur écran paysage de 761 × 621 pixels CSS au minimum, le bouton Live agrandit les ondes et les pads. Touche-le de nouveau pour retrouver les aperçus des pistes.
- **MIDI.** Dans Réglages → Contrôleur MIDI, active la connexion, choisis une action, lance l’apprentissage et manipule une commande physique. Les notes et les contrôleurs CC absolus sont pris en charge dans les navigateurs qui exposent Web MIDI. Les associations sont locales et la connexion doit être réactivée à chaque session. Aucun profil matériel préconfiguré, moteur de plateau ou retour lumineux.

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

Dans Safari sur iPhone, ouvrir l'adresse HTTPS, puis utiliser **Partager → Sur l'écran d'accueil**. Après le premier chargement complet et l'installation du cache, l'interface et les démos sont utilisables hors connexion. Les imports non épinglés et les mix enregistrés restent en mémoire pendant la session. Les repères et corrections manuelles sont conservés dans le stockage local du navigateur si disponible. Réimporter le même fichier pour les retrouver.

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

L'analyse ajuste une grille fixe et peut confondre le tempo et ses multiples. Le calage simple utilise une grille fixe. Smart Sync en estime les décalages locaux en observant les attaques proches des temps. Les grands changements de tempo, les passages sans rythme, les platines en arrière-plan et les boucles fractionnaires limitent sa précision. Dans le panneau BPM, Key Lock compense les variations de hauteur via AudioWorklet. La correction peut colorer le son, surtout aux grands écarts de tempo. Le disque joue de courts fragments dans les deux sens pour le scratch tactile. Le format de sortie dépend de MediaRecorder et les formats d'entrée des décodeurs du navigateur. Les deux titres sont décodés entièrement en mémoire, ce qui peut limiter les longs sets sur mobile. Aucun engagement de fonctionnement en arrière-plan sur iOS. La séparation locale (6 min maximum) estime voix, batterie, basse et résidu par filtrage et détection des attaques. Elle peut laisser des instruments dans la voix. Les fichiers séparés importés doivent avoir la même durée (±80 ms) et le même départ que le morceau. Ils restent en mémoire pour cette session. La préécoute casque dans Réglages nécessite une deuxième sortie audio accessible au navigateur. Vérifier le routage avant un set.

## Stems IA expérimentaux

**Stems → Séparer avec IA** utilise un petit réseau de neurones local pour prédire des masques par fréquence. L’inférence s’exécute dans un worker Rust/Wasm avec repli JavaScript. Le modèle a été entraîné sur des enveloppes spectrales synthétiques, sans enregistrement de voix réelles. Sa qualité sur des titres chantés n’est pas établie. Les fuites entre instruments sont possibles. Les trois estimations sont monophoniques et les informations latérales restent dans la piste instrumentale. La somme des quatre reconstitue le signal stéréo original. Ferme la fenêtre pour annuler le calcul. Reviens dans Stems pour restaurer le mix original.

Le script tools/train_masks.py permet de régénérer les poids avec Python, NumPy et scikit-learn. Le modèle et les fichiers de traitement sont inclus dans le cache hors connexion. Aucun morceau n’est envoyé à un service externe.

## Demucs

[Télécharger le ZIP de Flow DJ](https://github.com/kordjeedhoirif-ship-it/Flow-dj-pro/archive/refs/heads/main.zip) puis décompresser le dossier. Sur Mac Apple Silicon avec Python 3.11 ou 3.12, ouvrir le Terminal dans ce dossier et lancer la commande suivante.

```sh
bash Demucs.command
```

Le navigateur ouvre http://127.0.0.1:8765/ sur le même ordinateur. Garde le terminal ouvert. Charge ton morceau, ouvre Musique → Analyser les stems, sélectionne ta platine puis Analyser avec HTDemucs · ordinateur. Le premier traitement télécharge les poids HTDemucs. La séparation CPU peut prendre plusieurs minutes. Un gain commun évite les dépassements de niveau au format WAV. Les pistes stéréo apparaissent dans le mixeur et peuvent être sauvegardées ou exportées. Limite de 6 minutes par morceau. Ctrl+C arrête le serveur.

Pour Linux ou Windows avec Python 3.11, crée un environnement virtuel puis installe requirements-demucs.txt et lance demucs_local.py dans cet environnement. Le serveur écoute uniquement sur la boucle locale. Il traite les échantillons en mémoire. La version GitHub Pages et l’iPhone gardent les modes embarqués et l’import des quatre WAV. Le ZIP utilise le moteur JS de secours pour les fonctions Rust non compilées.


## HTDemucs sur iPhone · calcul local en bêta

Ouvre Musique → Analyser les stems, sélectionne un titre puis « HTDemucs · Sur cet appareil ». Laisse les platines en pause et Safari au premier plan. La première utilisation télécharge le modèle et son moteur (environ 110 Mo, usage personnel et recherche uniquement). Le fichier audio reste dans le navigateur. Les segments terminés sont stockés sur l’appareil. Après une interruption, sélectionne à nouveau le même titre et la même option.

Le modèle est divisé en huit étapes. Rust/WebAssembly construit les opérations d’attention par blocs de 192 lignes et convertit les prédictions en PCM 16 bits. ONNX Runtime Web exécute les couches du modèle original. La batterie, la basse et la voix sont stockées en stéréo. La piste Instru utilise le mix moins les trois prédictions. Compte environ 32 Mo par minute de pistes, avec de l’espace supplémentaire pendant la sauvegarde. Sur de longs morceaux, le calcul peut prendre plusieurs minutes par minute de son. Si Safari s’arrête au premier segment, utilise l’estimation rapide.

## HTDemucs équilibré sur iPhone · import facultatif

1. Sur la version locale de l’ordinateur décrite ci-dessus, termine l’analyse HTDemucs. Choisis « Exporter HTDemucs pour iPhone ».
2. Transfère le fichier .flowht dans Fichiers sur l’iPhone. Il contient le mix et les pistes audio. Garde-le privé.
3. Dans [Flow DJ Pro](https://flow-dj-pro.netlify.app/?v=5.16.0), ouvre Musique → HTDemucs équilibré · Importer .flowht, puis sélectionne le fichier. Une platine doit être en pause. Le morceau est ajouté à la bibliothèque du navigateur. Sur les chargements suivants, touche Stems pour activer les pads.

Le fichier stéréo PCM 16 bits à 44,1 kHz utilise environ 42,3 Mo par minute. La piste Instru est reconstruite par soustraction. Les lectures se font par blocs, mais les pistes décodées occupent encore de la mémoire. L’import ne lance aucun modèle sur le téléphone. Si tu n’as que le MP3, le bouton « Estimation équilibrée · rapide » utilise l’estimation locale. L’option HTDemucs à mémoire élevée peut fermer Safari.
