# One image: the built frontend, the API, and db.db, in the repo's own layout under /app.
# db.db must be in the build context: `python scripts/db_release.py fetch` first (see ADR 0004).

FROM node:22-slim AS front
WORKDIR /app/Front
COPY Front/package.json Front/package-lock.json ./
RUN npm ci
COPY Front/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app/Back
COPY Back/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY Back/ ./
COPY --from=front /app/Front/dist /app/Front/dist
COPY db.db /app/db.db
# The commit this image was built from, for /health (deploy.yml passes it).
ARG COMMIT=""
ENV FOOTBALL_COMMIT=$COMMIT
# Cloud Run sets PORT; 8080 is its default.
ENV PORT=8080
CMD exec uvicorn main:app --host 0.0.0.0 --port $PORT
