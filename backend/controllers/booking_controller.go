package controllers

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"

	"mymate-backend/config"
	"mymate-backend/models"
	"mymate-backend/services"
	"mymate-backend/socket"
	"mymate-backend/telemetry"
	"mymate-backend/utils"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

var validBookingStatuses = map[string]bool{
	"pending":   true,
	"accepted":  true,
	"ongoing":   true,
	"completed": true,
	"cancelled": true,
	"rejected":  true,
}

func isValidLatLng(p *models.LatLng) bool {
	if p == nil {
		return true
	}
	return !math.IsNaN(p.Lat) && !math.IsInf(p.Lat, 0) &&
		!math.IsNaN(p.Lng) && !math.IsInf(p.Lng, 0) &&
		p.Lat >= -90 && p.Lat <= 90 && p.Lng >= -180 && p.Lng <= 180
}

type CreateBookingInput struct {
	DriverID          string         `json:"driverId" binding:"required"`
	HireType          string         `json:"hireType" binding:"required"`
	StartDate         string         `json:"startDate" binding:"required"`
	EndDate           string         `json:"endDate"`
	PickupLocation    string         `json:"pickupLocation" binding:"required"`
	PickupCoordinates *models.LatLng `json:"pickupCoordinates"`
	DropLocation      string         `json:"dropLocation"`
	DropCoordinates   *models.LatLng `json:"dropCoordinates"`
	Stops             []string       `json:"stops"`
	Purpose           string         `json:"purpose" binding:"required"`
	PromoCode         string         `json:"promoCode"`
	IsRecurring       bool           `json:"isRecurring"`
	RecurringPattern  string         `json:"recurringPattern"`
	RecurringEndDate  string         `json:"recurringEndDate"`
	OrganizationID    string         `json:"organizationId"`
	CostCenter        string         `json:"costCenter"`
}

const (
	maxStartOTPAttempts = 5
	startOTPLockWindow  = 10 * time.Minute
)

type otpAttemptEntry struct {
	count     int
	expiresAt time.Time
}

var (
	memOTPAttempts   = make(map[string]otpAttemptEntry)
	memOTPAttemptsMu sync.Mutex
)

func isStartOTPLocked(ctx context.Context, bookingID string) bool {
	key := "otp_fail:" + bookingID
	if config.RedisClient != nil {
		n, err := config.RedisClient.Get(ctx, key).Int()
		if err == nil {
			return n >= maxStartOTPAttempts
		}
	}
	memOTPAttemptsMu.Lock()
	defer memOTPAttemptsMu.Unlock()
	entry, ok := memOTPAttempts[bookingID]
	if !ok {
		return false
	}
	if time.Now().After(entry.expiresAt) {
		delete(memOTPAttempts, bookingID)
		return false
	}
	return entry.count >= maxStartOTPAttempts
}

func recordStartOTPFailure(ctx context.Context, bookingID string) int {
	key := "otp_fail:" + bookingID
	if config.RedisClient != nil {
		const lua = `
local c = redis.call("INCR", KEYS[1])
if c == 1 then redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1])) end
return c
`
		if n, err := config.RedisClient.Eval(ctx, lua, []string{key}, int64(startOTPLockWindow.Seconds())).Int(); err == nil {
			return n
		}
	}
	memOTPAttemptsMu.Lock()
	defer memOTPAttemptsMu.Unlock()
	now := time.Now()
	if len(memOTPAttempts) > 5000 {
		for k, v := range memOTPAttempts {
			if now.After(v.expiresAt) {
				delete(memOTPAttempts, k)
			}
		}
	}
	entry := memOTPAttempts[bookingID]
	if now.After(entry.expiresAt) {
		entry = otpAttemptEntry{count: 0, expiresAt: now.Add(startOTPLockWindow)}
	}
	entry.count++
	memOTPAttempts[bookingID] = entry
	return entry.count
}

func clearStartOTPFailures(ctx context.Context, bookingID string) {
	if config.RedisClient != nil {
		_ = config.RedisClient.Del(ctx, "otp_fail:"+bookingID).Err()
	}
	memOTPAttemptsMu.Lock()
	delete(memOTPAttempts, bookingID)
	memOTPAttemptsMu.Unlock()
}

func generateStartOTP() string {
	var b [4]byte
	if _, err := rand.Read(b[:]); err == nil {
		n := binary.BigEndian.Uint32(b[:]) % 9000
		return fmt.Sprintf("%04d", 1000+n)
	}
	return fmt.Sprintf("%04d", 1000+(time.Now().UnixNano()%9000))
}

func parseBookingTime(raw string) (time.Time, error) {
	s := strings.TrimSpace(raw)
	layouts := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02T15:04:05.000Z",
		"2006-01-02T15:04:05",
		"2006-01-02T15:04",
		"2006-01-02",
	}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, s); err == nil {
			return t, nil
		}
	}
	return time.Time{}, fmt.Errorf("invalid date format")
}

