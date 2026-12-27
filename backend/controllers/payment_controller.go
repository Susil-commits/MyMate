package controllers

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"mymate-backend/config"
	"mymate-backend/models"
	"mymate-backend/socket"
	"mymate-backend/telemetry"
	"mymate-backend/utils"
)

var sharedRazorpayClient = &http.Client{
	Timeout: 10 * time.Second,
	Transport: &http.Transport{
		MaxIdleConns:        50,
		MaxIdleConnsPerHost: 20,
		IdleConnTimeout:     60 * time.Second,
	},
}

type createOrderReq struct {
	BookingID string `json:"bookingId" binding:"required"`
}

type verifyPaymentReq struct {
	RazorpayOrderID   string `json:"razorpay_order_id" binding:"required"`
	RazorpayPaymentID string `json:"razorpay_payment_id" binding:"required"`
	RazorpaySignature string `json:"razorpay_signature" binding:"required"`
}

type refundPaymentReq struct {
	BookingID string `json:"bookingId" binding:"required"`
}

type payWithWalletReq struct {
	BookingID string `json:"bookingId" binding:"required"`
}

// Helper: Razorpay HTTP client call with retry, exponential backoff & jitter
func callRazorpayAPI(method, endpoint string, reqPayload interface{}) ([]byte, int, error) {
	keyID := config.AppConfig.RazorpayKeyID
	keySecret := config.AppConfig.RazorpayKeySecret
	if keyID == "" || keySecret == "" {
		return nil, http.StatusBadRequest, fmt.Errorf("online payments are not configured on this server")
	}

	var jsonBytes []byte
	var err error
	if reqPayload != nil {
		jsonBytes, err = json.Marshal(reqPayload)
		if err != nil {
			return nil, http.StatusInternalServerError, err
		}
	}

	var respBytes []byte
	var statusCode int

	retryCtx, retryCancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer retryCancel()

	retryErr := utils.RetryWithBackoff(retryCtx, utils.RetryConfig{
		MaxAttempts:     3,
		InitialInterval: 150 * time.Millisecond,
		MaxInterval:     1 * time.Second,
		Multiplier:      2.0,
		Jitter:          true,
	}, func(attempt int) error {
		var bodyReader io.Reader
		if len(jsonBytes) > 0 {
			bodyReader = bytes.NewReader(jsonBytes)
		}

		req, err := http.NewRequestWithContext(retryCtx, method, "https://api.razorpay.com/v1"+endpoint, bodyReader)
		if err != nil {
			return err
		}
		req.SetBasicAuth(keyID, keySecret)
		req.Header.Set("Content-Type", "application/json")

		resp, err := sharedRazorpayClient.Do(req)
		if err != nil {
			return err // retry on network drop
		}
		defer resp.Body.Close()

		respBytes, err = io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		statusCode = resp.StatusCode
		if err != nil {
			return err
		}
		if statusCode >= 500 {
			return fmt.Errorf("razorpay gateway error: %d", statusCode) // retry on transient 5xx
		}
		return nil
	})

	if retryErr != nil && statusCode == 0 {
		return nil, http.StatusBadGateway, retryErr
	}
	return respBytes, statusCode, nil
}

