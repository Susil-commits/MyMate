package middleware

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"mymate-backend/config"

	"github.com/gin-gonic/gin"
)

type CachedIdempotencyResponse struct {
	StatusCode int               `json:"statusCode"`
	Body       string            `json:"body"`
	Headers    map[string]string `json:"headers"`
}

const (
	maxIdempotencyKeyLen   = 128
	maxIdempotencyBodySize = 256 * 1024 // 256 KB
	idempotencySweepEvery  = 60 * time.Second
)

var (
	memIdempotency       sync.Map
	memIdempotencyMu     sync.Mutex
	lastIdempotencySweep time.Time
)

type memItem struct {
	inFlight  bool
	response  CachedIdempotencyResponse
	expiresAt time.Time
}

func sweepExpiredMemIdempotency(now time.Time) {
	if now.Sub(lastIdempotencySweep) < idempotencySweepEvery {
		return
	}
	lastIdempotencySweep = now
	count := 0
	memIdempotency.Range(func(k, v interface{}) bool {
		count++
		if item, ok := v.(memItem); ok && now.After(item.expiresAt) {
			memIdempotency.Delete(k)
		}
		return true
	})
	if count > 5000 {
		// Safety cap: evict entries if map grows unbounded under memory mode
		evicted := 0
		memIdempotency.Range(func(k, _ interface{}) bool {
			memIdempotency.Delete(k)
			evicted++
			return evicted < 1000
		})
	}
}

func Idempotency() gin.HandlerFunc {
	return func(c *gin.Context) {
		method := c.Request.Method
		if method != "POST" && method != "PUT" && method != "PATCH" {
			c.Next()
			return
		}

		key := c.GetHeader("Idempotency-Key")
		if key == "" {
			key = c.GetHeader("X-Idempotency-Key")
		}
		if key == "" {
			c.Next()
			return
		}
		if len(key) > maxIdempotencyKeyLen {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"message": "Idempotency key exceeds maximum length (128 characters)"})
			return
		}

		userID := "anon"
		if uid, exists := c.Get("userId"); exists {
			if stringer, ok := uid.(interface{ Hex() string }); ok {
				userID = stringer.Hex()
			} else if str, ok := uid.(string); ok {
				userID = str
			}
		} else if uid, exists := c.Get("userID"); exists {
			if stringer, ok := uid.(interface{ Hex() string }); ok {
				userID = stringer.Hex()
			} else if str, ok := uid.(string); ok {
				userID = str
			}
		}
		routeScope := c.FullPath()
		if routeScope == "" {
			routeScope = c.Request.URL.Path
		}
		// Scope by user + HTTP method + route so reusing a key on a different endpoint cannot replay across routes
		cacheKey := "idempotency:" + userID + ":" + method + ":" + routeScope + ":" + key

		useRedis := config.RedisClient != nil
		// 1. Try Redis first with atomic SetNX lock
		if useRedis {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			acquired, err := config.RedisClient.SetNX(ctx, cacheKey, "IN_FLIGHT", 30*time.Second).Result()
			if err != nil {
				cancel()
				useRedis = false
			} else if !acquired {
				val, getErr := config.RedisClient.Get(ctx, cacheKey).Result()
				cancel()
				if getErr == nil && val != "" {
					if val == "IN_FLIGHT" {
						c.AbortWithStatusJSON(http.StatusConflict, gin.H{
							"message": "A request with this idempotency key is currently in progress",
						})
						return
					}
					var cached CachedIdempotencyResponse
					if json.Unmarshal([]byte(val), &cached) == nil {
						for hKey, hVal := range cached.Headers {
							c.Header(hKey, hVal)
						}
						c.Header("X-Idempotent-Replay", "true")
						c.String(cached.StatusCode, cached.Body)
						c.Abort()
						return
					}
				}
			} else {
				cancel()
			}
		}

		if !useRedis {
			// 2. Fall back to atomic in-memory idempotency cache with in-flight lock
			now := time.Now()
			memIdempotencyMu.Lock()
			sweepExpiredMemIdempotency(now)
			if item, ok := memIdempotency.Load(cacheKey); ok {
				m := item.(memItem)
				if now.Before(m.expiresAt) {
					memIdempotencyMu.Unlock()
					if m.inFlight {
						c.AbortWithStatusJSON(http.StatusConflict, gin.H{
							"message": "A request with this idempotency key is currently in progress",
						})
						return
					}
					for hKey, hVal := range m.response.Headers {
						c.Header(hKey, hVal)
					}
					c.Header("X-Idempotent-Replay", "true")
					c.String(m.response.StatusCode, m.response.Body)
					c.Abort()
					return
				}
				memIdempotency.Delete(cacheKey)
			}
			memIdempotency.Store(cacheKey, memItem{
				inFlight:  true,
				expiresAt: now.Add(30 * time.Second),
			})
			memIdempotencyMu.Unlock()
		}

		blw := &bodyLogWriter{body: bytes.NewBuffer(nil), ResponseWriter: c.Writer, maxBytes: maxIdempotencyBodySize}
		c.Writer = blw

		completed := false
		defer func() {
			if !completed {
				if useRedis && config.RedisClient != nil {
					ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
					_ = config.RedisClient.Del(ctx, cacheKey).Err()
					cancel()
				} else {
					memIdempotency.Delete(cacheKey)
				}
			}
		}()

		c.Next()

		if !blw.overflow && c.Writer.Status() >= 200 && c.Writer.Status() < 300 {
			completed = true
			bodyStr := blw.body.String()
			headers := make(map[string]string)
			if ct := c.Writer.Header().Get("Content-Type"); ct != "" {
				headers["Content-Type"] = ct
			}

			cached := CachedIdempotencyResponse{
				StatusCode: c.Writer.Status(),
				Body:       bodyStr,
				Headers:    headers,
			}

			if useRedis && config.RedisClient != nil {
				ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
				bytesData, _ := json.Marshal(cached)
				_ = config.RedisClient.Set(ctx, cacheKey, string(bytesData), 24*time.Hour).Err()
				cancel()
			} else {
				memIdempotency.Store(cacheKey, memItem{
					inFlight:  false,
					response:  cached,
					expiresAt: time.Now().Add(24 * time.Hour),
				})
			}
		}
	}
}
