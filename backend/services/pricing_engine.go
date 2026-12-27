package services

import (
	"context"
	"encoding/json"
	"math"
	"sync"
	"time"

	"mymate-backend/config"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type supplyDemandCache struct {
	ActiveDrivers  int64 `json:"activeDrivers"`
	ActiveBookings int64 `json:"activeBookings"`
}

func getSupplyDemandCounts(ctx context.Context) (int64, int64, bool) {
	const cacheKey = "pricing:supply_demand"
	if config.RedisClient != nil {
		if raw, err := config.RedisClient.Get(ctx, cacheKey).Result(); err == nil && raw != "" {
			var cached supplyDemandCache
			if json.Unmarshal([]byte(raw), &cached) == nil {
				return cached.ActiveDrivers, cached.ActiveBookings, true
			}
		}
	}

	var (
		activeDrivers  int64
		activeBookings int64
		err1           error
		err2           error
		wg             sync.WaitGroup
	)
	wg.Add(2)
	go func() {
		defer wg.Done()
		activeDrivers, err1 = config.DB.Collection("drivers").CountDocuments(ctx, bson.D{
			{Key: "isActive", Value: true},
			{Key: "kycStatus", Value: "approved"},
			{Key: "deletedAt", Value: nil},
		})
	}()
	go func() {
		defer wg.Done()
		activeBookings, err2 = config.DB.Collection("bookings").CountDocuments(ctx, bson.D{
			{Key: "status", Value: bson.D{{Key: "$in", Value: bson.A{"pending", "ongoing", "accepted"}}}},
		})
	}()
	wg.Wait()
	if err1 != nil || err2 != nil {
		return 0, 0, false
	}

	if config.RedisClient != nil {
		if bytesData, err := json.Marshal(supplyDemandCache{
			ActiveDrivers:  activeDrivers,
			ActiveBookings: activeBookings,
		}); err == nil {
			_ = config.RedisClient.Set(ctx, cacheKey, string(bytesData), 30*time.Second).Err()
		}
	}
	return activeDrivers, activeBookings, true
}

func CalculateDynamicSurge(start time.Time) float64 {
	baseMultiplier := 1.0

	// 1. Time-based surge
	hour := start.Hour()
	if (hour >= 8 && hour <= 10) || (hour >= 17 && hour <= 19) {
		baseMultiplier += 0.5 // Peak rush hours (+50%)
	} else if hour >= 23 || hour < 5 {
		baseMultiplier += 0.25 // Late-night (+25%)
	}

	// 2. Cached Supply vs Demand ratio
	if config.DB != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()

		activeDrivers, activeBookings, ok := getSupplyDemandCounts(ctx)
		if ok {
			if activeDrivers == 0 && activeBookings > 0 {
				baseMultiplier += 1.0
			} else if activeDrivers > 0 {
				ratio := float64(activeBookings) / float64(activeDrivers)
				if ratio > 2.0 {
					baseMultiplier += 0.8
				} else if ratio > 1.0 {
					baseMultiplier += 0.4
				} else if ratio > 0.5 {
					baseMultiplier += 0.1
				}
			}
		}
	}

	return math.Min(baseMultiplier, 3.0)
}