func computeAmount(hireType string, start time.Time, end *time.Time, driver *models.Driver) float64 {
	if hireType == "temporary" {
		hours := 1.0
		if end != nil && end.After(start) {
			hours = math.Max(1.0, math.Ceil(end.Sub(start).Hours()))
		}
		return math.Round(hours*driver.HourlyRate*100) / 100
	}
	days := 30.0
	if end != nil {
		if end.After(start) {
			days = math.Max(1.0, math.Ceil(end.Sub(start).Hours()/24.0))
		} else if end.Format("2006-01-02") == start.Format("2006-01-02") {
			days = 1.0
		}
	}
	return math.Round(days*driver.DailyRate*100) / 100
}

// POST /api/v1/bookings
func CreateBooking(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}

	var input CreateBookingInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Required fields: driverId, hireType, startDate, pickupLocation, purpose"})
		return
	}

	input.HireType = strings.ToLower(strings.TrimSpace(input.HireType))
	if input.HireType != "temporary" && input.HireType != "monthly" && input.HireType != "permanent" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "hireType must be 'temporary', 'monthly', or 'permanent'"})
		return
	}
	if strings.TrimSpace(input.PickupLocation) == "" || strings.TrimSpace(input.Purpose) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Pickup location and purpose are required"})
		return
	}
	if !isValidLatLng(input.PickupCoordinates) || !isValidLatLng(input.DropCoordinates) {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid pickup or drop coordinates"})
		return
	}

	driverObjID, err := bson.ObjectIDFromHex(input.DriverID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid driver ID"})
		return
	}

	start, err := parseBookingTime(input.StartDate)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid startDate format. Expected ISO-8601 or YYYY-MM-DD."})
		return
	}
	if start.Before(time.Now().Add(-6 * time.Hour)) {
		c.JSON(http.StatusBadRequest, gin.H{"message": "startDate cannot be in the past"})
		return
	}

	var end *time.Time
	if strings.TrimSpace(input.EndDate) != "" {
		t, err := parseBookingTime(input.EndDate)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid endDate format. Expected ISO-8601 or YYYY-MM-DD."})
			return
		}
		if t.Before(start) {
			c.JSON(http.StatusBadRequest, gin.H{"message": "endDate cannot be earlier than startDate"})
			return
		}
		end = &t
	}

	userObj, _ := c.Get("user")
	user := userObj.(*models.User)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var driver models.Driver
	err = config.DB.Collection("drivers").FindOne(ctx, bson.M{"_id": driverObjID, "deletedAt": nil}).Decode(&driver)
	if err != nil || driver.KycStatus != "approved" || !driver.IsActive {
		c.JSON(http.StatusNotFound, gin.H{"message": "This driver is not available for booking"})
		return
	}
	if input.HireType == "temporary" && driver.HourlyRate <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Selected driver has not configured a valid hourly rate"})
		return
	}
	if input.HireType != "temporary" && driver.DailyRate <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Selected driver has not configured a valid daily rate"})
		return
	}

	// Prevent duplicate active booking and return existing bookingId for seamless UX
	var existingBooking models.Booking
	if dupErr := config.DB.Collection("bookings").FindOne(ctx, bson.M{
		"user":   user.ID,
		"driver": driver.ID,
		"status": bson.M{"$in": bson.A{"pending", "accepted", "ongoing"}},
	}).Decode(&existingBooking); dupErr == nil {
		c.JSON(http.StatusConflict, gin.H{
			"message":   "You already have an active booking with this driver",
			"bookingId": existingBooking.ID.Hex(),
		})
		return
	}

	// Check conflicting corporate shift rosters for this driver
	effectiveEnd := start.Add(2 * time.Hour)
	if end != nil && end.After(start) {
		effectiveEnd = *end
	} else if input.HireType != "temporary" {
		effectiveEnd = start.AddDate(0, 0, 30)
	}
	shiftConflictCount, _ := config.DB.Collection("shifts").CountDocuments(ctx, bson.M{
		"driverId":  driver.ID,
		"status":    bson.M{"$in": bson.A{"confirmed", "active"}},
		"startDate": bson.M{"$lte": effectiveEnd},
		"endDate":   bson.M{"$gte": start},
	})
	if shiftConflictCount > 0 {
		c.JSON(http.StatusConflict, gin.H{"message": "Driver has a confirmed corporate fleet shift during the requested window"})
		return
	}

	baseAmount := computeAmount(input.HireType, start, end, &driver)
	surgeMultiplier := services.CalculateDynamicSurge(start)
	totalAmount := math.Round(baseAmount*surgeMultiplier*100) / 100
	discountAmount := 0.0
	appliedPromo := ""

	var appliedPromoID *bson.ObjectID
	if input.PromoCode != "" {
		code := strings.ToUpper(strings.TrimSpace(input.PromoCode))
		var promo models.PromoCode
		promoFilter := bson.M{
			"code":       code,
			"isActive":   true,
			"expiryDate": bson.M{"$gt": time.Now()},
			"$or": bson.A{
				bson.M{"usageLimit": nil},
				bson.M{"usageLimit": bson.M{"$lte": 0}},
				bson.M{"$expr": bson.M{"$lt": bson.A{"$usedCount", "$usageLimit"}}},
			},
		}
		promoUpdate := bson.M{
			"$inc": bson.M{"usedCount": 1},
		}
		res := config.DB.Collection("promocodes").FindOneAndUpdate(ctx, promoFilter, promoUpdate)
		if res.Decode(&promo) == nil {
			calcDiscount := (totalAmount * promo.DiscountPercentage) / 100.0
			if promo.MaxDiscount > 0 {
				discountAmount = math.Min(calcDiscount, promo.MaxDiscount)
			} else {
				discountAmount = calcDiscount
			}
			discountAmount = math.Round(discountAmount*100) / 100
			totalAmount = math.Round(math.Max(0.0, totalAmount-discountAmount)*100) / 100
			appliedPromo = promo.Code
			appliedPromoID = &promo.ID
		} else {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid, expired, or usage-exhausted promo code"})
			return
		}
	}

	rollbackPromo := func() {
		if appliedPromoID != nil {
			rvCtx, rvCancel := context.WithTimeout(context.Background(), 5*time.Second)
			_, _ = config.DB.Collection("promocodes").UpdateOne(rvCtx, bson.M{"_id": *appliedPromoID}, bson.M{"$inc": bson.M{"usedCount": -1}})
			rvCancel()
		}
	}

	var orgOID *bson.ObjectID
	if strings.TrimSpace(input.OrganizationID) != "" {
		parsedOrg, oErr := bson.ObjectIDFromHex(strings.TrimSpace(input.OrganizationID))
		if oErr != nil {
			rollbackPromo()
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid organizationId"})
			return
		}
		var org models.Organization
		err = config.DB.Collection("organizations").FindOne(ctx, bson.M{
			"_id": parsedOrg,
			"$or": bson.A{
				bson.M{"adminUser": user.ID},
				bson.M{"members": user.ID},
			},
		}).Decode(&org)
		if err != nil {
			rollbackPromo()
			c.JSON(http.StatusForbidden, gin.H{"message": "You are not a member of that organization"})
			return
		}
		if org.MonthlyBudget > 0 && org.CurrentMonthSpend+totalAmount > org.MonthlyBudget {
			rollbackPromo()
			c.JSON(http.StatusBadRequest, gin.H{"message": "Booking exceeds your organization's remaining monthly budget"})
			return
		}
		orgOID = &parsedOrg
	}

	now := time.Now()
	baseBooking := models.Booking{
		User:               user.ID,
		Driver:             driver.ID,
		HireType:           input.HireType,
		Status:             "pending",
		StartDate:          start,
		EndDate:            end,
		PickupLocation:     strings.TrimSpace(input.PickupLocation),
		PickupCoordinates:  input.PickupCoordinates,
		DropLocation:       strings.TrimSpace(input.DropLocation),
		DropCoordinates:    input.DropCoordinates,
		Stops:              input.Stops,
		Purpose:            strings.TrimSpace(input.Purpose),
		BaseAmount:         baseAmount,
		SurgeMultiplier:    surgeMultiplier,
		TotalAmount:        totalAmount,
		PromoCode:          appliedPromo,
		DiscountAmount:     discountAmount,
		StartOTP:           generateStartOTP(),
		OrganizationID:     orgOID,
		CostCenter:         strings.TrimSpace(input.CostCenter),
		PaymentStatus:      "pending",
		CancellationReason: "",
		CreatedAt:          now,
		UpdatedAt:          now,
	}

	var createdBookings []models.Booking

	if input.IsRecurring && input.RecurringPattern != "" && input.RecurringPattern != "none" && input.RecurringEndDate != "" {
		rEnd, rErr := parseBookingTime(input.RecurringEndDate)
		if rErr != nil {
			if appliedPromoID != nil {
				_, _ = config.DB.Collection("promocodes").UpdateOne(ctx, bson.M{"_id": *appliedPromoID}, bson.M{"$inc": bson.M{"usedCount": -1}})
			}
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid recurringEndDate format"})
			return
		}
		if rEnd.Before(start) {
			if appliedPromoID != nil {
				_, _ = config.DB.Collection("promocodes").UpdateOne(ctx, bson.M{"_id": *appliedPromoID}, bson.M{"$inc": bson.M{"usedCount": -1}})
			}
			c.JSON(http.StatusBadRequest, gin.H{"message": "recurringEndDate must be on or after startDate"})
			return
		}
		randSuffix := make([]byte, 4)
		_, _ = rand.Read(randSuffix)
		groupID := fmt.Sprintf("REC-%d-%s", time.Now().UnixMilli(), hex.EncodeToString(randSuffix))
		currentStart := start
		var currentEnd *time.Time
		if end != nil {
			t := *end
			currentEnd = &t
		}

		for !currentStart.After(rEnd) && len(createdBookings) < 365 {
			b := baseBooking
			b.ID = bson.NewObjectID()
			b.StartDate = currentStart
			b.EndDate = currentEnd
			b.StartOTP = generateStartOTP()
			b.IsRecurring = true
			b.RecurringPattern = input.RecurringPattern
			b.RecurringEndDate = &rEnd
			b.RecurringGroupId = groupID

			createdBookings = append(createdBookings, b)

			if input.RecurringPattern == "daily" {
				currentStart = currentStart.AddDate(0, 0, 1)
				if currentEnd != nil {
					t := currentEnd.AddDate(0, 0, 1)
					currentEnd = &t
				}
			} else if input.RecurringPattern == "weekly" {
				currentStart = currentStart.AddDate(0, 0, 7)
				if currentEnd != nil {
					t := currentEnd.AddDate(0, 0, 7)
					currentEnd = &t
				}
			} else {
				break
			}
		}

		if len(createdBookings) == 0 {
			rollbackPromo()
			c.JSON(http.StatusBadRequest, gin.H{"message": "No bookings could be generated for the selected recurring schedule"})
			return
		}
	} else {
		baseBooking.ID = bson.NewObjectID()
		createdBookings = []models.Booking{baseBooking}
	}

	// Atomically reserve organization monthly budget before inserting bookings
	addedSpend := totalAmount * float64(len(createdBookings))
	if orgOID != nil && addedSpend > 0 {
		budgetRes, bErr := config.DB.Collection("organizations").UpdateOne(ctx,
			bson.M{
				"_id": *orgOID,
				"$or": bson.A{
					bson.M{"monthlyBudget": bson.M{"$lte": 0}},
					bson.M{"monthlyBudget": nil},
					bson.M{"$expr": bson.M{"$lte": bson.A{
						bson.M{"$add": bson.A{"$currentMonthSpend", addedSpend}},
						"$monthlyBudget",
					}}},
				},
			},
			bson.M{"$inc": bson.M{"currentMonthSpend": addedSpend}, "$set": bson.M{"updatedAt": now}},
		)
		if bErr != nil || budgetRes.MatchedCount == 0 {
			rollbackPromo()
			c.JSON(http.StatusBadRequest, gin.H{"message": "Booking exceeds your organization's remaining monthly budget"})
			return
		}
	}

	rollbackBudget := func() {
		if orgOID != nil && addedSpend > 0 {
			rvCtx, rvCancel := context.WithTimeout(context.Background(), 5*time.Second)
			_, _ = config.DB.Collection("organizations").UpdateOne(rvCtx,
				bson.M{"_id": *orgOID},
				bson.M{"$inc": bson.M{"currentMonthSpend": -addedSpend}},
			)
			rvCancel()
		}
	}

	if len(createdBookings) > 1 {
		docs := make([]interface{}, len(createdBookings))
		for i, b := range createdBookings {
			docs[i] = b
		}
		if _, err := config.DB.Collection("bookings").InsertMany(ctx, docs); err != nil {
			rollbackBudget()
			rollbackPromo()
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to create recurring bookings"})
			return
		}
	} else {
		if _, err := config.DB.Collection("bookings").InsertOne(ctx, createdBookings[0]); err != nil {
			rollbackBudget()
			rollbackPromo()
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to create booking"})
			return
		}
	}

	// Track offer count for real acceptance-rate calculation
	_, _ = config.DB.Collection("drivers").UpdateOne(ctx,
		bson.M{"_id": driver.ID},
		bson.M{"$inc": bson.M{"totalOffers": len(createdBookings)}},
	)

	primary := createdBookings[0]

	// Send Notifications & Kafka Events
	notif := models.Notification{
		ID:        bson.NewObjectID(),
		User:      driver.ID,
		UserModel: "Driver",
		Title:     "New Booking Request",
		Message:   fmt.Sprintf("New %s booking request from %s.", input.HireType, user.Name),
		Type:      "booking",
		Link:      "/bookings/" + primary.ID.Hex(),
		CreatedAt: now,
		UpdatedAt: now,
	}
	_ = models.CreateNotification(ctx, config.DB, notif)
	socket.EmitNotification(driver.ID.Hex(), notif)

	socket.BroadcastCluster(driver.ID.Hex(), "new_dispatch_offer", gin.H{
		"bookingId":      primary.ID.Hex(),
		"customerName":   user.Name,
		"pickupLocation": primary.PickupLocation,
		"dropLocation":   primary.DropLocation,
		"hireType":       primary.HireType,
		"totalAmount":    primary.TotalAmount,
		"startDate":      primary.StartDate,
		"expiresIn":      45,
	})

	config.PublishKafkaEvent(config.TopicBookingCreated, primary.ID.Hex(), gin.H{
		"bookingId":   primary.ID.Hex(),
		"driverId":    driver.ID.Hex(),
		"userId":      user.ID.Hex(),
		"hireType":    input.HireType,
		"totalAmount": primary.TotalAmount,
	})

	c.JSON(http.StatusCreated, gin.H{
		"booking":      primary,
		"totalCreated": len(createdBookings),
	})
}

