# DIAPOS — image de production/test du serveur SaaS
# Construction : depuis la racine du dépôt (docker build -t diapos .)
# Le serveur écoute sur $PORT (défaut 8787) et sert :
#   /      → site public (site/)
#   /app/  → éditeur (liste blanche : index.html, app.js, styles.css, saas-bridge.js, saas-bridge.css)
#   /api/… → comptes, projets, facturation, IA

FROM node:22-slim

ENV NODE_ENV=production
# La base SQLite DOIT être hors du dossier servi (garde-fou du serveur) :
# elle vit dans /data, volume à monter en production pour la persistance.
ENV DB_PATH=/data/diapos.db

WORKDIR /srv

# Dépendances serveur d'abord (meilleur cache de build).
COPY server/package.json server/package-lock.json* ./server/
RUN cd server && npm install --omit=dev --no-audit --no-fund

# Code serveur + site public + éditeur (fichiers de la liste blanche).
COPY server ./server
COPY site ./site
COPY index.html app.js styles.css saas-bridge.js saas-bridge.css ./

RUN mkdir -p /data && chown -R node:node /data /srv

USER node
EXPOSE 8787

WORKDIR /srv/server
CMD ["node", "index.js"]
