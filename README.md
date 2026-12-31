# Shazam to Playlist (Extension Chrome)

Extension Chrome (Manifest V3) autonome : identifie la musique jouée dans l'onglet actif via Shazam Core (RapidAPI), enregistre ta liste localement et automatise TuneMyMusic jusqu'au choix de la plateforme de destination (Spotify, Apple Music, Deezer, YouTube Music, etc.).

## Installation
1. Télécharge ou clone ce dépôt.
2. Ouvre Chrome et va sur `chrome://extensions/`.
3. Active le **Mode développeur** (en haut à droite).
4. Clique sur **Charger l'extension non empaquetée** et sélectionne ce dossier.

## Configuration (1 fois)
1. Crée un compte gratuit sur [RapidAPI](https://rapidapi.com/) et abonne-toi au plan **Basic (0 $)** de **Shazam Core** (par Tipsters CO).
2. Ouvre l'extension et colle ta **`X-RapidAPI-Key`** (elle reste stockée uniquement dans ton navigateur).

## Utilisation
1. Lance une musique dans un onglet Chrome (YouTube, Twitch, SoundCloud, etc.).
2. Clique sur **Écouter & identifier l'onglet (4s)** : le titre s'ajoute automatiquement à ta liste.
3. Clique sur **Lancer TuneMyMusic** puis choisis ta plateforme et ta playlist de destination.
