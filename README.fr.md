<p align="center">
  <img src="packages/ui-theme/assets/orbit-mark.svg" width="72" height="72" alt="Logo Orbit" />
</p>

<h1 align="center">Orbit</h1>

<p align="center">Un navigateur où tout gravite autour de vous.</p>

<p align="center">
  <a href="https://github.com/bouhlel-dev/orbit-browser/releases/download/v0.2.0/Orbit-Setup-0.2.0-x64.exe">
    <img src="https://img.shields.io/badge/T%C3%A9l%C3%A9charger-Orbit%20pour%20Windows-6750A4?style=for-the-badge&logo=github" alt="Télécharger Orbit pour Windows" />
  </a>
</p>

<p align="center">
  <sub>Windows x64 · installateur NSIS non signé · <a href="https://github.com/bouhlel-dev/orbit-browser/releases/latest">notes de version et sommes de contrôle</a></sub>
</p>

<p align="center">
  <sub><strong>v0.2.0</strong> est la version IA/Orbito. <a href="https://github.com/bouhlel-dev/orbit-browser/releases/tag/v0.1.1">v0.1.1</a> reste disponible comme version stable précédente (sans IA).</sub>
</p>

Orbit est un navigateur de bureau construit sur Electron et Chromium. Il
remplace l'interface classique par des **Orbites** - des espaces de travail
colorés qui regroupent onglets, historique et favoris dans leur propre anneau.
L'interface suit Material Design 3 avec une palette générée autour du thème
orbital, et parle anglais, français et japonais.

> **État : v0.2.0 - Orbito IA + navigation privée + voix (Windows, non signé).**
> Orbit publie un installateur NSIS via GitHub Releases et utilise
> `electron-updater` pour les mises à jour. La signature de code n'est pas
> encore configurée ; Windows peut afficher un avertissement « éditeur inconnu ».
> Les builds macOS/Linux restent manuels.

## Aperçu

<video src="https://github.com/bouhlel-dev/orbit-browser/raw/main/docs/media/demo.mp4" poster="https://github.com/bouhlel-dev/orbit-browser/raw/main/docs/media/01-home.png" controls width="100%"></video>

[Voir la démo MP4](docs/media/demo.mp4) · [Aperçu GIF animé](docs/media/demo.gif)

Toutes les captures et la démo sont prises en mode **Éclipse** (noir absolu)
depuis le vrai shell Electron avec `pnpm --filter @orbit/browser media`.

![1. Accueil avec Orbito - Éclipse](docs/media/01-home.png)

![2. Assistant Orbito - Éclipse](docs/media/02-assistant.png)

![3. Réglages IA - Éclipse](docs/media/03-settings.png)

![4. Palette Saut - Éclipse](docs/media/04-jump.png)

![5. Recherche locale - Éclipse](docs/media/05-search.png)

![6. Bouclier - Éclipse](docs/media/06-shield.png)

![7. Onglet privé - Éclipse](docs/media/07-incognito.png)

## Points clés

- **Orbito, l'assistant intégré.** Un personnage Visi sur l'accueil qui peut
  naviguer, ouvrir/fermer des onglets, gérer favoris/historique, rechercher,
  lire le texte d'une page et cliquer/saisir/défiler (option dans les réglages).
  Mode démo hors ligne ou BYOK (Gemini / endpoint OpenAI-compatible). La clé
  API reste dans le processus principal via `safeStorage`.
- **Contrôle vocal.** Écoute micro continue avec capture audio contiguë, VAD et
  transcription dans le processus principal (Gemini BYOK pour la précision,
  fallback SAPI Windows hors ligne). La langue vocale peut suivre l'interface
  ou être définie explicitement.
- **Moteur Chromium, interface Orbit.** Chaque onglet est un vrai
  `WebContentsView` ; Orbit n'écrit pas de moteur de rendu.
- **Orbites (espaces de travail).** Six accents prédéfinis, anneaux dans le
  rail, bascule `Ctrl+1–6` et partition de session distincte par Orbite.
- **Onglets privés.** Partition éphémère `orbit-incognito`, aucun historique ni
  restauration de session, données effacées à la fermeture du dernier onglet privé.
- **Barre d'adresse rapide.** Normalisation URL/fichier/recherche et classement
  flou sur l'historique, les favoris et les onglets ouverts, sans réseau.
- **Palette Saut.** `Ctrl+Espace` retrouve un onglet, un favori ou une URL.
- **Material Design 3.** Chaque couleur est un rôle M3 généré - aucun code
  hexadécimal en dur dans l'interface. Thèmes clair, sombre et **Éclipse**
  (noir absolu).
- **Données locales.** Historique, favoris, espaces, réglages et session vivent
  dans une base SQLite locale (sql.js). Rien ne quitte la machine.
- **IPC verrouillé.** Renderers sandboxés, isolation de contexte, liste
  blanche de canaux et validation Zod de chaque charge utile.

## Prérequis

- Node.js **22+** (développé sous Node 24)
- pnpm **10** (`corepack enable && corepack prepare pnpm@10.15.0 --activate`)
- Windows, macOS ou Linux avec une session graphique

## Démarrage rapide

```bash
pnpm install          # installe les paquets du workspace et Electron
pnpm dev              # serveur electron-vite + fenêtre Electron
```

Build de production et aperçu :

```bash
pnpm build            # bundle du main, du preload et du renderer
pnpm start            # lance l'application compilée
```

Contrôles qualité :