// POST /api/v1/payments/create-order
func CreateOrder(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}
	if config.AppConfig.RazorpayKeyID == "" || config.AppConfig.RazorpayKeySecret == "" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Online payments are not configured on this server"})
		return
	}

	var req createOrderReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid request: " + err.Error()})
		return
	}

	bookingOID, err := bson.ObjectIDFromHex(req.BookingID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var booking models.Booking
	err = config.GetCollection("bookings").FindOne(ctx, bson.M{"_id": bookingOID}).Decode(&booking)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Booking not found"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	if booking.User != userOID {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}
	if booking.PaymentStatus == "paid" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "This booking is already paid"})
		return
	}
	if booking.Status == "cancelled" || booking.Status == "rejected" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Cannot pay for a cancelled booking"})
		return
	}
	if booking.Status != "accepted" && booking.Status != "ongoing" && booking.Status != "completed" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Booking must be accepted before payment"})
		return
	}
	if booking.TotalAmount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking amount. Contact support."})
		return
	}

	amountPaise := int64(math.Round(booking.TotalAmount * 100))
	payload := map[string]interface{}{
		"amount":   amountPaise,
		"currency": "INR",
		"receipt":  fmt.Sprintf("booking_%s", booking.ID.Hex()),
	}

	respBytes, statusCode, err := callRazorpayAPI("POST", "/orders", payload)
	if err != nil || statusCode >= 400 {
		errMsg := "Could not create payment order"
		if err != nil {
			errMsg = err.Error()
		}
		c.JSON(http.StatusBadGateway, gin.H{"message": errMsg, "error": string(respBytes)})
		return
	}

	var rzpOrder struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(respBytes, &rzpOrder); err != nil || rzpOrder.ID == "" {
		c.JSON(http.StatusBadGateway, gin.H{"message": "Payment gateway returned an invalid order response"})
		return
	}

	// Upsert payment record
	now := time.Now()
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	update := bson.M{
		"$set": bson.M{
			"booking":         booking.ID,
			"user":            booking.User,
			"driver":          booking.Driver,
			"type":            "booking",
			"method":          "razorpay",
			"amount":          booking.TotalAmount,
			"currency":        "inr",
			"razorpayOrderId": rzpOrder.ID,
			"status":          "pending",
			"updatedAt":       now,
		},
		"$setOnInsert": bson.M{
			"createdAt": now,
		},
	}
	if dbErr := config.GetCollection("payments").FindOneAndUpdate(ctx, bson.M{
		"booking": booking.ID,
		"status":  "pending",
	}, update, opts).Err(); dbErr != nil {
		telemetry.LogError("Failed to persist payment order record", dbErr, "bookingId", booking.ID.Hex())
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to initialize payment order"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"keyId":    config.AppConfig.RazorpayKeyID,
		"orderId":  rzpOrder.ID,
		"amount":   amountPaise,
		"currency": "INR",
	})
}

// POST /api/v1/payments/verify
func VerifyPayment(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}
	keySecret := config.AppConfig.RazorpayKeySecret
	if keySecret == "" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Online payments are not configured on this server"})
		return
	}

	var req verifyPaymentReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid request: " + err.Error()})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var payment models.Payment
	err := config.GetCollection("payments").FindOne(ctx, bson.M{"razorpayOrderId": req.RazorpayOrderID}).Decode(&payment)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Order not found"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	if payment.User != userOID {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}

	if payment.Status == "completed" {
		c.JSON(http.StatusOK, gin.H{"message": "Payment already verified"})
		return
	}

	// Signature verification: HMAC-SHA256 of orderId|paymentId
	mac := hmac.New(sha256.New, []byte(keySecret))
	mac.Write([]byte(req.RazorpayOrderID + "|" + req.RazorpayPaymentID))
	expectedSig := hex.EncodeToString(mac.Sum(nil))

	if !hmac.Equal([]byte(expectedSig), []byte(req.RazorpaySignature)) {
		_, _ = config.GetCollection("payments").UpdateOne(ctx,
			bson.M{"_id": payment.ID, "status": "pending"},
			bson.M{"$set": bson.M{"status": "failed"}},
		)
		c.JSON(http.StatusBadRequest, gin.H{"message": "Payment signature verification failed"})
		return
	}

	// Atomic transition: pending -> completed
	now := time.Now()
	var updated models.Payment
	err = config.GetCollection("payments").FindOneAndUpdate(ctx,
		bson.M{"_id": payment.ID, "status": "pending"},
		bson.M{"$set": bson.M{
			"razorpayPaymentId": req.RazorpayPaymentID,
			"razorpaySignature": req.RazorpaySignature,
			"status":            "completed",
			"paidAt":            now,
			"updatedAt":         now,
		}},
		options.FindOneAndUpdate().SetReturnDocument(options.After),
	).Decode(&updated)

	if err != nil {
		// Already completed by concurrent request
		c.JSON(http.StatusOK, gin.H{"message": "Payment already verified"})
		return
	}

	ReconcilePayment(&updated, "razorpay")
	c.JSON(http.StatusOK, gin.H{"message": "Payment verified successfully"})
}

