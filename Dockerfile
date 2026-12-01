FROM golang:1.24-alpine AS backend-build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY VERSION ./VERSION
COPY backend ./backend
RUN CATDOC_APP_VERSION="$(cat VERSION)" && CGO_ENABLED=0 go build -trimpath -ldflags="-X main.appVersion=${CATDOC_APP_VERSION}" -o /out/cat-doc ./backend/cmd/cat-doc

FROM node:24-alpine AS frontend-build
WORKDIR /src/frontend
COPY frontend/package.json ./
RUN npm install
COPY frontend/ ./
# vite.config.ts reads ../config.example.yaml when config.yaml is absent
COPY config.example.yaml /src/
COPY VERSION /src/VERSION
RUN npm run build

FROM alpine:3.21
RUN apk add --no-cache ca-certificates git
WORKDIR /app
COPY --from=backend-build /out/cat-doc ./cat-doc
COPY --from=frontend-build /src/frontend/dist ./frontend/dist
COPY documentation ./documentation
# The git history of the repository powers the document history: last change, versions and diff.
# Build from a full clone (no shallow fetch), otherwise older versions are missing.
COPY .git ./.git
COPY config.example.yaml ./config.yaml
ENV CATDOC_ADDRESS=:8088
EXPOSE 8088
CMD ["./cat-doc"]