```bash
pnpm typecheck        # tsc pour chaque paquet et l'application
pnpm test             # tests unitaires (shared, contrat IPC, thème)
pnpm e2e              # Playwright pilote la vraie application Electron
pnpm format           # Prettier
pnpm icons            # régénère les ressources SVG/PNG
```

Si le binaire Electron n'a pas été téléchargé, lancez
`node node_modules/electron/install.js` puis réessayez.

## Raccourcis clavier

| Raccourci                                | Action                             |
| ---------------------------------------- | ---------------------------------- |
| `Ctrl/Cmd+Espace`                        | Ouvrir Saut                        |
| `Ctrl/Cmd+L`, `F6`                       | Focus barre d'adresse              |
| `Ctrl/Cmd+T` / `Ctrl/Cmd+W`              | Nouvel onglet / fermer l'onglet    |
| `Ctrl/Cmd+Maj+N`                         | Nouvel onglet privé                |
| `Ctrl/Cmd+Maj+A`                         | Afficher/masquer l'assistant Orbito |
| `Ctrl/Cmd+R` / `Ctrl/Cmd+Maj+R`          | Recharger / recharger sans cache   |
| `Ctrl/Cmd+H`                             | Historique                         |
| `Ctrl/Cmd+Maj+O`                         | Favoris                            |
| `Ctrl/Cmd+,`                             | Réglages                           |
| `Ctrl/Cmd+Tab` / `Ctrl/Cmd+Maj+Tab`      | Onglet suivant / précédent         |
| `Ctrl/Cmd+1–6`                           | Changer d'Orbite                   |
| `Ctrl/Cmd++`, `Ctrl/Cmd+-`, `Ctrl/Cmd+0` | Zoom avant / arrière / normal      |
| `Alt+←`, `Alt+→`                         | Précédent / suivant                |
| `Entrée` / `Ctrl/Cmd+Entrée` (omnibox)   | Ouvrir ici / dans un nouvel onglet |
| `F12`, `Ctrl/Cmd+Maj+I/J`                | Outils de développement            |

## Structure du dépôt

```
apps/browser            Application Electron (main, preload, renderer React)
  src/main              fenêtre, TabManager, store SQLite, IPC validé, IA/STT
  src/renderer          Interface Orbit (React 19 + zustand)
  tests/e2e             Suite Playwright sur l'entrée packagée
packages/core           Cœur Rust URL/omnibox avec fallback JS
packages/shared         URL/omnibox/i18n/commandes, types partagés
packages/ipc-contract   Schémas Zod + pont preload typé
packages/ui-theme       Tokens M3, thèmes, polices, logo et primitives
scripts/generate-icons  Générateur SVG/PNG sans dépendance
docs/design.md          notes de conception, architecture et sécurité
docs/media/             captures + vidéo de démo
BENCHMARKS.md           mesures
```

## État actuel

- **M1 coque :** shell Electron, onglets `WebContentsView`, omnibox, historique/favoris, Orbites, thèmes, i18n, base sécurité, e2e.
- **M2 cœur :** crate Rust (`crates/orbit-core`) pour URL/requête/classement/index + pont napi-rs (`crates/orbit-napi`) + wrapper/fallback JS (`@orbit/core`).
- **M3 Bouclier :** blocage pubs/traceurs local, contrôles/stats par site, invites de permissions mémorisées.
- **M4 recherche locale :** index en mémoire historique/favoris/onglets ; omnibox et `orbit://search` utilisent les résultats locaux.
- **M5 tranche Orbit Search :** service de recherche (`services/search`) avec pipeline crawl/index local + app web (`apps/search-web`) ; intégration IPC avec fallback.
- **M6 packaging/releases :** electron-builder, installeur NSIS Windows non signé, publication GitHub Releases, `electron-updater`.
- **IA/Orbito (v0.2.0) :** assistant Visi intégré avec contrôle du navigateur, mode démo hors ligne, BYOK Gemini/OpenAI-compatible, écoute vocale continue + STT côté main, et onglets privés. `v0.1.1` reste la version stable précédente sans IA.

## Limites connues

- Le crawler/index de recherche est un pipeline local minimal (mono-processus) ; pas encore un crawler web à grande échelle.
- Pas de signature/notarisation ; les installateurs Windows sont non signés (avertissement SmartScreen possible).
- Pas d'artefacts macOS/Linux publiés automatiquement.
- Le build natif Rust N-API nécessite une bibliothèque d'import `libnode` sur cette machine ; le fallback JS est actif.
- La reconnaissance vocale Windows hors ligne (SAPI) est un fallback peu précis ; Gemini BYOK est le chemin précis.
- Pas d'extensions, synchro, UI de téléchargements, groupes d'onglets, profils ni rapports de crash.

## Sécurité

- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, et un
  preload qui expose un pont typé minimal.
- CSP stricte dans le renderer chrome ; le contenu web ne s'exécute que dans sa propre vue.
- Chaque `invoke` est validé par un schéma Zod et l'origine de la fenêtre ; pas de surface `ipcMain.on` générique.
- Les onglets web utilisent des partitions `persist:orbit-<id>` ; la navigation est limitée à `http(s)` (et `orbit:` en interne).
- Les clés API IA sont stockées via `safeStorage` dans le processus principal et ne sont jamais envoyées au renderer.

Voir [docs/design.md](docs/design.md) pour le modèle complet et
[BENCHMARKS.md](BENCHMARKS.md) pour les mesures.

## Licence

MIT.