// SettleDriverEscrow atomically releases escrowed trip earnings to the driver's wallet
// once a paid booking reaches "completed" status.
func SettleDriverEscrow(ctx context.Context, booking *models.Booking) bool {
	if booking == nil || booking.Driver.IsZero() || booking.TotalAmount <= 0 {
		return false
	}
	now := time.Now()
	res, err := config.GetCollection("bookings").UpdateOne(ctx,
		bson.M{
			"_id":            booking.ID,
			"status":         "completed",
			"paymentStatus":  "paid",
			"driverCredited": bson.M{"$ne": true},
		},
		bson.M{"$set": bson.M{"driverCredited": true, "updatedAt": now}},
	)
	if err != nil || res.ModifiedCount == 0 {
		return false
	}

	splitFraction := config.AppConfig.DriverWalletSplitPct
	if splitFraction <= 0 || splitFraction > 1 {
		splitFraction = 0.90
	}
	platformFeePct := int(math.Round((1 - splitFraction) * 100))
	driverAmount := math.Round(booking.TotalAmount*splitFraction*100) / 100

	drvRes, drvErr := config.GetCollection("drivers").UpdateOne(ctx,
		bson.M{"_id": booking.Driver},
		bson.M{"$inc": bson.M{"walletBalance": driverAmount}, "$set": bson.M{"updatedAt": now}},
	)
	if drvErr != nil || drvRes.MatchedCount == 0 {
		rvCtx, rvCancel := context.WithTimeout(context.Background(), 5*time.Second)
		_, _ = config.GetCollection("bookings").UpdateOne(rvCtx,
			bson.M{"_id": booking.ID},
			bson.M{"$set": bson.M{"driverCredited": false, "updatedAt": time.Now()}},
		)
		rvCancel()
		telemetry.LogError("Escrow credit failed; rolled back driverCredited", drvErr, "bookingId", booking.ID.Hex())
		return false
	}

	walletTx := models.WalletTransaction{
		ID:          bson.NewObjectID(),
		Owner:       booking.Driver,
		OwnerModel:  "Driver",
		Type:        "credit",
		Amount:      driverAmount,
		Description: fmt.Sprintf("Trip earnings settled for booking %s (after %d%% platform fee)", booking.ID.Hex(), platformFeePct),
		Booking:     &booking.ID,
		Status:      "completed",
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	_, _ = config.GetCollection("wallet_transactions").InsertOne(ctx, walletTx)

	notif := models.Notification{
		ID:        bson.NewObjectID(),
		User:      booking.Driver,
		UserModel: "Driver",
		Title:     "Earnings Settled",
		Message:   fmt.Sprintf("Trip completed! ₹%.2f (after %d%% platform fee) has been credited to your wallet.", driverAmount, platformFeePct),
		Type:      "payment",
		Link:      fmt.Sprintf("/bookings/%s", booking.ID.Hex()),
		Read:      false,
		CreatedAt: now,
		UpdatedAt: now,
	}
	_, _ = config.GetCollection("notifications").InsertOne(ctx, notif)
	socket.EmitNotification(booking.Driver.Hex(), notif)

	_ = config.PublishKafkaMessage(config.TopicPaymentCompleted, booking.ID.Hex(), map[string]interface{}{
		"bookingId":    booking.ID.Hex(),
		"driverId":     booking.Driver.Hex(),
		"userId":       booking.User.Hex(),
		"totalAmount":  booking.TotalAmount,
		"driverAmount": driverAmount,
		"event":        "escrow_settled",
	})
	return true
}

// ReconcilePayment marks booking as paid, settles driver escrow if already completed, and notifies parties
func ReconcilePayment(payment *models.Payment, paymentMethod string) {
	if payment == nil || payment.Booking.IsZero() {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var booking models.Booking
	err := config.GetCollection("bookings").FindOne(ctx, bson.M{"_id": payment.Booking}).Decode(&booking)
	if err != nil || booking.PaymentStatus == "paid" {
		return
	}

	now := time.Now()
	// 1. Atomically update booking paymentStatus = paid ONLY if currently pending/unpaid
	res, updateErr := config.GetCollection("bookings").UpdateOne(ctx,
		bson.M{"_id": booking.ID, "paymentStatus": bson.M{"$ne": "paid"}},
		bson.M{"$set": bson.M{"paymentStatus": "paid", "updatedAt": now}},
	)
	if updateErr != nil || res.ModifiedCount == 0 {
		return
	}
	booking.PaymentStatus = "paid"

	// 2. Escrow release if trip already completed, otherwise notify driver that payment is escrowed
	if booking.Status == "completed" {
		SettleDriverEscrow(ctx, &booking)
	} else {
		notif := models.Notification{
			ID:        bson.NewObjectID(),
			User:      booking.Driver,
			UserModel: "Driver",
			Title:     "Payment Escrowed",
			Message:   fmt.Sprintf("Payment of ₹%.2f confirmed for booking. Earnings release to your wallet upon trip completion.", booking.TotalAmount),
			Type:      "payment",
			Link:      fmt.Sprintf("/bookings/%s", booking.ID.Hex()),
			Read:      false,
			CreatedAt: now,
			UpdatedAt: now,
		}
		_, _ = config.GetCollection("notifications").InsertOne(ctx, notif)
		socket.EmitNotification(booking.Driver.Hex(), notif)
	}

	// 3. Send email status update
	var driver models.Driver
	var user models.User
	_ = config.GetCollection("drivers").FindOne(ctx, bson.M{"_id": booking.Driver}).Decode(&driver)
	_ = config.GetCollection("users").FindOne(ctx, bson.M{"_id": booking.User}).Decode(&user)
	if driver.Email != "" && user.Email != "" {
		_ = config.SendBookingStatusEmail(user.Email, user.Name, driver.Name, booking.Status, booking.ID.Hex())
	}

	// 4. Kafka event
	payload := map[string]interface{}{
		"paymentId":     payment.ID.Hex(),
		"bookingId":     booking.ID.Hex(),
		"driverId":      booking.Driver.Hex(),
		"userId":        booking.User.Hex(),
		"totalAmount":   booking.TotalAmount,
		"paymentMethod": paymentMethod,
	}
	_ = config.PublishKafkaMessage(config.TopicPaymentCompleted, payment.ID.Hex(), payload)
}

// GET /api/v1/payments/booking/:bookingId
func GetPaymentStatus(c *gin.Context) {
	bookingOID, err := bson.ObjectIDFromHex(c.Param("bookingId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var booking models.Booking
	if err := config.GetCollection("bookings").FindOne(ctx, bson.M{"_id": bookingOID}).Decode(&booking); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Booking not found"})
		return
	}

	role, _ := c.Get("userRole")
	userRole, _ := role.(string)
	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)

	isOwner := userRole == "admin" ||
		(userRole == "user" && booking.User == userOID) ||
		(userRole == "driver" && booking.Driver == userOID)

	if !isOwner {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}

	var payment models.Payment
	_ = config.GetCollection("payments").FindOne(ctx, bson.M{
		"booking": booking.ID,
		"status":  bson.M{"$in": []string{"pending", "completed", "refunded"}},
	}).Decode(&payment)

	c.JSON(http.StatusOK, gin.H{
		"paymentStatus": booking.PaymentStatus,
		"payment":       payment,
	})
}

// POST /api/v1/payments/refund
func RefundPayment(c *gin.Context) {
	var req refundPaymentReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid request: " + err.Error()})
		return
	}

	bookingOID, err := bson.ObjectIDFromHex(req.BookingID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var booking models.Booking
	if err := config.GetCollection("bookings").FindOne(ctx, bson.M{"_id": bookingOID}).Decode(&booking); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Booking not found"})
		return
	}
	if booking.PaymentStatus != "paid" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "This booking has not been paid or is already refunded"})
		return
	}

	now := time.Now()
	// Atomically claim refund lock (paid -> refunding) so concurrent admin requests cannot double-refund
	claimRes, claimErr := config.GetCollection("bookings").UpdateOne(ctx,
		bson.M{"_id": booking.ID, "paymentStatus": "paid"},
		bson.M{"$set": bson.M{"paymentStatus": "refunding", "updatedAt": now}},
	)
	if claimErr != nil || claimRes.ModifiedCount == 0 {
		c.JSON(http.StatusConflict, gin.H{"message": "Refund is already in progress or completed for this booking"})
		return
	}

	revertRefundLock := func() {
		rvCtx, rvCancel := context.WithTimeout(context.Background(), 5*time.Second)
		_, _ = config.GetCollection("bookings").UpdateOne(rvCtx,
			bson.M{"_id": booking.ID, "paymentStatus": "refunding"},
			bson.M{"$set": bson.M{"paymentStatus": "paid", "updatedAt": time.Now()}},
		)
		rvCancel()
	}

	var payment models.Payment
	err = config.GetCollection("payments").FindOne(ctx, bson.M{"booking": booking.ID, "status": "completed"}).Decode(&payment)

	if err == nil && payment.Method != "wallet" && payment.RazorpayPaymentID != "" {
		amountPaise := int64(math.Round(payment.Amount * 100))
		endpoint := fmt.Sprintf("/payments/%s/refund", payment.RazorpayPaymentID)
		respBytes, statusCode, rzpErr := callRazorpayAPI("POST", endpoint, map[string]interface{}{"amount": amountPaise})
		if rzpErr != nil || statusCode >= 400 {
			revertRefundLock()
			c.JSON(http.StatusBadGateway, gin.H{"message": "Refund failed", "error": string(respBytes)})
			return
		}
		_, _ = config.GetCollection("payments").UpdateOne(ctx, bson.M{"_id": payment.ID}, bson.M{"$set": bson.M{"status": "refunded", "updatedAt": now}})
	} else {
		// Wallet payment or fallback refund directly to user wallet
		uRes, uErr := config.GetCollection("users").UpdateOne(ctx,
			bson.M{"_id": booking.User},
			bson.M{"$inc": bson.M{"walletBalance": booking.TotalAmount}, "$set": bson.M{"updatedAt": now}},
		)
		if uErr != nil || uRes.MatchedCount == 0 {
			revertRefundLock()
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to credit refund to user wallet"})
			return
		}
		_, _ = config.GetCollection("wallet_transactions").InsertOne(ctx, models.WalletTransaction{
			ID:          bson.NewObjectID(),
			Owner:       booking.User,
			OwnerModel:  "User",
			Type:        "credit",
			Amount:      booking.TotalAmount,
			Description: fmt.Sprintf("Refund for booking %s", booking.ID.Hex()),
			Booking:     &booking.ID,
			Status:      "completed",
			CreatedAt:   now,
			UpdatedAt:   now,
		})
		if err == nil {
			_, _ = config.GetCollection("payments").UpdateOne(ctx, bson.M{"_id": payment.ID}, bson.M{"$set": bson.M{"status": "refunded", "updatedAt": now}})
		}
	}

	// Reverse driver credit if escrow had already settled
	if booking.DriverCredited {
		splitFraction := config.AppConfig.DriverWalletSplitPct
		if splitFraction <= 0 || splitFraction > 1 {
			splitFraction = 0.90
		}
		driverAmount := math.Round(booking.TotalAmount*splitFraction*100) / 100
		_, _ = config.GetCollection("drivers").UpdateOne(ctx,
			bson.M{"_id": booking.Driver},
			bson.M{"$inc": bson.M{"walletBalance": -driverAmount}, "$set": bson.M{"updatedAt": now}},
		)
		_, _ = config.GetCollection("wallet_transactions").InsertOne(ctx, models.WalletTransaction{
			ID:          bson.NewObjectID(),
			Owner:       booking.Driver,
			OwnerModel:  "Driver",
			Type:        "debit",
			Amount:      driverAmount,
			Description: fmt.Sprintf("Earnings reversal for refunded booking %s", booking.ID.Hex()),
			Booking:     &booking.ID,
			Status:      "completed",
			CreatedAt:   now,
			UpdatedAt:   now,
		})
	}

	_, _ = config.GetCollection("bookings").UpdateOne(ctx,
		bson.M{"_id": booking.ID},
		bson.M{"$set": bson.M{"paymentStatus": "refunded", "driverCredited": false, "updatedAt": now}},
	)

	notif := models.Notification{
		ID:        bson.NewObjectID(),
		User:      booking.User,
		UserModel: "User",
		Title:     "Booking Refunded",
		Message:   fmt.Sprintf("Your refund of ₹%.2f for booking %s has been processed.", booking.TotalAmount, booking.ID.Hex()),
		Type:      "payment",
		Link:      fmt.Sprintf("/bookings/%s", booking.ID.Hex()),
		CreatedAt: now,
		UpdatedAt: now,
	}
	_, _ = config.GetCollection("notifications").InsertOne(ctx, notif)
	socket.EmitNotification(booking.User.Hex(), notif)

	c.JSON(http.StatusOK, gin.H{"message": "Refund processed successfully"})
}

