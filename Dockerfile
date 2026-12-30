FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY src/components/Icon.tsx ./src/components/Icon.tsx
COPY shared ./shared
COPY feria ./feria
COPY deploy/build-web.mjs ./deploy/
RUN npm run build:feria

FROM deps AS runtime
RUN npm prune --omit=dev --no-audit --no-fund

FROM node:22-alpine AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=runtime /app/node_modules ./node_modules
COPY server ./server
COPY shared ./shared
COPY feria/backend.mjs feria/invitados.mjs feria/fotos.mjs feria/modelo.mjs feria/membresias.mjs feria/piloto.mjs feria/acceso.mjs feria/cuentas.mjs feria/google.mjs ./feria/
COPY feria/cobros.mjs feria/pagos.mjs ./feria/
COPY deploy/config.mjs deploy/api.mjs ./deploy/
USER node
EXPOSE 3000
CMD ["node","deploy/api.mjs"]

FROM nginx:stable-alpine AS web
COPY deploy/web/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist-feria/ /usr/share/nginx/html/
EXPOSE 8080

FROM postgres:17-alpine AS backup
COPY deploy/backup /ops
ENTRYPOINT ["sh","/ops/loop.sh"]

FROM build AS pruebas
COPY server ./server
COPY scripts/carga-feria.mjs scripts/probar-postgres.mjs ./scripts/
COPY deploy/ci/test.sh ./deploy/ci/test.sh
USER node
ENTRYPOINT ["sh","deploy/ci/test.sh"]

FROM api AS release
