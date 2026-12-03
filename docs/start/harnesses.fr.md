[English](harnesses.md) · Français

# Connecter votre assistant

Studium fonctionne comme un serveur MCP que votre assistant IA lance sur votre ordinateur. Une fois la
connexion faite, vous pouvez dire « je veux apprendre X avec Studium » : l'assistant prépare, joue et
planifie vos leçons avec les outils de Studium. Cette page vous aide à choisir la page de votre client, puis
montre comment vérifier la connexion.

## Avant de commencer

Le client de l'assistant est appelé *harnais* (voir le [glossaire](../concepts/glossary.fr.md)). Le
serveur dialogue par stdio : il n'ouvre aucun port et n'affiche aucune page web. Une configuration le lance
de l'une de deux façons :

| Façon | Commande | Quand |
|---|---|---|
| Depuis npm | `npx -y studium-mcp` | la façon habituelle ; ne demande que Node 20 ou plus (voir [Installation](installation.fr.md#ajouter-le-serveur-à-votre-assistant)) |
| Depuis un fichier | `node /path/to/studium/apps/studium-vscode/dist/lesson-mcp.cjs` | depuis un clone après `pnpm --filter studium-vscode build`, ou avec un `lesson-mcp.cjs` téléchargé depuis une release (avec son propre chemin) |

Chaque page de client donne d'abord la forme `npx`, puis la forme clone. Remplacez `/path/to/studium` par
le chemin absolu de votre clone. Si `npx` ne peut pas joindre npm, voir
[Où sont les paquets](installation.fr.md#où-sont-les-paquets).

Vous rencontrez d'abord deux variables d'environnement :

| Réglage | Effet |
|---|---|
| `BUNDLES_ROOT` | Laissez-la absente (recommandé) : les leçons vivent dans `~/.studium/library`, la progression dans `~/.studium/data`. Avec `BUNDLES_ROOT=/path/to/studium/fixtures`, vous jouez les leçons de démonstration du dépôt ; les leçons que votre assistant prépare vont toujours dans `~/.studium/library`. |
| `LITELLM_BASE_URL=""` | Aucun modèle juge, même si votre shell en définit un (voir [Modèle juge](../reference/configuration.fr.md#modèle-juge-facultatif)). |

`STUDIUM_EPHEMERAL=1` garde la progression en mémoire seulement, pour une démonstration ou un test. Toutes
les variables sont décrites dans [Configuration](../reference/configuration.fr.md).

Les fichiers de [docs/examples](../examples/) sont des exemples complets, sous la forme clone, qui ajoutent
`BUNDLES_ROOT` pour les leçons de démonstration : [codex.toml](../examples/codex.toml), [mcp.claude.json](../examples/mcp.claude.json),
[mcp.vscode.json](../examples/mcp.vscode.json) et [opencode-v2.json](../examples/opencode-v2.json).
Fusionnez-les dans le fichier de votre client, sans écraser les autres serveurs déjà déclarés.

## Choisir votre client

Avec l'extension Studium pour VS Code, **Studium : Relier un assistant…** relie Mistral Vibe, Codex, Claude Code,
Claude Desktop, Cursor et OpenCode en un clic, sans Node ni terminal : elle écrit une entrée `studium` dans le fichier de chaque
assistant, qui lance le serveur que l'extension contient. Copilot dans VS Code a déjà le serveur. Chaque page
ci-dessous commence par cette voie, puis donne la voie manuelle. Quand l'assistant lance déjà Studium sous un autre nom
(une entrée de développement, une ancienne entrée écrite à la main), la commande le signale après avoir écrit sa propre
entrée : l'assistant listerait chaque outil de Studium deux fois, gardez-en un. Elle ne retire jamais une entrée qu'elle
n'a pas écrite.

| Client | Où vit sa configuration | Page |
|---|---|---|
| Codex | **Studium : Relier un assistant…** dans VS Code (sans Node), ou `~/.codex/config.toml`, ou `codex mcp add` | [Connecter Codex](codex.fr.md) |
| Claude Code | **Studium : Relier un assistant…** dans VS Code (sans Node), le plugin `studium`, `claude mcp add`, ou `.mcp.json` à la racine du projet | [Connecter Claude Code](claude-code.fr.md) |
| Copilot dans VS Code | `.vscode/mcp.json` | [Connecter Copilot dans VS Code](copilot.fr.md) |
| OpenCode | **Studium : Relier un assistant…** dans VS Code (sans Node), ou `opencode.jsonc` à la racine du projet | [Connecter OpenCode](opencode.fr.md) |
| Cursor | **Studium : Relier un assistant…** dans VS Code (sans Node), ou `.cursor/mcp.json` ou `~/.cursor/mcp.json` | [Connecter Cursor](cursor.fr.md) |
| Mistral Vibe | **Studium : Relier un assistant…** ou **Studium : Relier Mistral Vibe** dans VS Code (sans Node), ou `~/.vibe/config.toml`, ou `vibe mcp add` | [Connecter Mistral Vibe](vibe.fr.md) |
| Claude Desktop | **Studium : Relier un assistant…** dans VS Code (sans Node), ou `claude_desktop_config.json` | [ci-dessous](#claude-desktop) |
| Un script ou un client sur mesure | aucune configuration MCP | [API HTTP](../reference/http-api.fr.md) et [canal fichiers](../reference/agentic-session-protocol.fr.md) |

## Claude Desktop

**À partir de Studium 0.6.8, le plus simple :** téléchargez `studium-vX.Y.Z.mcpb` depuis la
[dernière version](https://github.com/HolobiomicsLab/Studium/releases/latest), double-cliquez dessus et choisissez
**Installer** dans Claude Desktop. Claude Desktop lance le serveur avec le Node qu'il contient : ni Node, ni VS Code, ni
fichier à modifier. Le paquet contient « Découvrir Studium » ; demandez à Claude « je veux apprendre X avec Studium ».
Son manifeste et le serveur qu'il lance sont vérifiés à la construction de la version ; l'installer dans Claude Desktop
n'a pas encore été essayé.

Sinon, Claude Desktop lit `claude_desktop_config.json`, dans `~/Library/Application Support/Claude/` sous macOS et
dans `%APPDATA%\Claude\` sous Windows. Avec l'extension Studium pour VS Code, **Studium : Relier un assistant…** avec
**Claude Desktop** coché écrit l'entrée pour vous, sans Node ; quittez puis rouvrez Claude Desktop. Vérifié le
26 novembre 2026 sous macOS : l'entrée écrite a lancé le serveur avec ses 40 outils ; Claude Desktop lui-même n'a
pas encore été essayé. À la main, fusionnez ceci dans le fichier, puis redémarrez l'application :

```json
{
  "mcpServers": {
    "studium": {
      "command": "npx",
      "args": ["-y", "studium-mcp"],
      "env": { "LITELLM_BASE_URL": "" }
    }
  }
}
```

Depuis un clone, utilisez `"command": "node"` et `"args": ["/path/to/studium/apps/studium-vscode/dist/lesson-mcp.cjs"]`.

## Vérifier la connexion

Une entrée de configuration, ou un skill découvert par le client, ne prouve pas que le serveur est
connecté. Demandez :

```text
Appelle l'outil Studium get_server_info et donne-moi la version, la date du build, le nombre d'outils et
si ma progression est durable. Appelle ensuite get_study_plan.
```

La réponse doit annoncer 47 outils (25 de leçon, 5 d'étude, 3 de rédaction, 3 pour l'enseignant, 1 de formulaires, 3 de panneau, 1 d'accompagnement, 6 pour Moodle ; voir
[Outils MCP](../reference/mcp-tools.fr.md)) et `persistence.durable: true`. Si `durable` vaut false, la
progression est perdue à l'arrêt du serveur. À la connexion, l'assistant reçoit aussi les instructions de
Studium (montrer chaque `display_markdown` tel quel, attendre votre propre réponse, ne jamais répondre ni
noter à votre place) et deux prompts, `learn` et `review`, dans les clients qui prennent en charge les
prompts MCP.

## Pour aller plus loin

- [Garder des réponses rapides](fast-answers.fr.md) : les choix qui décident du temps d'attente à chaque écran.
- [Skills](skills.fr.md) et [panneaux de leçon](harness-panels.fr.md) pour votre assistant.
- [VS Code](vscode.fr.md) pour le panneau de leçon de l'extension.
- [Dépannage](troubleshooting.fr.md) si la vérification échoue.