// POST /api/v1/payments/wallet-pay
func PayWithWallet(c *gin.Context) {
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}

	var req payWithWalletReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid request: " + err.Error()})
		return
	}

	bookingOID, err := bson.ObjectIDFromHex(req.BookingID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var booking models.Booking
	if err := config.GetCollection("bookings").FindOne(ctx, bson.M{"_id": bookingOID}).Decode(&booking); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Booking not found"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	if booking.User != userOID {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}
	if booking.PaymentStatus == "paid" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "This booking is already paid"})
		return
	}
	if booking.Status == "cancelled" || booking.Status == "rejected" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Cannot pay for a cancelled booking"})
		return
	}
	if booking.TotalAmount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking amount"})
		return
	}

	// Atomically deduct user wallet balance
	var updatedUser models.User
	err = config.GetCollection("users").FindOneAndUpdate(ctx,
		bson.M{
			"_id":           userOID,
			"walletBalance": bson.M{"$gte": booking.TotalAmount},
		},
		bson.M{
			"$inc": bson.M{"walletBalance": -booking.TotalAmount},
		},
		options.FindOneAndUpdate().SetReturnDocument(options.After),
	).Decode(&updatedUser)

	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Insufficient wallet balance"})
		return
	}

	now := time.Now()

	// Atomically update booking payment status (must currently be pending & non-cancelled to prevent double spending / cancel races)
	res, updateErr := config.GetCollection("bookings").UpdateOne(ctx,
		bson.M{
			"_id":           booking.ID,
			"paymentStatus": "pending",
			"status":        bson.M{"$nin": bson.A{"cancelled", "rejected"}},
		},
		bson.M{"$set": bson.M{"paymentStatus": "paid", "updatedAt": now}},
	)
	if updateErr != nil || res.ModifiedCount == 0 {
		// Roll back wallet deduction if booking was already paid or cancelled concurrently
		rvCtx, rvCancel := context.WithTimeout(context.Background(), 5*time.Second)
		_, _ = config.GetCollection("users").UpdateOne(rvCtx,
			bson.M{"_id": userOID},
			bson.M{"$inc": bson.M{"walletBalance": booking.TotalAmount}},
		)
		rvCancel()
		c.JSON(http.StatusBadRequest, gin.H{"message": "This booking is already paid or cannot be processed"})
		return
	}

	// Record Payment document for consistent audit trail and refund handling
	paymentRec := models.Payment{
		ID:         bson.NewObjectID(),
		Booking:    booking.ID,
		User:       userOID,
		Driver:     booking.Driver,
		OwnerModel: "User",
		Type:       "booking",
		Method:     "wallet",
		Amount:     booking.TotalAmount,
		Currency:   "inr",
		Status:     "completed",
		PaidAt:     &now,
		CreatedAt:  now,
		UpdatedAt:  now,
	}
	_, _ = config.GetCollection("payments").InsertOne(ctx, paymentRec)

	// User debit transaction
	userTx := models.WalletTransaction{
		ID:          bson.NewObjectID(),
		Owner:       userOID,
		OwnerModel:  "User",
		Type:        "debit",
		Amount:      booking.TotalAmount,
		Description: fmt.Sprintf("Payment for booking %s", booking.ID.Hex()),
		Booking:     &booking.ID,
		Status:      "completed",
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	_, _ = config.GetCollection("wallet_transactions").InsertOne(ctx, userTx)

	booking.PaymentStatus = "paid"
	if booking.Status == "completed" {
		SettleDriverEscrow(ctx, &booking)
	} else {
		notif := models.Notification{
			ID:        bson.NewObjectID(),
			User:      booking.Driver,
			UserModel: "Driver",
			Title:     "Payment Escrowed",
			Message:   fmt.Sprintf("Payment of ₹%.2f received via Wallet. Earnings will release to your wallet once the trip completes.", booking.TotalAmount),
			Type:      "payment",
			Link:      fmt.Sprintf("/bookings/%s", booking.ID.Hex()),
			CreatedAt: now,
			UpdatedAt: now,
		}
		_, _ = config.GetCollection("notifications").InsertOne(ctx, notif)
		socket.EmitNotification(booking.Driver.Hex(), notif)
	}

	var driver models.Driver
	_ = config.GetCollection("drivers").FindOne(ctx, bson.M{"_id": booking.Driver}).Decode(&driver)
	if driver.Email != "" && updatedUser.Email != "" {
		_ = config.SendBookingStatusEmail(updatedUser.Email, updatedUser.Name, driver.Name, booking.Status, booking.ID.Hex())
	}

	payload := map[string]interface{}{
		"bookingId":     booking.ID.Hex(),
		"driverId":      booking.Driver.Hex(),
		"userId":        userOID.Hex(),
		"totalAmount":   booking.TotalAmount,
		"paymentMethod": "wallet",
	}
	_ = config.PublishKafkaMessage(config.TopicPaymentCompleted, booking.ID.Hex(), payload)

	c.JSON(http.StatusOK, gin.H{"message": "Payment successful using wallet"})
}

