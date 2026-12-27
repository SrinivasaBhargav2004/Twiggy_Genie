FROM node:22-slim AS builder
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates unzip python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json tsconfig.base.json ./
COPY prisma ./prisma
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/guardrails/package.json ./packages/guardrails/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/commerce/package.json ./packages/commerce/package.json
COPY packages/mcp-server/package.json ./packages/mcp-server/package.json
COPY packages/mcp-client/package.json ./packages/mcp-client/package.json
COPY packages/agent/package.json ./packages/agent/package.json
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build --workspace=@twiggy/shared \
  && npm run build --workspace=@twiggy/guardrails \
  && npm run build --workspace=@twiggy/database \
  && npm run build --workspace=@twiggy/commerce \
  && npm run build --workspace=@twiggy/mcp-server \
  && npm run build --workspace=@twiggy/mcp-client \
  && npm run build --workspace=@twiggy/agent \
  && npm run build --workspace=@twiggy/api

FROM node:22-slim AS runner
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates unzip && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
COPY --from=builder /app ./
EXPOSE 5000
CMD ["sh", "-c", "npx prisma migrate deploy && npm run start --workspace=@twiggy/api"]
