---
name: quitoque-recettes
description: Récupère les recettes de la box Quitoque commandée pour la semaine en cours et les ajoute à l'application Recettes avec le tag Quitoque.
---

# Importer la box Quitoque de la semaine

Utiliser ce skill lorsqu'on demande d'importer dans l'application Recettes les recettes de la semaine actuellement affichée dans l'historique Quitoque.

## Procédure

1. Lancer `node .claude/skills/quitoque-recettes/scripts/import-week.mjs` pour afficher un aperçu, ou ajouter `--apply` pour importer.
2. Le script ouvre un profil Chromium local dédié. Si Quitoque demande une connexion, l'utilisateur se connecte dans la fenêtre du navigateur, puis appuie sur Entrée dans le terminal. Ne jamais demander, enregistrer ou transmettre son mot de passe ou code de vérification.
3. Le script cherche, dans « Mes box commandées », une box datée du lundi au dimanche de la semaine courante (heure de Paris). Il lit son récapitulatif et récupère uniquement le nombre de recettes annoncé; les articles du marché ne sont pas des recettes et sont ignorés. S'il n'y a pas de box cette semaine, il s'arrête sans importer une autre semaine.
4. Il lit les ingrédients et les étapes affichés sur les fiches recette, puis affiche les titres et les données extraites. Sans `--apply`, aucune écriture n'est faite.
5. Avec `--apply`, le script insère les recettes dans PostgreSQL par SSH vers `ubuntu@sidoine.net`, via `dokku postgres:connect recettes`. Les recettes nouvelles reçoivent le tag `Quitoque` et le statut « à faire ». Si le slug existe déjà, il actualise le contenu source et ajoute les tags manquants tout en conservant le statut et les tags déjà présents.
6. Relire les résultats par l'API du site et annoncer le nombre ajouté ou déjà présent. Ne jamais faire de seed global ni modifier la sélection ou la commande Quitoque.

Pour remettre au nouveau format toutes les recettes déjà enregistrées avec le tag `Quitoque`, lancer `node .claude/skills/quitoque-recettes/scripts/import-week.mjs --refresh` pour l'aperçu, puis ajouter `--apply` pour les mettre à jour. Ce mode relit leurs URL source depuis PostgreSQL, récupère les fiches Quitoque et actualise les ingrédients, étapes, image, portions, temps et tags de source, en préservant le statut et les tags déjà présents.

Le profil de connexion est stocké hors du dépôt, dans `%LOCALAPPDATA%\Recettes\quitoque-profile` sous Windows ou `~/.local/share/recettes/quitoque-profile` ailleurs. Il ne contient pas le mot de passe du compte, mais le navigateur peut conserver une session Quitoque; protéger ce profil comme une session connectée.