// VerifyWebhookSignature performs constant-time HMAC-SHA256 verification of Razorpay webhook payloads.
func VerifyWebhookSignature(rawBody []byte, signature, secret string) bool {
	if secret == "" || signature == "" {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(rawBody)
	expectedSig := hex.EncodeToString(mac.Sum(nil))
	return hmac.Equal([]byte(expectedSig), []byte(signature))
}

// POST /api/v1/payments/webhook
func VerifyWebhook(c *gin.Context) {
	signature := c.GetHeader("X-Razorpay-Signature")
	webhookSecret := config.AppConfig.RazorpayWebhookSecret
	if webhookSecret == "" && config.AppConfig.AppEnv != "production" {
		webhookSecret = config.AppConfig.RazorpayKeySecret
	}
	if webhookSecret == "" {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "RAZORPAY_WEBHOOK_SECRET is not configured"})
		return
	}
	if signature == "" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Missing Razorpay signature header"})
		return
	}

	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
	rawBody, err := io.ReadAll(c.Request.Body)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Failed to read request body"})
		return
	}

	if !VerifyWebhookSignature(rawBody, signature, webhookSecret) {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid webhook signature"})
		return
	}

	var event struct {
		Event   string `json:"event"`
		Payload struct {
			Payment struct {
				Entity struct {
					ID      string `json:"id"`
					OrderID string `json:"order_id"`
					Amount  int64  `json:"amount"`
				} `json:"entity"`
			} `json:"payment"`
		} `json:"payload"`
	}

	if err := json.Unmarshal(rawBody, &event); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid JSON payload"})
		return
	}

	if event.Event == "payment.captured" {
		orderID := event.Payload.Payment.Entity.OrderID
		paymentID := event.Payload.Payment.Entity.ID
		if orderID == "" {
			c.JSON(http.StatusOK, gin.H{"received": true, "status": "ignored", "message": "Missing order_id"})
			return
		}

		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		var payment models.Payment
		err := config.GetCollection("payments").FindOne(ctx, bson.M{"razorpayOrderId": orderID}).Decode(&payment)
		if err != nil {
			c.JSON(http.StatusOK, gin.H{"received": true, "status": "ignored", "message": "Payment order not found"})
			return
		}

		if payment.Status == "completed" {
			c.JSON(http.StatusOK, gin.H{"received": true, "status": "ok", "message": "Already reconciled"})
			return
		}

		// Verify captured amount matches expected server-side order amount (when Razorpay includes it)
		capturedPaise := event.Payload.Payment.Entity.Amount
		expectedPaise := int64(math.Round(payment.Amount * 100))
		if capturedPaise > 0 && expectedPaise > 0 && capturedPaise != expectedPaise {
			telemetry.LogError("CRITICAL: Razorpay webhook amount mismatch", fmt.Errorf("expected %d paise, got %d paise", expectedPaise, capturedPaise), "orderId", orderID, "paymentId", paymentID)
			c.JSON(http.StatusBadRequest, gin.H{"received": false, "message": "Captured payment amount mismatch"})
			return
		}

		now := time.Now()
		var updated models.Payment
		err = config.GetCollection("payments").FindOneAndUpdate(ctx,
			bson.M{"_id": payment.ID, "status": "pending"},
			bson.M{"$set": bson.M{
				"razorpayPaymentId": paymentID,
				"razorpaySignature": signature,
				"status":            "completed",
				"paidAt":            now,
				"updatedAt":         now,
			}},
			options.FindOneAndUpdate().SetReturnDocument(options.After),
		).Decode(&updated)

		if err == nil {
			if updated.Type == "wallet_topup" || updated.Booking.IsZero() {
				ownerModel := updated.OwnerModel
				if ownerModel == "" {
					ownerModel = "User"
				}
				collName := "users"
				if ownerModel == "Driver" {
					collName = "drivers"
				}
				if updated.Amount > 0 && !updated.User.IsZero() {
					uRes, uErr := config.GetCollection(collName).UpdateOne(ctx,
						bson.M{"_id": updated.User},
						bson.M{"$inc": bson.M{"walletBalance": updated.Amount}},
					)
					if uErr != nil || uRes.MatchedCount == 0 {
						rvCtx, rvCancel := context.WithTimeout(context.Background(), 5*time.Second)
						_, _ = config.GetCollection("payments").UpdateOne(rvCtx,
							bson.M{"_id": updated.ID},
							bson.M{"$set": bson.M{"status": "pending", "updatedAt": time.Now()}},
						)
						rvCancel()
						telemetry.LogError("Webhook wallet credit failed; reverted payment to pending", uErr, "paymentId", updated.ID.Hex())
						c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to credit wallet"})
						return
					}
					_, _ = config.GetCollection("wallet_transactions").InsertOne(ctx, models.WalletTransaction{
						ID:          bson.NewObjectID(),
						Owner:       updated.User,
						OwnerModel:  ownerModel,
						Amount:      updated.Amount,
						Type:        "credit",
						Description: "Wallet recharge via Razorpay webhook",
						Status:      "completed",
						CreatedAt:   now,
						UpdatedAt:   now,
					})
					socket.EmitNotification(updated.User.Hex(), map[string]interface{}{
						"title":   "Wallet Recharged",
						"message": fmt.Sprintf("₹%.2f has been added to your wallet.", updated.Amount),
						"type":    "payment",
						"link":    "/wallet",
					})
				}
			} else {
				ReconcilePayment(&updated, "razorpay_webhook")
			}
		}

		c.JSON(http.StatusOK, gin.H{"received": true, "status": "ok", "message": "Payment reconciled successfully"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"received": true, "status": "ok", "message": "Event ignored"})
}
