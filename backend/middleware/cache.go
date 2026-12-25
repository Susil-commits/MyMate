package middleware

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"math/rand"
	"net/http"
	"time"

	"mymate-backend/config"

	"github.com/gin-gonic/gin"
)

const maxCachedBodyBytes = 512 * 1024 // 512 KB cap per cached response

type bodyLogWriter struct {
	gin.ResponseWriter
	body     *bytes.Buffer
	maxBytes int
	overflow bool
}

func (w *bodyLogWriter) Write(b []byte) (int, error) {
	if !w.overflow {
		if w.maxBytes > 0 && w.body.Len()+len(b) > w.maxBytes {
			w.overflow = true
			w.body.Reset()
		} else {
			w.body.Write(b)
		}
	}
	return w.ResponseWriter.Write(b)
}

func ClearCachePrefix(prefix string) {
	if config.RedisClient == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var cursor uint64
	for {
		keys, nextCursor, err := config.RedisClient.Scan(ctx, cursor, prefix+"*", 100).Result()
		if err != nil {
			log.Printf("[Cache Error] Scan error: %v", err)
			break
		}
		if len(keys) > 0 {
			_ = config.RedisClient.Del(ctx, keys...).Err()
		}
		cursor = nextCursor
		if cursor == 0 {
			break
		}
	}
}

func CacheMiddleware(prefix string, durationSeconds int) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Method != "GET" || config.RedisClient == nil {
			c.Next()
			return
		}

		uri := c.Request.RequestURI
		if len(uri) > 256 {
			sum := sha256.Sum256([]byte(uri))
			uri = "h:" + hex.EncodeToString(sum[:16])
		}
		key := prefix + "_" + uri

		getCtx, getCancel := context.WithTimeout(context.Background(), 2*time.Second)
		cached, err := config.RedisClient.Get(getCtx, key).Result()
		getCancel()
		if err == nil && cached != "" {
			c.Header("Content-Type", "application/json; charset=utf-8")
			c.Header("X-Cache", "HIT")
			c.String(http.StatusOK, cached)
			c.Abort()
			return
		}

		c.Header("X-Cache", "MISS")
		blw := &bodyLogWriter{body: bytes.NewBuffer(nil), ResponseWriter: c.Writer, maxBytes: maxCachedBodyBytes}
		c.Writer = blw

		c.Next()

		if !blw.overflow && c.Writer.Status() >= 200 && c.Writer.Status() < 300 {
			bodyBytes := blw.body.Bytes()
			if len(bodyBytes) > 0 {
				var js json.RawMessage
				if json.Unmarshal(bodyBytes, &js) == nil {
					baseDuration := time.Duration(durationSeconds) * time.Second
					// Add 0-20% randomized jitter to prevent cache stampede / thundering herd
					jitter := time.Duration(rand.Int63n(int64(baseDuration/5) + 1))
					setCtx, setCancel := context.WithTimeout(context.Background(), 2*time.Second)
					_ = config.RedisClient.Set(setCtx, key, string(bodyBytes), baseDuration+jitter).Err()
					setCancel()
				}
			}
		}
	}
}
