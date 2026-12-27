FROM node:22-alpine AS builder
WORKDIR /app
RUN apk add --no-cache openssl libc6-compat unzip
COPY package.json tsconfig.base.json ./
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
RUN npm install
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

FROM node:22-alpine AS runner
WORKDIR /app
RUN apk add --no-cache openssl libc6-compat unzip
ENV NODE_ENV=production
COPY --from=builder /app ./
EXPOSE 5000
CMD ["sh", "-c", "npx prisma migrate deploy && npm run start --workspace=@twiggy/api"]
