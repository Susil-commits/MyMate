# Multi-stage Dockerfile for MyMate Golang Backend
FROM golang:1.26-alpine AS builder

WORKDIR /src

# Install git and TLS certificates for dependency resolution
RUN apk add --no-cache git ca-certificates

# Cache Go modules
COPY backend/go.mod backend/go.sum ./
RUN go mod download && go mod verify

# Copy backend source code (secrets/.env excluded via .dockerignore)
COPY backend/ .

# Ensure optional Kafka CA certificate exists for COPY step
RUN touch /src/ca.pem

# Compile hardened static binary
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-w -s" -o /out/server main.go

# Minimal non-root runtime image
FROM alpine:3.20

RUN apk --no-cache add ca-certificates tzdata && \
    addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

COPY --from=builder /out/server /app/server
COPY --from=builder /src/ca.pem /app/ca.pem

RUN mkdir -p /app/uploads && chown -R appuser:appgroup /app

USER appuser

ENV PORT=5000
ENV APP_ENV=production

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/health || exit 1

CMD ["/app/server"]