// GET /api/v1/bookings/user
func GetUserBookings(c *gin.Context) {
	userObj, _ := c.Get("user")
	user := userObj.(*models.User)

	status := c.Query("status")
	page := utils.ParseIntDefault(c.Query("page"), 1)
	limit := utils.ClampLimit(c.Query("limit"), 10, 50)
	skip := int64((page - 1) * limit)

	filter := bson.M{"user": user.ID}
	if status != "" {
		filter["status"] = status
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	total, _ := config.DB.Collection("bookings").CountDocuments(ctx, filter)
	findOpts := options.Find().SetSort(bson.D{{Key: "createdAt", Value: -1}}).SetSkip(skip).SetLimit(int64(limit))
	cursor, err := config.DB.Collection("bookings").Find(ctx, filter, findOpts)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Query error"})
		return
	}
	defer cursor.Close(ctx)

	var bookings []models.Booking
	_ = cursor.All(ctx, &bookings)

	// Batch populate driver summaries (O(1) database query instead of O(N) sequential queries)
	if len(bookings) > 0 {
		driverIDMap := make(map[bson.ObjectID]bool)
		for _, b := range bookings {
			if !b.Driver.IsZero() {
				driverIDMap[b.Driver] = true
			}
		}
		var driverIDs []bson.ObjectID
		for id := range driverIDMap {
			driverIDs = append(driverIDs, id)
		}

		if len(driverIDs) > 0 {
			driverCursor, dErr := config.DB.Collection("drivers").Find(ctx, bson.M{"_id": bson.M{"$in": driverIDs}})
			if dErr == nil {
				var drivers []models.Driver
				if driverCursor.All(ctx, &drivers) == nil {
					driverMap := make(map[bson.ObjectID]*models.DriverSummary)
					for _, d := range drivers {
						driverMap[d.ID] = &models.DriverSummary{
							ID:            d.ID,
							Name:          d.Name,
							Phone:         d.Phone,
							Email:         d.Email,
							Locality:      d.Locality,
							Avatar:        d.Avatar,
							AverageRating: d.AverageRating,
						}
					}
					for i := range bookings {
						if summary, ok := driverMap[bookings[i].Driver]; ok {
							bookings[i].DriverObj = summary
						}
					}
				}
				driverCursor.Close(ctx)
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"bookings":   bookings,
		"pagination": utils.BuildPagination(total, page, limit),
	})
}

// GET /api/v1/bookings/driver
func GetDriverBookings(c *gin.Context) {
	driverObj, _ := c.Get("driver")
	driver := driverObj.(*models.Driver)

	status := c.Query("status")
	page := utils.ParseIntDefault(c.Query("page"), 1)
	limit := utils.ClampLimit(c.Query("limit"), 10, 50)
	skip := int64((page - 1) * limit)

	filter := bson.M{"driver": driver.ID}
	if status != "" {
		filter["status"] = status
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	total, _ := config.DB.Collection("bookings").CountDocuments(ctx, filter)
	findOpts := options.Find().SetSort(bson.D{{Key: "createdAt", Value: -1}}).SetSkip(skip).SetLimit(int64(limit))
	cursor, err := config.DB.Collection("bookings").Find(ctx, filter, findOpts)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Query error"})
		return
	}
	defer cursor.Close(ctx)

	var bookings []models.Booking
	_ = cursor.All(ctx, &bookings)

	// Batch populate user summaries (O(1) database query instead of O(N) sequential queries)
	if len(bookings) > 0 {
		userIDMap := make(map[bson.ObjectID]bool)
		for _, b := range bookings {
			if !b.User.IsZero() {
				userIDMap[b.User] = true
			}
		}
		var userIDs []bson.ObjectID
		for id := range userIDMap {
			userIDs = append(userIDs, id)
		}

		if len(userIDs) > 0 {
			userCursor, uErr := config.DB.Collection("users").Find(ctx, bson.M{"_id": bson.M{"$in": userIDs}})
			if uErr == nil {
				var users []models.User
				if userCursor.All(ctx, &users) == nil {
					userMap := make(map[bson.ObjectID]*models.UserSummary)
					for _, u := range users {
						userMap[u.ID] = &models.UserSummary{
							ID:     u.ID,
							Name:   u.Name,
							Phone:  u.Phone,
							Email:  u.Email,
							Avatar: u.Avatar,
						}
					}
					for i := range bookings {
						if summary, ok := userMap[bookings[i].User]; ok {
							bookings[i].UserObj = summary
						}
					}
				}
				userCursor.Close(ctx)
			}
		}
	}

	// Always hide passenger Start OTP from driver list responses, even if user lookup failed
	for i := range bookings {
		bookings[i].StartOTP = ""
	}
	if bookings == nil {
		bookings = []models.Booking{}
	}

	c.JSON(http.StatusOK, gin.H{
		"bookings":   bookings,
		"pagination": utils.BuildPagination(total, page, limit),
	})
}

// GET /api/v1/bookings/driver/stats
func GetDriverStats(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusOK, gin.H{
			"totalBookings":     0,
			"completedBookings": 0,
			"pendingBookings":   0,
			"earnings":          0.0,
		})
		return
	}

	driverObj, _ := c.Get("driver")
	driver := driverObj.(*models.Driver)

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	pipeline := mongo.Pipeline{
		bson.D{{Key: "$match", Value: bson.D{{Key: "driver", Value: driver.ID}}}},
		bson.D{{Key: "$group", Value: bson.D{
			{Key: "_id", Value: nil},
			{Key: "totalBookings", Value: bson.D{{Key: "$sum", Value: 1}}},
			{Key: "completedBookings", Value: bson.D{{Key: "$sum", Value: bson.D{{Key: "$cond", Value: bson.A{bson.D{{Key: "$eq", Value: bson.A{"$status", "completed"}}}, 1, 0}}}}}},
			{Key: "pendingBookings", Value: bson.D{{Key: "$sum", Value: bson.D{{Key: "$cond", Value: bson.A{bson.D{{Key: "$eq", Value: bson.A{"$status", "pending"}}}, 1, 0}}}}}},
			{Key: "earnings", Value: bson.D{{Key: "$sum", Value: bson.D{{Key: "$cond", Value: bson.A{
				bson.D{{Key: "$and", Value: bson.A{
					bson.D{{Key: "$eq", Value: bson.A{"$status", "completed"}}},
					bson.D{{Key: "$eq", Value: bson.A{"$paymentStatus", "paid"}}},
				}}},
				"$totalAmount",
				0,
			}}}}}},
		}}},
	}

	cursor, err := config.DB.Collection("bookings").Aggregate(ctx, pipeline)
	totalBookings := 0
	completedBookings := 0
	pendingBookings := 0
	earnings := 0.0

	if err == nil {
		defer cursor.Close(ctx)
		var stats []struct {
			TotalBookings     int     `bson:"totalBookings"`
			CompletedBookings int     `bson:"completedBookings"`
			PendingBookings   int     `bson:"pendingBookings"`
			Earnings          float64 `bson:"earnings"`
		}
		if cursor.All(ctx, &stats) == nil && len(stats) > 0 {
			totalBookings = stats[0].TotalBookings
			completedBookings = stats[0].CompletedBookings
			pendingBookings = stats[0].PendingBookings
			splitFraction := config.AppConfig.DriverWalletSplitPct
			if splitFraction <= 0 || splitFraction > 1 {
				splitFraction = 0.90
			}
			earnings = math.Round(stats[0].Earnings*splitFraction*100) / 100
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"totalBookings":     totalBookings,
		"completedBookings": completedBookings,
		"pendingBookings":   pendingBookings,
		"earnings":          earnings,
	})
}

