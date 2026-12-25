package utils

import (
	"context"
	"fmt"
	"log"
	"os"
	"sync"
	"time"

	"mymate-backend/config"

	"go.mongodb.org/mongo-driver/v2/bson"
)

var (
	cronStopCh chan struct{}
	cronMu     sync.Mutex
)

func StartCronJobs() {
	cronMu.Lock()
	defer cronMu.Unlock()

	if cronStopCh != nil {
		return
	}
	cronStopCh = make(chan struct{})
	stopCh := cronStopCh

	go func() {
		ticker := time.NewTicker(1 * time.Hour)
		defer ticker.Stop()

		for {
			select {
			case <-stopCh:
				log.Println("[Cron] Background cron jobs stopped.")
				return
			case <-ticker.C:
				cleanStaleBookings()
			}
		}
	}()

	log.Println("[Cron] Background cron jobs initialized.")
}

func StopCronJobs() {
	cronMu.Lock()
	defer cronMu.Unlock()
	if cronStopCh != nil {
		close(cronStopCh)
		cronStopCh = nil
	}
}

func cleanStaleBookings() {
	if config.DB == nil {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	// Distributed leader lock across pods so only one replica executes hourly cleanup
	hostname, _ := os.Hostname()
	lockOwner := fmt.Sprintf("%s-%d", hostname, time.Now().UnixNano())
	acquired, err := config.AcquireLock(ctx, "lock:cron:stale_bookings", lockOwner, 50*time.Minute)
	if err != nil || !acquired {
		return
	}
	defer func() {
		relCtx, relCancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer relCancel()
		config.ReleaseLock(relCtx, "lock:cron:stale_bookings", lockOwner)
	}()

	twentyFourHoursAgo := time.Now().Add(-24 * time.Hour)

	// Cancel unpaid pending bookings created >24h ago whose scheduled start date has already passed
	filter := bson.D{
		{Key: "status", Value: "pending"},
		{Key: "paymentStatus", Value: bson.D{{Key: "$ne", Value: "paid"}}},
		{Key: "createdAt", Value: bson.D{{Key: "$lt", Value: twentyFourHoursAgo}}},
		{Key: "startDate", Value: bson.D{{Key: "$lt", Value: time.Now()}}},
	}

	update := bson.D{
		{Key: "$set", Value: bson.D{
			{Key: "status", Value: "cancelled"},
			{Key: "cancellationReason", Value: "Auto-cancelled due to driver inactivity"},
			{Key: "updatedAt", Value: time.Now()},
		}},
	}

	res, err := config.DB.Collection("bookings").UpdateMany(ctx, filter, update)
	if err != nil {
		log.Printf("[Cron Error] Failed to auto-cancel stale bookings: %v", err)
		return
	}

	if res.ModifiedCount > 0 {
		log.Printf("[Cron] Auto-cancelled %d stale pending bookings.", res.ModifiedCount)
	}
}
