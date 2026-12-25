package socket

import (
	"math"
	"sync"
	"testing"
	"time"

	"mymate-backend/utils"
)

func TestIsValidCoordinate(t *testing.T) {
	cases := []struct {
		name string
		lat  float64
		lng  float64
		want bool
	}{
		{"valid delhi", 28.6139, 77.2090, true},
		{"valid origin", 0, 0, true},
		{"lat too high", 91, 77, false},
		{"lng too low", 28, -181, false},
		{"NaN lat", math.NaN(), 77, false},
		{"Inf lng", 28, math.Inf(1), false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := isValidCoordinate(tc.lat, tc.lng); got != tc.want {
				t.Errorf("isValidCoordinate(%v, %v) = %v, want %v", tc.lat, tc.lng, got, tc.want)
			}
		})
	}
}

func TestHubConcurrentBroadcastAndUnregisterNoPanic(t *testing.T) {
	h := &Hub{
		rooms:       make(map[string]map[*Client]bool),
		clients:     make(map[*Client]bool),
		driverConns: make(map[string]int),
		stopCh:      make(chan struct{}),
	}

	var wg sync.WaitGroup
	for i := 0; i < 50; i++ {
		c := &Client{
			send:         make(chan []byte, 4),
			claims:       &utils.JWTClaims{ID: "u1", Role: "user"},
			rooms:        make(map[string]bool),
			authBookings: make(map[string]time.Time),
		}
		h.register(c)
		h.JoinRoom(c, "room_1")

		wg.Add(2)
		go func(client *Client) {
			defer wg.Done()
			for j := 0; j < 20; j++ {
				h.broadcastLocal("room_1", "ping", map[string]int{"j": j})
			}
		}(c)
		go func(client *Client) {
			defer wg.Done()
			h.unregister(client)
		}(c)
	}
	wg.Wait()
}
