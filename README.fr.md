<p align="center">
  <img src="packages/ui-theme/assets/orbit-mark.svg" width="72" height="72" alt="Logo Orbit" />
</p>

<h1 align="center">Orbit</h1>

<p align="center">Un navigateur où tout gravite autour de vous.</p>

Orbit est un navigateur de bureau construit sur Electron et Chromium. Il
remplace l'interface classique par des **Orbites** — des espaces de travail
colorés qui regroupent onglets, historique et favoris dans leur propre anneau.
L'interface suit Material Design 3 avec une palette générée autour du thème
orbital, et parle anglais, français et japonais.

> **État : Jalon 1 — la coque du navigateur.** Onglets, barre d'adresse,
> historique, favoris, paramètres, espaces de travail, thèmes et identité
> visuelle sont en place. Le moteur de recherche Rust, l'index Orbit Search et
> l'anti-pistage arrivent aux jalons suivants ; `orbit://search` est donc une
> page d'attente honnête pour l'instant.

## Points clés

- **Moteur Chromium, interface Orbit.** Chaque onglet est un vrai
  `WebContentsView` ; Orbit n'écrit pas de moteur de rendu.
- **Orbites (espaces de travail).** Six accents prédéfinis, anneaux dans le
  rail, bascule `Ctrl+1…6` et partition de session distincte par Orbite.
- **Barre d'adresse rapide.** Normalisation URL/fichier/recherche et classement
  flou sur l'historique, les favoris et les onglets ouverts, sans réseau.
- **Palette Saut.** `Ctrl+Espace` retrouve un onglet, un favori ou une URL.
- **Material Design 3.** Chaque couleur est un rôle M3 généré — aucun code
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
| `Ctrl/Cmd+R` / `Ctrl/Cmd+Maj+R`          | Recharger / recharger sans cache   |
| `Ctrl/Cmd+H`                             | Historique                         |
| `Ctrl/Cmd+Maj+O`                         | Favoris                            |
| `Ctrl/Cmd+,`                             | Paramètres                         |
| `Ctrl/Cmd+Tab` / `Ctrl/Cmd+Maj+Tab`      | Onglet suivant / précédent         |
| `Ctrl/Cmd+1…6`                           | Changer d'Orbite                   |
| `Ctrl/Cmd++`, `Ctrl/Cmd+-`, `Ctrl/Cmd+0` | Zoom avant / arrière / reset       |
| `Alt+←`, `Alt+→`                         | Précédent / suivant                |
| `Entrée` / `Ctrl/Cmd+Entrée`             | Ouvrir ici / dans un nouvel onglet |
| `F12`, `Ctrl/Cmd+Maj+I/J`                | Outils de développement            |

Les raccourcis viennent d'une table partagée : le renderer de l'interface les
traite quand celle-ci a le focus, le processus principal quand une vue web l'a.

## Organisation du dépôt

```
apps/browser            application Electron (main, preload, UI React)
  src/main              fenêtre, TabManager, base SQLite, IPC validé
  src/renderer          interface Orbit (React 19 + zustand)
  tests/e2e             suite Playwright sur l'entrée compilée
packages/shared         URL/omnibox/i18n/commandes, types partagés
packages/ipc-contract   schémas Zod + pont preload typé
packages/ui-theme       jetons M3, thèmes, polices, logo, primitives
scripts/generate-icons  générateur SVG/PNG sans dépendance
docs/design.md          conception, architecture et sécurité
BENCHMARKS.md           budgets mesurés
```

Le reste du monorepo (`apps/search-web`, `crates/*`, `services/*`, `eval/`,
`deploy/`, `tests/*`) est réservé aux jalons recherche et anti-pistage.

## Ce qui fonctionne au Jalon 1

- Fenêtre sans cadre, barre de titre personnalisée et contrôles de fenêtre.
- Bande d'onglets (verticale ou horizontale), épinglage, fermeture, création.
- Barre d'adresse : navigation réelle, pages internes, recherche, suggestions.
- Rail d'Orbites : anneaux colorés, dialogue de création, bascule rapide.
- Palette Saut avec navigation au clavier.
- `orbit://home`, `orbit://history`, `orbit://bookmarks`, `orbit://settings`,
  `orbit://search` (page d'attente).
- Historique (recherche, suppression, effacement), favoris, sites fréquents.
- Thèmes (système/clair/sombre/éclipse), 6 accents, 3 langues, mouvement réduit
  et contraste WCAG AA sur les rôles principaux.
- Persistance dans `orbit.db`, écritures différées, restauration de session.
- Popover Shield (coque d'état par site ; le filtrage arrive avec le backend).
- 37 tests unitaires, 7 tests de bout en bout, typecheck et build complets.

## Volontairement absent du Jalon 1

- Moteur de recherche Rust, index et anti-pistage (`crates/*`), vraie page de
  résultats Orbit Search.
- Installateurs/signature (electron-builder), mises à jour, rapports de crash.
- Extensions, synchronisation, profils hors Orbites, groupes d'onglets,
  interface de téléchargements.
- Invitations de permission par site (tout est refusé pour l'instant).

## Sécurité

- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, et un
  preload qui n'expose qu'un pont typé minimal.
- CSP stricte dans le renderer de l'interface ; le contenu web vit dans sa
  propre vue.
- Chaque `invoke` est validé par un schéma Zod et par la fenêtre émettrice ;
  aucune surface `ipcMain.on` générique.
- Les onglets web utilisent des partitions `persist:orbit-<id>` ; la navigation
  est limitée à `http(s)` (et `orbit:` en interne), permissions refusées.

Voir [docs/design.md](docs/design.md) pour le modèle complet et
[BENCHMARKS.md](BENCHMARKS.md) pour les mesures.

## Licence

MIT.
