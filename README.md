# Recettes

Application full-stack pour enregistrer et consulter des recettes de cuisine.

## Stack

- Frontend: React + Vite + TypeScript
- Backend: Express + TypeScript
- Base de donnees: PostgreSQL via Prisma

## Demarrage

1. Copier `.env.example` vers `.env` et ajuster `DATABASE_URL`.
2. Installer les dependances avec `yarn install`.
3. Generer la migration initiale avec `yarn prisma:migrate --name init`.
4. Lancer l'application avec `yarn dev`.

L'API demarre sur `http://localhost:4000` et le frontend sur `http://localhost:5173`.

## Donnees et recettes

Les recettes sont stockees dans PostgreSQL et gerees depuis l'application. Le demarrage du serveur ne depend d'aucun fichier de recettes local.

## Images et sources

Les recettes peuvent stocker une image téléversée et l'URL de leur recette d'origine. Les images acceptées sont JPEG, PNG, WebP et GIF, jusqu'à 8 Mo. Le serveur les conserve dans le dossier défini par `UPLOADS_DIRECTORY` (par défaut `uploads/`) et les sert sous `/uploads/`.

Chaque recette a aussi un statut de suivi : non faite, à faire ou faite. Un utilisateur connecté peut cliquer sur le statut pour passer au suivant.

Les recettes acceptent des tags libres, par exemple « dessert », « végétarien » ou « gâteau ». Saisissez un tag par ligne; les tags sont également pris en compte dans la recherche.

Pour que les images restent disponibles après un redéploiement Dokku, configurez un répertoire persistant monté dans `/app/uploads` et définissez `UPLOADS_DIRECTORY=/app/uploads` pour l'application `recettes`. Le volume doit être accessible en écriture par l'utilisateur du conteneur (`32767:32767`).

## Scripts utiles

- `yarn dev`: demarre le frontend et l'API en mode developpement
- `yarn build`: construit le serveur TypeScript et le frontend Vite
- `yarn prisma:generate`: regenere le client Prisma
- `yarn prisma:migrate --name init`: cree et applique une migration locale
- `yarn db:studio`: ouvre Prisma Studio
