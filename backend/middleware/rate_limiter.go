package middleware

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"sync"
	"time"

	"mymate-backend/config"

	"github.com/gin-gonic/gin"
)

type memoryLimiter struct {
	mu        sync.Mutex
	records   map[string][]time.Time
	lastSweep time.Time
}

var (
	generalMemoryLimiter = &memoryLimiter{records: make(map[string][]time.Time)}
	authMemoryLimiter    = &memoryLimiter{records: make(map[string][]time.Time)}
	paymentMemoryLimiter = &memoryLimiter{records: make(map[string][]time.Time)}
	twoFactorLimiter     = &memoryLimiter{records: make(map[string][]time.Time)}
	aiMemoryLimiter      = &memoryLimiter{records: make(map[string][]time.Time)}
)

const (
	memLimiterSweepInterval = 30 * time.Second
	memLimiterMaxKeys       = 10000
)

func (m *memoryLimiter) allow(key string, limit int, window time.Duration) (allowed bool, remaining int) {
	m.mu.Lock()
	defer m.mu.Unlock()

	now := time.Now()
	cutoff := now.Add(-window)

	// Rate-limited sweep to prevent O(N^2) CPU freeze under high unique-IP traffic
	if len(m.records) > 500 && now.Sub(m.lastSweep) >= memLimiterSweepInterval {
		m.lastSweep = now
		for k, timestamps := range m.records {
			var rem []time.Time
			for _, t := range timestamps {
				if t.After(cutoff) {
					rem = append(rem, t)
				}
			}
			if len(rem) == 0 {
				delete(m.records, k)
			} else {
				m.records[k] = rem
			}
		}
		if len(m.records) > memLimiterMaxKeys {
			evicted := 0
			for k := range m.records {
				delete(m.records, k)
				evicted++
				if evicted >= len(m.records)/4 {
					break
				}
			}
		}
	}

	var valid []time.Time
	for _, t := range m.records[key] {
		if t.After(cutoff) {
			valid = append(valid, t)
		}
	}

	if len(valid) >= limit {
		m.records[key] = valid
		return false, 0
	}

	valid = append(valid, now)
	m.records[key] = valid
	rem := limit - len(valid)
	if rem < 0 {
		rem = 0
	}
	return true, rem
}

func createLimiter(prefix string, limit int, window time.Duration, mem *memoryLimiter) gin.HandlerFunc {
	return func(c *gin.Context) {
		clientIP := c.ClientIP()
		key := fmt.Sprintf("rl:%s:%s", prefix, clientIP)

		if config.RedisClient != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)

			const rlLua = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call("TTL", KEYS[1])
return {current, ttl}
`
			ttlSec := int64(window.Seconds())
			if ttlSec < 1 {
				ttlSec = 1
			}
			res, err := config.RedisClient.Eval(ctx, rlLua, []string{key}, ttlSec).Int64Slice()
			cancel()
			if err == nil && len(res) == 2 {
				count, remainingTTL := res[0], res[1]
				if remainingTTL < 1 {
					remainingTTL = ttlSec
				}
				c.Header("X-RateLimit-Limit", strconv.Itoa(limit))
				remaining := int64(limit) - count
				if remaining < 0 {
					remaining = 0
				}
				c.Header("X-RateLimit-Remaining", strconv.FormatInt(remaining, 10))
				if count > int64(limit) {
					c.Header("Retry-After", strconv.FormatInt(remainingTTL, 10))
					c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
						"message": "Too many requests. Please try again later.",
					})
					return
				}
				c.Next()
				return
			}
		}

		// In-memory fallback
		allowed, remaining := mem.allow(clientIP, limit, window)
		c.Header("X-RateLimit-Limit", strconv.Itoa(limit))
		c.Header("X-RateLimit-Remaining", strconv.Itoa(remaining))
		if !allowed {
			retryAfter := int64(window.Seconds())
			if retryAfter < 1 {
				retryAfter = 1
			}
			c.Header("Retry-After", strconv.FormatInt(retryAfter, 10))
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
				"message": "Too many requests. Please try again later.",
			})
			return
		}

		c.Next()
	}
}

func GeneralLimiter() gin.HandlerFunc {
	return createLimiter("gen", 120, time.Minute, generalMemoryLimiter)
}

func AuthLimiter() gin.HandlerFunc {
	return createLimiter("auth", 20, time.Minute, authMemoryLimiter)
}

func PaymentLimiter() gin.HandlerFunc {
	return createLimiter("pay", 15, time.Minute, paymentMemoryLimiter)
}

func TwoFactorLimiter() gin.HandlerFunc {
	return createLimiter("2fa", 10, time.Minute, twoFactorLimiter)
}

func AIChatLimiter() gin.HandlerFunc {
	return createLimiter("ai", 30, time.Minute, aiMemoryLimiter)
}
