package middleware

import (
	"net/http"
	"strings"

	"mymate-backend/config"

	"github.com/gin-gonic/gin"
)

func CORSMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		origin := c.Request.Header.Get("Origin")
		var allowedOrigins []string
		isProd := false
		if config.AppConfig != nil {
			allowedOrigins = config.AppConfig.AllowedOrigins
			isProd = config.AppConfig.AppEnv == "production"
		}

		allowed := false
		wildcardMatch := false
		trimmedOrigin := strings.TrimRight(origin, "/")

		if origin == "" {
			allowed = true
		} else {
			for _, o := range allowedOrigins {
				trimmedAllowed := strings.TrimRight(o, "/")
				if trimmedAllowed == trimmedOrigin {
					allowed = true
					break
				}
				if o == "*" {
					allowed = true
					wildcardMatch = true
				}
			}
		}

		if allowed {
			if origin != "" {
				if wildcardMatch && isProd {
					// Never reflect arbitrary origins with Allow-Credentials in production
					c.Header("Access-Control-Allow-Origin", "*")
				} else {
					c.Header("Access-Control-Allow-Origin", origin)
					c.Header("Access-Control-Allow-Credentials", "true")
					c.Header("Vary", "Origin")
				}
			}
			c.Header("Access-Control-Allow-Headers", "Content-Type, Content-Length, Accept-Encoding, X-CSRF-Token, Authorization, accept, origin, Cache-Control, X-Requested-With, Idempotency-Key, X-Idempotency-Key, X-Correlation-Id, X-Request-Id, x-xsrf-token, x-csrf-token")
			c.Header("Access-Control-Allow-Methods", "POST, OPTIONS, GET, PUT, DELETE, PATCH")
			c.Header("Access-Control-Expose-Headers", "Content-Length, Content-Disposition, XSRF-TOKEN, X-XSRF-TOKEN, X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After, X-Correlation-Id, X-Request-Id, X-Idempotent-Replay, X-Cache")
		}

		if c.Request.Method == "OPTIONS" {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}

		c.Next()
	}
}
