# Build stage: install everything (incl. Vite/Tailwind), test the game rules, build the client
FROM node:22-alpine AS build
WORKDIR /opt/higherorlower
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --non-interactive
COPY . .
RUN node --test test/rules.test.js && yarn build

# Runtime stage: production dependencies, server source and the built client only
FROM node:22-alpine
WORKDIR /opt/higherorlower
ENV NODE_ENV=production PORT=8080
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile --production --non-interactive && yarn cache clean
COPY config.json ./
COPY src ./src
COPY --from=build /opt/higherorlower/public ./public
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
