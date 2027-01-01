package controllers

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"mymate-backend/config"
	"mymate-backend/middleware"
	"mymate-backend/models"
	"mymate-backend/socket"
	"mymate-backend/utils"
)

type createReviewReq struct {
	BookingID string  `json:"bookingId" binding:"required"`
	DriverID  string  `json:"driverId" binding:"required"`
	Rating    float64 `json:"rating" binding:"required,min=1,max=5"`
	Comment   string  `json:"comment"`
}

type updateReviewReq struct {
	Rating  *float64 `json:"rating"`
	Comment *string  `json:"comment"`
}

// Recalculates driver averageRating and totalReviews via MongoDB aggregation pipeline
func recalculateDriverRating(ctx context.Context, driverOID bson.ObjectID) {
	pipeline := mongo.Pipeline{
		{{Key: "$match", Value: bson.M{"driver": driverOID}}},
		{{Key: "$group", Value: bson.M{
			"_id":   "$driver",
			"avg":   bson.M{"$avg": "$rating"},
			"count": bson.M{"$sum": 1},
		}}},
	}
	cursor, err := config.GetCollection("reviews").Aggregate(ctx, pipeline)
	if err != nil {
		return
	}
	defer cursor.Close(ctx)

	avg := 0.0
	count := 0
	if cursor.Next(ctx) {
		var res struct {
			Avg   float64 `bson:"avg"`
			Count int     `bson:"count"`
		}
		if err := cursor.Decode(&res); err == nil && res.Count > 0 {
			avg = math.Round(res.Avg*100) / 100
			count = res.Count
		}
	}

	_, _ = config.GetCollection("drivers").UpdateOne(ctx,
		bson.M{"_id": driverOID},
		bson.M{"$set": bson.M{"averageRating": avg, "totalReviews": count, "updatedAt": time.Now()}},
	)
	middleware.ClearCachePrefix("drivers")
	middleware.ClearCachePrefix("stats")
}

// POST /api/v1/reviews
func CreateReview(c *gin.Context) {
	var req createReviewReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid request: " + err.Error()})
		return
	}

	bookingOID, err := bson.ObjectIDFromHex(req.BookingID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid booking ID"})
		return
	}
	driverOID, err := bson.ObjectIDFromHex(req.DriverID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid driver ID"})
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
	if booking.Status != "completed" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "You can only review completed bookings"})
		return
	}
	if booking.PaymentStatus != "paid" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Please complete the payment before reviewing"})
		return
	}
	if booking.Driver != driverOID {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Driver does not match this booking"})
		return
	}

	var existing models.Review
	if err := config.GetCollection("reviews").FindOne(ctx, bson.M{"booking": bookingOID}).Decode(&existing); err == nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "You have already reviewed this booking"})
		return
	}

	now := time.Now()
	review := models.Review{
		ID:        bson.NewObjectID(),
		User:      userOID,
		Driver:    driverOID,
		Booking:   bookingOID,
		Rating:    req.Rating,
		Comment:   utils.TruncateRunes(strings.TrimSpace(req.Comment), 2000),
		CreatedAt: now,
		UpdatedAt: now,
	}

	_, err = config.GetCollection("reviews").InsertOne(ctx, review)
	if err != nil {
		if mongo.IsDuplicateKeyError(err) {
			c.JSON(http.StatusConflict, gin.H{"message": "You have already reviewed this booking"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to create review"})
		return
	}

	recalculateDriverRating(ctx, driverOID)

	notif := models.Notification{
		ID:        bson.NewObjectID(),
		User:      driverOID,
		UserModel: "Driver",
		Title:     "New Review",
		Message:   fmt.Sprintf("You received a %.1f-star review.", req.Rating),
		Type:      "review",
		Link:      "/driver/bookings",
		CreatedAt: now,
		UpdatedAt: now,
	}
	_, _ = config.GetCollection("notifications").InsertOne(ctx, notif)
	socket.EmitNotification(driverOID.Hex(), notif)

	c.JSON(http.StatusCreated, gin.H{"review": review})
}

// GET /api/v1/reviews/driver/:driverId
func GetDriverReviews(c *gin.Context) {
	driverOID, err := bson.ObjectIDFromHex(c.Param("driverId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid driver ID"})
		return
	}

	page := 1
	limit := 20
	if p, err := strconv.Atoi(c.Query("page")); err == nil && p > 0 {
		page = p
	}
	if l, err := strconv.Atoi(c.Query("limit")); err == nil && l > 0 && l <= 100 {
		limit = l
	}
	skip := int64((page - 1) * limit)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	filter := bson.M{"driver": driverOID}
	total, _ := config.GetCollection("reviews").CountDocuments(ctx, filter)

	findOpts := options.Find().SetSort(bson.M{"createdAt": -1}).SetSkip(skip).SetLimit(int64(limit))
	cursor, err := config.GetCollection("reviews").Find(ctx, filter, findOpts)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to fetch reviews"})
		return
	}
	defer cursor.Close(ctx)

	var reviews []models.Review
	if err := cursor.All(ctx, &reviews); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to decode reviews"})
		return
	}
	if reviews == nil {
		reviews = []models.Review{}
	}

	if len(reviews) > 0 {
		userIDs := make([]bson.ObjectID, 0, len(reviews))
		for _, r := range reviews {
			if !r.User.IsZero() {
				userIDs = append(userIDs, r.User)
			}
		}
		userMap := make(map[bson.ObjectID]models.UserSummary)
		if len(userIDs) > 0 {
			uOpts := options.Find().SetProjection(bson.M{"_id": 1, "name": 1, "avatar": 1})
			if uCur, uErr := config.GetCollection("users").Find(ctx, bson.M{"_id": bson.M{"$in": userIDs}}, uOpts); uErr == nil {
				defer uCur.Close(ctx)
				for uCur.Next(ctx) {
					var u models.User
					if err := uCur.Decode(&u); err == nil {
						userMap[u.ID] = models.UserSummary{
							ID:     u.ID,
							Name:   u.Name,
							Avatar: u.Avatar,
						}
					}
				}
			}
		}
		for i := range reviews {
			if u, ok := userMap[reviews[i].User]; ok {
				uCopy := u
				reviews[i].UserObj = &uCopy
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"reviews": reviews,
		"total":   total,
		"page":    page,
		"limit":   limit,
	})
}

