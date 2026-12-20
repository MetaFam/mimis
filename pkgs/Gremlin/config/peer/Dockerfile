FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
# Makes `$app/tsconfig`, which `tsconfig.json` extends. `prepare` would,
# but the install ignores scripts.
RUN pnpm exec svelte-kit sync
RUN pnpm build:peer

FROM node:24-slim
WORKDIR /app
COPY --from=build /app/build/peer ./
USER node
CMD ["node", "main.js"]
