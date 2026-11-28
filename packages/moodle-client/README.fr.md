[English](README.md) · Français

# @studium/moodle-client

Tout ce dont Studium a besoin pour lire le cours Moodle d'une personne : les règles que doit suivre l'adresse d'un site, les appels aux services web de Moodle par le service mobile, les connexions (la connexion mobile de Moodle, qui transforme l'adresse affichée par sa page de lancement en jeton, et celle du plugin Studium, un code à usage unique échangé avec un vérificateur par un écouteur de bouclage sur `127.0.0.1`), le fichier qui garde ce jeton sur l'ordinateur de la personne, et la conversion du HTML de Moodle en texte brut. Seul, il ne fait que lire. Avec le plugin Studium pour Moodle (`local_studium`) sur le site, il appelle aussi les fonctions du plugin : le téléversement d'un brouillon, une ressource Fichier masquée, un test masqué, et la révocation de la clé de cette connexion.

Le paquet n'a aucune dépendance d'exécution (le `fetch` de Node, `node:crypto` et `node:fs`) et n'importe rien de Studium : le serveur MCP et l'extension VS Code l'utilisent tel quel. Le jeton ne quitte jamais l'objet client qui le détient : il ne circule que dans le corps des requêtes POST et n'apparaît dans aucun message, journal ni URL.

Ses tests ne parlent qu'à un faux Moodle (`src/fake-moodle.ts`, exporté sous `@studium/moodle-client/fake-moodle`) qui écoute sur l'adresse de bouclage et répond comme Moodle 5.3, plugin compris.

```bash
pnpm --filter @studium/moodle-client test
```
