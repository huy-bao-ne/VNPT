FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY datasets ./datasets
COPY openapi ./openapi
COPY src ./src
COPY deploy/sql/runtime.sql ./deploy/sql/runtime.sql
RUN mkdir -p data && chown node:node data
USER node
COPY web ./web
EXPOSE 3210
CMD ["node", "server.js"]