// GET /api/v1/bookings/:id
func GetBookingByID(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}

	bObjID, err := bson.ObjectIDFromHex(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var booking models.Booking
	err = config.DB.Collection("bookings").FindOne(ctx, bson.M{"_id": bObjID}).Decode(&booking)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Booking not found"})
		return
	}

	role, _ := c.Get("userRole")
	userID, _ := c.Get("userID")

	isOwner := role == "admin" ||
		(role == "user" && booking.User == userID) ||
		(role == "driver" && booking.Driver == userID)

	if !isOwner {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized to view this booking"})
		return
	}

	if role == "driver" {
		booking.StartOTP = ""
	}

	// Populate User and Driver
	var u models.User
	_ = config.DB.Collection("users").FindOne(ctx, bson.M{"_id": booking.User}).Decode(&u)
	booking.UserObj = &models.UserSummary{
		ID:     u.ID,
		Name:   u.Name,
		Phone:  u.Phone,
		Email:  u.Email,
		Avatar: u.Avatar,
	}

	var d models.Driver
	_ = config.DB.Collection("drivers").FindOne(ctx, bson.M{"_id": booking.Driver}).Decode(&d)
	booking.DriverObj = &models.DriverSummary{
		ID:            d.ID,
		Name:          d.Name,
		Phone:         d.Phone,
		Email:         d.Email,
		Locality:      d.Locality,
		Avatar:        d.Avatar,
		AverageRating: d.AverageRating,
	}

	c.JSON(http.StatusOK, gin.H{"booking": booking})
}