// GET /api/v1/reviews/booking/:bookingId
func GetBookingReview(c *gin.Context) {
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

	var review models.Review
	if err := config.GetCollection("reviews").FindOne(ctx, bson.M{"booking": bookingOID}).Decode(&review); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "No review yet"})
		return
	}

	var u models.User
	if err := config.GetCollection("users").FindOne(ctx, bson.M{"_id": review.User}).Decode(&u); err == nil {
		review.UserObj = &models.UserSummary{
			ID:     u.ID,
			Name:   u.Name,
			Avatar: u.Avatar,
		}
	}

	c.JSON(http.StatusOK, gin.H{"review": review})
}

// PUT /api/v1/reviews/:id
func UpdateReview(c *gin.Context) {
	reviewOID, err := bson.ObjectIDFromHex(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid review ID"})
		return
	}

	var req updateReviewReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid request: " + err.Error()})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var review models.Review
	if err := config.GetCollection("reviews").FindOne(ctx, bson.M{"_id": reviewOID}).Decode(&review); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Review not found"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	if review.User != userOID {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}

	updateFields := bson.M{"updatedAt": time.Now()}
	if req.Rating != nil {
		if math.IsNaN(*req.Rating) || math.IsInf(*req.Rating, 0) || *req.Rating < 1 || *req.Rating > 5 {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Rating must be between 1 and 5"})
			return
		}
		review.Rating = *req.Rating
		updateFields["rating"] = *req.Rating
	}
	if req.Comment != nil {
		cleanComment := utils.TruncateRunes(strings.TrimSpace(*req.Comment), 2000)
		review.Comment = cleanComment
		updateFields["comment"] = cleanComment
	}

	if _, err := config.GetCollection("reviews").UpdateOne(ctx, bson.M{"_id": reviewOID}, bson.M{"$set": updateFields}); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to update review"})
		return
	}
	recalculateDriverRating(ctx, review.Driver)

	c.JSON(http.StatusOK, gin.H{"review": review})
}

// DELETE /api/v1/reviews/:id
func DeleteReview(c *gin.Context) {
	reviewOID, err := bson.ObjectIDFromHex(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid review ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var review models.Review
	if err := config.GetCollection("reviews").FindOne(ctx, bson.M{"_id": reviewOID}).Decode(&review); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Review not found"})
		return
	}

	role, _ := c.Get("userRole")
	userRole, _ := role.(string)
	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)

	isAuthor := review.User == userOID
	isAdmin := userRole == "admin"
	if !isAuthor && !isAdmin {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}

	delRes, delErr := config.GetCollection("reviews").DeleteOne(ctx, bson.M{"_id": reviewOID})
	if delErr != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to delete review"})
		return
	}
	if delRes.DeletedCount > 0 {
		recalculateDriverRating(ctx, review.Driver)
	}

	c.JSON(http.StatusOK, gin.H{"message": "Review deleted"})
}
