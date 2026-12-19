# Build stage: install everything (incl. Vite/Tailwind) and build client + server
FROM node:22-alpine AS build
WORKDIR /opt/higherorlower
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --non-interactive
COPY . .
RUN yarn build

# Runtime stage: production dependencies and built output only
FROM node:22-alpine
WORKDIR /opt/higherorlower
ENV NODE_ENV=production PORT=8080
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production --non-interactive && yarn cache clean
COPY config.json ./
COPY --from=build /opt/higherorlower/dist ./dist
COPY --from=build /opt/higherorlower/public ./public
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
