package controllers

import (
	"context"
	"net/http"
	"strings"
	"time"

	"mymate-backend/config"
	"mymate-backend/models"
	"mymate-backend/utils"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// GET /api/v1/users/profile
func GetUserProfile(c *gin.Context) {
	user, exists := c.Get("user")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"message": "Unauthorized"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

// PUT /api/v1/users/profile
func UpdateUserProfile(c *gin.Context) {
	userObj, exists := c.Get("user")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"message": "Unauthorized"})
		return
	}
	user, ok := userObj.(*models.User)
	if !ok || user == nil {
		c.JSON(http.StatusUnauthorized, gin.H{"message": "Unauthorized"})
		return
	}
	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}

	var name, phone, locality string
	if strings.Contains(c.ContentType(), "application/json") {
		var body struct {
			Name     string `json:"name"`
			Phone    string `json:"phone"`
			Locality string `json:"locality"`
		}
		if err := c.ShouldBindJSON(&body); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid profile JSON payload"})
			return
		}
		name = strings.TrimSpace(body.Name)
		phone = strings.TrimSpace(body.Phone)
		locality = strings.TrimSpace(body.Locality)
	} else {
		name = strings.TrimSpace(c.PostForm("name"))
		phone = strings.TrimSpace(c.PostForm("phone"))
		locality = strings.TrimSpace(c.PostForm("locality"))
	}

	avatar := user.Avatar
	if !strings.Contains(c.ContentType(), "application/json") {
		if url, publicID, status, upErr := utils.SaveValidatedUpload(
			c, "avatar", "uploads/mymate/avatars", user.ID.Hex(), utils.DefaultImageExtensions, 5*1024*1024,
		); upErr != nil {
			c.JSON(status, gin.H{"message": upErr.Error()})
			return
		} else if url != "" {
			avatar = models.ImageRef{
				URL:      url,
				PublicID: publicID,
			}
		}
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	updateDoc := bson.D{
		{Key: "updatedAt", Value: time.Now()},
	}
	if name != "" {
		updateDoc = append(updateDoc, bson.E{Key: "name", Value: name})
		user.Name = name
	}
	if phone != "" {
		updateDoc = append(updateDoc, bson.E{Key: "phone", Value: phone})
		user.Phone = phone
	}
	if locality != "" {
		updateDoc = append(updateDoc, bson.E{Key: "locality", Value: locality})
		user.Locality = locality
	}
	if avatar.URL != "" {
		updateDoc = append(updateDoc, bson.E{Key: "avatar", Value: avatar})
		user.Avatar = avatar
	}

	_, err := config.DB.Collection("users").UpdateOne(ctx,
		bson.D{{Key: "_id", Value: user.ID}},
		bson.D{{Key: "$set", Value: updateDoc}},
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to update profile"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"user": user})
}

// PUT /api/v1/users/change-password
func ChangePassword(c *gin.Context) {
	var body struct {
		CurrentPassword string `json:"currentPassword" binding:"required"`
		NewPassword     string `json:"newPassword" binding:"required,min=6"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Current password and new password (min 6 chars) required"})
		return
	}

	if config.DB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"message": "Database is not connected"})
		return
	}

	roleVal, _ := c.Get("userRole")
	role, _ := roleVal.(string)
	if role != "user" && role != "driver" {
		c.JSON(http.StatusForbidden, gin.H{"message": "Password change is not supported for this account role"})
		return
	}
	userID, _ := c.Get("userID")

	collection := "users"
	if role == "driver" {
		collection = "drivers"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	var account struct {
		ID           bson.ObjectID `bson:"_id"`
		Password     string        `bson:"password"`
		TokenVersion int           `bson:"tokenVersion"`
	}

	err := config.DB.Collection(collection).FindOne(ctx, bson.D{{Key: "_id", Value: userID}}).Decode(&account)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Account not found"})
		return
	}

	userModel := models.User{Password: account.Password}
	if !userModel.ComparePassword(body.CurrentPassword) {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Current password is incorrect"})
		return
	}

	hashedNewPassword, err := models.HashPassword(body.NewPassword)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to encrypt password"})
		return
	}

	var updated struct {
		TokenVersion int `bson:"tokenVersion"`
	}
	err = config.DB.Collection(collection).FindOneAndUpdate(ctx,
		bson.D{{Key: "_id", Value: userID}},
		bson.D{
			{Key: "$set", Value: bson.D{
				{Key: "password", Value: hashedNewPassword},
				{Key: "updatedAt", Value: time.Now()},
			}},
			{Key: "$inc", Value: bson.D{
				{Key: "tokenVersion", Value: 1},
			}},
		},
		options.FindOneAndUpdate().SetReturnDocument(options.After),
	).Decode(&updated)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to update password"})
		return
	}

	token, err := utils.GenerateToken(account.ID, role, updated.TokenVersion)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Password changed, but session refresh failed. Please log in again."})
		return
	}
	utils.SetTokenCookie(c, token)

	c.JSON(http.StatusOK, gin.H{
		"message": "Password changed successfully",
	})
}
