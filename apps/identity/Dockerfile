FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json ./
RUN npm install --production=false 2>&1 | tail -20

FROM node:22-alpine
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build 2>&1 | tail -20
EXPOSE 3001
CMD ["npm","start"]
