[English](README.md) · Français

# @studium/moodle-client

Tout ce dont Studium a besoin pour lire le cours Moodle d'une personne : les règles que doit suivre l'adresse d'un site, les appels aux services web de Moodle par le service mobile, la connexion qui transforme l'adresse affichée par la page de lancement de Moodle en jeton, le fichier qui garde ce jeton sur l'ordinateur de la personne, et la conversion du HTML de Moodle en texte brut. Il ne fait que lire : rien n'est écrit dans Moodle.

Le paquet n'a aucune dépendance d'exécution (le `fetch` de Node, `node:crypto` et `node:fs`) et n'importe rien de Studium : le serveur MCP et l'extension VS Code l'utilisent tel quel. Le jeton ne quitte jamais l'objet client qui le détient : il ne circule que dans le corps des requêtes POST et n'apparaît dans aucun message, journal ni URL.

Ses tests ne parlent qu'à un faux Moodle (`src/fake-moodle.ts`, exporté sous `@studium/moodle-client/fake-moodle`) qui écoute sur l'adresse de bouclage et répond comme Moodle 5.3.

```bash
pnpm --filter @studium/moodle-client test
```
