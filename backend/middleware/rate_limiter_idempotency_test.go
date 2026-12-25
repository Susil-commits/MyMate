package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestMemoryRateLimiterAndHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	limiter := &memoryLimiter{records: make(map[string][]time.Time)}

	r := gin.New()
	r.GET("/limited", createLimiter("test_rl", 2, time.Minute, limiter), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodGet, "/limited", nil)
		req.RemoteAddr = "10.0.0.1:1234"
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("request %d expected 200, got %d", i+1, w.Code)
		}
		if w.Header().Get("X-RateLimit-Limit") != "2" {
			t.Fatalf("expected X-RateLimit-Limit=2, got %q", w.Header().Get("X-RateLimit-Limit"))
		}
	}

	// 3rd request within window must trigger 429 + Retry-After
	req := httptest.NewRequest(http.MethodGet, "/limited", nil)
	req.RemoteAddr = "10.0.0.1:1234"
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 on exceeded quota, got %d", w.Code)
	}
	if w.Header().Get("Retry-After") == "" {
		t.Fatal("expected Retry-After header on 429 response")
	}
}

func TestIdempotencyReplayAndMissingKey(t *testing.T) {
	gin.SetMode(gin.TestMode)

	calls := 0
	r := gin.New()
	r.POST("/pay", Idempotency(), func(c *gin.Context) {
		calls++
		c.JSON(http.StatusCreated, gin.H{"call": calls})
	})

	// Two calls with the same Idempotency-Key should execute handler once and replay response
	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodPost, "/pay", nil)
		req.Header.Set("Idempotency-Key", "idem-key-test-001")
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusCreated {
			t.Fatalf("attempt %d expected 201, got %d", i+1, w.Code)
		}
	}
	if calls != 1 {
		t.Fatalf("expected handler execution count=1 on idempotent replay, got %d", calls)
	}

	// Different key executes handler again
	req2 := httptest.NewRequest(http.MethodPost, "/pay", nil)
	req2.Header.Set("Idempotency-Key", "idem-key-test-002")
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, req2)
	if calls != 2 {
		t.Fatalf("expected handler execution count=2 for distinct key, got %d", calls)
	}
	if w2.Code != http.StatusCreated {
		t.Fatalf("expected 201 for distinct key, got %d", w2.Code)
	}
}

func TestIdempotency_CrossEndpointIsolationAndMaxKeyLength(t *testing.T) {
	gin.SetMode(gin.TestMode)

	r := gin.New()
	r.POST("/book", Idempotency(), func(c *gin.Context) {
		c.JSON(http.StatusCreated, gin.H{"endpoint": "book"})
	})
	r.POST("/refund", Idempotency(), func(c *gin.Context) {
		c.JSON(http.StatusCreated, gin.H{"endpoint": "refund"})
	})

	req1 := httptest.NewRequest(http.MethodPost, "/book", nil)
	req1.Header.Set("Idempotency-Key", "shared-idem-key-xyz")
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, req1)

	req2 := httptest.NewRequest(http.MethodPost, "/refund", nil)
	req2.Header.Set("Idempotency-Key", "shared-idem-key-xyz")
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, req2)

	if w2.Header().Get("X-Idempotent-Replay") == "true" {
		t.Fatal("expected distinct endpoint NOT to replay response from another endpoint")
	}

	// Oversized key must be rejected with 400
	tooLong := make([]byte, 200)
	for i := range tooLong {
		tooLong[i] = 'a'
	}
	req3 := httptest.NewRequest(http.MethodPost, "/book", nil)
	req3.Header.Set("Idempotency-Key", string(tooLong))
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, req3)
	if w3.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for oversized idempotency key, got %d", w3.Code)
	}
}