// PUT /api/v1/bookings/:id/status
func UpdateBookingStatus(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}

	bObjID, err := bson.ObjectIDFromHex(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}

	var body struct {
		Status             string `json:"status" binding:"required"`
		CancellationReason string `json:"cancellationReason"`
		OTP                string `json:"otp"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Status is required"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	var booking models.Booking
	err = config.DB.Collection("bookings").FindOne(ctx, bson.M{"_id": bObjID}).Decode(&booking)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Booking not found"})
		return
	}

	role, _ := c.Get("userRole")
	userID, _ := c.Get("userID")

	isOwner := role == "admin" ||
		(role == "user" && booking.User == userID) ||
		(role == "driver" && booking.Driver == userID)

	if !isOwner {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized to update this booking"})
		return
	}

	// State machine validation based on user role and current status
	newStatus := strings.ToLower(strings.TrimSpace(body.Status))
	if !validBookingStatuses[newStatus] {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking status"})
		return
	}
	currentStatus := booking.Status

	validTransition := false
	if role == "admin" {
		validTransition = true
	} else if role == "user" {
		// Users can only cancel pending or accepted bookings
		if newStatus == "cancelled" && (currentStatus == "pending" || currentStatus == "accepted") {
			validTransition = true
		}
	} else if role == "driver" {
		// Drivers can accept or reject pending bookings, mark accepted as ongoing or cancelled, or ongoing as completed
		if currentStatus == "pending" && (newStatus == "accepted" || newStatus == "rejected") {
			validTransition = true
		} else if currentStatus == "accepted" && (newStatus == "ongoing" || newStatus == "cancelled") {
			validTransition = true
		} else if currentStatus == "ongoing" && newStatus == "completed" {
			validTransition = true
		}
	}

	if !validTransition {
		c.JSON(http.StatusBadRequest, gin.H{
			"message": fmt.Sprintf("Invalid status transition from '%s' to '%s' for %s", currentStatus, newStatus, role),
		})
		return
	}

	// Require Start OTP verification with brute-force lockout when driver starts the trip
	if role == "driver" && currentStatus == "accepted" && newStatus == "ongoing" && booking.StartOTP != "" {
		bHex := booking.ID.Hex()
		if isStartOTPLocked(ctx, bHex) {
			c.JSON(http.StatusTooManyRequests, gin.H{"message": "Too many incorrect Start OTP attempts. Please try again in 10 minutes."})
			return
		}
		provided := strings.TrimSpace(body.OTP)
		if subtle.ConstantTimeCompare([]byte(provided), []byte(booking.StartOTP)) != 1 {
			attempts := recordStartOTPFailure(ctx, bHex)
			if attempts >= maxStartOTPAttempts {
				c.JSON(http.StatusTooManyRequests, gin.H{"message": "Too many incorrect Start OTP attempts. Please try again in 10 minutes."})
				return
			}
			c.JSON(http.StatusBadRequest, gin.H{
				"message":           "Invalid or missing 4-digit Start OTP from passenger",
				"remainingAttempts": maxStartOTPAttempts - attempts,
			})
			return
		}
		clearStartOTPFailures(ctx, bHex)
	}

	now := time.Now()
	booking.Status = newStatus
	if body.CancellationReason != "" {
		booking.CancellationReason = body.CancellationReason
	}
	booking.UpdatedAt = now

	setFields := bson.M{
		"status":             booking.Status,
		"cancellationReason": booking.CancellationReason,
		"updatedAt":          now,
	}

	// Refund paid bookings cancelled prior to completion into customer wallet
	originalPaymentStatus := booking.PaymentStatus
	refundedWallet := false
	if (newStatus == "cancelled" || newStatus == "rejected") && originalPaymentStatus == "paid" && currentStatus != "completed" && currentStatus != "ongoing" {
		setFields["paymentStatus"] = "refunded"
		booking.PaymentStatus = "refunded"
		refundedWallet = true
	}

	// Atomic Compare-And-Swap (CAS) update on both status and paymentStatus to eliminate TOCTOU races with payment flows
	res, err := config.DB.Collection("bookings").UpdateOne(ctx,
		bson.M{"_id": booking.ID, "status": currentStatus, "paymentStatus": originalPaymentStatus},
		bson.M{"$set": setFields},
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to update booking status"})
		return
	}
	if res.MatchedCount == 0 {
		c.JSON(http.StatusConflict, gin.H{"message": "Booking status or payment state was updated concurrently. Please refresh."})
		return
	}

	// Side effects after CAS transition
	if refundedWallet && booking.TotalAmount > 0 {
		uRes, uErr := config.DB.Collection("users").UpdateOne(ctx,
			bson.M{"_id": booking.User},
			bson.M{"$inc": bson.M{"walletBalance": booking.TotalAmount}, "$set": bson.M{"updatedAt": now}},
		)
		if uErr != nil || uRes.MatchedCount == 0 {
			telemetry.LogError("CRITICAL: auto-refund wallet credit failed after booking cancellation", uErr, "bookingId", booking.ID.Hex(), "amount", booking.TotalAmount)
		} else {
			_, _ = config.DB.Collection("wallet_transactions").InsertOne(ctx, models.WalletTransaction{
				ID:          bson.NewObjectID(),
				Owner:       booking.User,
				OwnerModel:  "User",
				Type:        "credit",
				Amount:      booking.TotalAmount,
				Description: fmt.Sprintf("Automatic wallet refund for %s booking %s", newStatus, booking.ID.Hex()),
				Booking:     &booking.ID,
				Status:      "completed",
				CreatedAt:   now,
				UpdatedAt:   now,
			})
		}
	}

	if booking.OrganizationID != nil && (newStatus == "cancelled" || newStatus == "rejected") && booking.TotalAmount > 0 {
		_, _ = config.DB.Collection("organizations").UpdateOne(ctx,
			bson.M{"_id": *booking.OrganizationID, "currentMonthSpend": bson.M{"$gte": booking.TotalAmount}},
			bson.M{"$inc": bson.M{"currentMonthSpend": -booking.TotalAmount}, "$set": bson.M{"updatedAt": now}},
		)
	}

	if currentStatus == "pending" && newStatus == "accepted" {
		_, _ = config.DB.Collection("drivers").UpdateOne(ctx,
			bson.M{"_id": booking.Driver},
			bson.M{"$inc": bson.M{"acceptedOffers": 1}, "$set": bson.M{"updatedAt": now}},
		)
	}

	if newStatus == "completed" {
		_, _ = config.DB.Collection("drivers").UpdateOne(ctx,
			bson.M{"_id": booking.Driver},
			bson.M{"$set": bson.M{"lastTripCompletedAt": now, "updatedAt": now}},
		)
		if booking.PaymentStatus == "paid" && !booking.DriverCredited {
			if SettleDriverEscrow(ctx, &booking) {
				booking.DriverCredited = true
			}
		}
	}

	// Notify the counterparty
	recipientID := booking.User
	recipientModel := "User"
	if role == "user" {
		recipientID = booking.Driver
		recipientModel = "Driver"
	}
	if !recipientID.IsZero() {
		statusMsg := fmt.Sprintf("Booking %s is now %s.", booking.ID.Hex()[:8], newStatus)
		if refundedWallet {
			statusMsg += fmt.Sprintf(" ₹%.2f refunded to wallet.", booking.TotalAmount)
		}
		notif := models.Notification{
			ID:        bson.NewObjectID(),
			User:      recipientID,
			UserModel: recipientModel,
			Title:     "Booking " + strings.ToUpper(newStatus[:1]) + newStatus[1:],
			Message:   statusMsg,
			Type:      "booking",
			Link:      "/bookings/" + booking.ID.Hex(),
			CreatedAt: now,
			UpdatedAt: now,
		}
		_ = models.CreateNotification(ctx, config.DB, notif)
		socket.EmitNotification(recipientID.Hex(), notif)
	}

	// Real-time Socket & Kafka broadcast (always strip StartOTP from shared room broadcasts)
	broadcastBooking := booking
	broadcastBooking.StartOTP = ""
	socket.EmitBookingUpdate(booking.ID.Hex(), broadcastBooking)
	if role == "driver" {
		booking.StartOTP = ""
	}
	config.PublishKafkaEvent(config.TopicBookingStatusChanged, booking.ID.Hex(), gin.H{
		"bookingId": booking.ID.Hex(),
		"status":    booking.Status,
		"driverId":  booking.Driver.Hex(),
		"userId":    booking.User.Hex(),
	})

	c.JSON(http.StatusOK, gin.H{"booking": booking})
}

// GET /api/v1/bookings/:id/calendar
func DownloadCalendar(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}

	bObjID, err := bson.ObjectIDFromHex(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var booking models.Booking
	err = config.DB.Collection("bookings").FindOne(ctx, bson.M{"_id": bObjID}).Decode(&booking)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Booking not found"})
		return
	}

	role, _ := c.Get("userRole")
	userID, _ := c.Get("userID")

	isOwner := role == "admin" ||
		(role == "user" && booking.User == userID) ||
		(role == "driver" && booking.Driver == userID)

	if !isOwner {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized to download this calendar"})
		return
	}

	var user models.User
	_ = config.DB.Collection("users").FindOne(ctx, bson.M{"_id": booking.User}).Decode(&user)

	var driver models.Driver
	_ = config.DB.Collection("drivers").FindOne(ctx, bson.M{"_id": booking.Driver}).Decode(&driver)

	icsContent := utils.GenerateICS(&booking, &user, &driver)

	c.Header("Content-Type", "text/calendar; charset=utf-8")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=\"mymate-booking-%s.ics\"", booking.ID.Hex()))
	c.String(http.StatusOK, icsContent)
}

// GET /api/v1/bookings/:id/invoice
func DownloadInvoice(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}

	bObjID, err := bson.ObjectIDFromHex(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var booking models.Booking
	err = config.DB.Collection("bookings").FindOne(ctx, bson.M{"_id": bObjID}).Decode(&booking)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Booking not found"})
		return
	}

	role, _ := c.Get("userRole")
	userID, _ := c.Get("userID")

	isOwner := role == "admin" ||
		(role == "user" && booking.User == userID) ||
		(role == "driver" && booking.Driver == userID)

	if !isOwner {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized to download this invoice"})
		return
	}

	if booking.Status != "completed" || booking.PaymentStatus != "paid" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invoice is only available for paid and completed bookings."})
		return
	}

	var user models.User
	_ = config.DB.Collection("users").FindOne(ctx, bson.M{"_id": booking.User}).Decode(&user)

	var driver models.Driver
	_ = config.DB.Collection("drivers").FindOne(ctx, bson.M{"_id": booking.Driver}).Decode(&driver)

	pdfBytes, err := utils.GenerateInvoicePDF(&booking, &user, &driver)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to generate invoice PDF"})
		return
	}

	c.Header("Content-Type", "application/pdf")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=\"invoice-%s.pdf\"", booking.ID.Hex()))
	c.Data(http.StatusOK, "application/pdf", pdfBytes)
}
