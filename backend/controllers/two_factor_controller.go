package controllers

import (
	"context"
	"encoding/base64"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/pquerna/otp/totp"
	"github.com/skip2/go-qrcode"
	"go.mongodb.org/mongo-driver/v2/bson"

	"mymate-backend/config"
	"mymate-backend/models"
	"mymate-backend/utils"
)

type enable2FAReq struct {
	Token string `json:"token" binding:"required"`
}

type disable2FAReq struct {
	Password string `json:"password" binding:"required"`
	Token    string `json:"token" binding:"required"`
}

type verify2FALoginReq struct {
	ChallengeToken string `json:"challengeToken" binding:"required"`
	Email          string `json:"email"`
	Token          string `json:"token" binding:"required"`
	Role           string `json:"role"`
}

// POST /api/v1/2fa/generate
func Generate2FA(c *gin.Context) {
	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	roleVal, _ := c.Get("userRole")
	userRole, _ := roleVal.(string)

	if userRole != "user" && userRole != "driver" {
		c.JSON(http.StatusForbidden, gin.H{"message": "2FA setup is available for user and driver accounts"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var email string
	collName := "users"
	if userRole == "driver" {
		collName = "drivers"
		var d models.Driver
		if err := config.GetCollection(collName).FindOne(ctx, bson.M{"_id": userOID}).Decode(&d); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "Driver not found"})
			return
		}
		email = d.Email
	} else {
		var u models.User
		if err := config.GetCollection(collName).FindOne(ctx, bson.M{"_id": userOID}).Decode(&u); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "User not found"})
			return
		}
		email = u.Email
	}

	key, err := totp.Generate(totp.GenerateOpts{
		Issuer:      "MyMate",
		AccountName: email,
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to generate 2FA secret"})
		return
	}

	secret := key.Secret()

	// Store in pendingTwoFactorSecret so an existing enabled secret is never overwritten before confirmation
	if _, err := config.GetCollection(collName).UpdateOne(ctx,
		bson.M{"_id": userOID},
		bson.M{"$set": bson.M{"pendingTwoFactorSecret": secret, "updatedAt": time.Now()}},
	); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to store 2FA setup secret"})
		return
	}

	pngBytes, err := qrcode.Encode(key.URL(), qrcode.Medium, 256)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to generate QR code"})
		return
	}

	qrCodeDataURL := "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes)

	c.JSON(http.StatusOK, gin.H{
		"success":   true,
		"qrCodeUrl": qrCodeDataURL,
		"secret":    secret,
	})
}

// POST /api/v1/2fa/enable
func Enable2FA(c *gin.Context) {
	var req enable2FAReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Token is required"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	roleVal, _ := c.Get("userRole")
	userRole, _ := roleVal.(string)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	collName := "users"
	var secret string
	if userRole == "driver" {
		collName = "drivers"
		var d models.Driver
		if err := config.GetCollection(collName).FindOne(ctx, bson.M{"_id": userOID}).Decode(&d); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "Driver not found"})
			return
		}
		secret = d.PendingTwoFactorSecret
		if secret == "" {
			secret = d.TwoFactorSecret
		}
	} else {
		var u models.User
		if err := config.GetCollection(collName).FindOne(ctx, bson.M{"_id": userOID}).Decode(&u); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "User not found"})
			return
		}
		secret = u.PendingTwoFactorSecret
		if secret == "" {
			secret = u.TwoFactorSecret
		}
	}

	if secret == "" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "2FA is not initialized"})
		return
	}

	if !totp.Validate(strings.TrimSpace(req.Token), secret) {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid 2FA token"})
		return
	}

	if _, err := config.GetCollection(collName).UpdateOne(ctx,
		bson.M{"_id": userOID},
		bson.M{
			"$set": bson.M{
				"twoFactorSecret":    secret,
				"isTwoFactorEnabled": true,
				"updatedAt":          time.Now(),
			},
			"$unset": bson.M{
				"pendingTwoFactorSecret": "",
			},
		},
	); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to enable Two-Factor Authentication"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "Two-Factor Authentication enabled successfully",
	})
}

// POST /api/v1/2fa/disable
func Disable2FA(c *gin.Context) {
	var req disable2FAReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Password and 2FA token are required"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	roleVal, _ := c.Get("userRole")
	userRole, _ := roleVal.(string)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	collName := "users"
	if userRole == "driver" {
		collName = "drivers"
		var d models.Driver
		if err := config.GetCollection(collName).FindOne(ctx, bson.M{"_id": userOID}).Decode(&d); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "Driver not found"})
			return
		}
		if !d.ComparePassword(req.Password) {
			c.JSON(http.StatusUnauthorized, gin.H{"message": "Incorrect password"})
			return
		}
		if d.IsTwoFactorEnabled && d.TwoFactorSecret != "" && !totp.Validate(strings.TrimSpace(req.Token), d.TwoFactorSecret) {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid 2FA token"})
			return
		}
	} else if userRole == "user" {
		var u models.User
		if err := config.GetCollection(collName).FindOne(ctx, bson.M{"_id": userOID}).Decode(&u); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "User not found"})
			return
		}
		if !u.ComparePassword(req.Password) {
			c.JSON(http.StatusUnauthorized, gin.H{"message": "Incorrect password"})
			return
		}
		if u.IsTwoFactorEnabled && u.TwoFactorSecret != "" && !totp.Validate(strings.TrimSpace(req.Token), u.TwoFactorSecret) {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid 2FA token"})
			return
		}
	} else {
		c.JSON(http.StatusForbidden, gin.H{"message": "Unsupported role"})
		return
	}

	if _, err := config.GetCollection(collName).UpdateOne(ctx,
		bson.M{"_id": userOID},
		bson.M{
			"$set": bson.M{
				"isTwoFactorEnabled": false,
				"updatedAt":          time.Now(),
			},
			"$unset": bson.M{
				"twoFactorSecret":        "",
				"pendingTwoFactorSecret": "",
			},
		},
	); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to disable Two-Factor Authentication"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"message": "Two-Factor Authentication disabled",
	})
}

// POST /api/v1/2fa/verify-login
func Verify2FALogin(c *gin.Context) {
	var req verify2FALoginReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Challenge token and 2FA code are required"})
		return
	}

	claims, err := utils.Verify2FAChallengeToken(req.ChallengeToken)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"message": "Your 2FA session expired. Please sign in again."})
		return
	}

	subjectOID, err := bson.ObjectIDFromHex(claims.ID)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"message": "Invalid 2FA challenge subject"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	if claims.Role == "driver" {
		var driver models.Driver
		err := config.GetCollection("drivers").FindOne(ctx, bson.M{"_id": subjectOID}).Decode(&driver)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "Driver not found"})
			return
		}
		if driver.DeletedAt != nil || (driver.KycStatus == "approved" && !driver.IsActive) || claims.TV != driver.TokenVersion {
			c.JSON(http.StatusForbidden, gin.H{"message": "Account is unavailable"})
			return
		}
		if !driver.IsTwoFactorEnabled || driver.TwoFactorSecret == "" {
			c.JSON(http.StatusBadRequest, gin.H{"message": "2FA is not enabled for this driver"})
			return
		}

		if !totp.Validate(strings.TrimSpace(req.Token), driver.TwoFactorSecret) {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid 2FA token"})
			return
		}

		token, err := utils.GenerateToken(driver.ID, "driver", driver.TokenVersion)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to create token"})
			return
		}

		utils.SetAuthCookie(c, token)
		driver.Password = ""
		driver.TwoFactorSecret = ""

		c.JSON(http.StatusOK, gin.H{
			"role":                   "driver",
			"driver":                 driver,
			"needsProfileCompletion": !driver.ProfileCompleted,
		})
		return
	}

	if claims.Role == "user" {
		var user models.User
		err := config.GetCollection("users").FindOne(ctx, bson.M{"_id": subjectOID}).Decode(&user)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "User not found"})
			return
		}
		if user.DeletedAt != nil || !user.IsActive || claims.TV != user.TokenVersion {
			c.JSON(http.StatusForbidden, gin.H{"message": "Account is unavailable"})
			return
		}
		if !user.IsTwoFactorEnabled || user.TwoFactorSecret == "" {
			c.JSON(http.StatusBadRequest, gin.H{"message": "2FA is not enabled for this user"})
			return
		}

		if !totp.Validate(strings.TrimSpace(req.Token), user.TwoFactorSecret) {
			c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid 2FA token"})
			return
		}

		token, err := utils.GenerateToken(user.ID, "user", user.TokenVersion)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to create token"})
			return
		}

		utils.SetAuthCookie(c, token)
		user.Password = ""
		user.TwoFactorSecret = ""

		c.JSON(http.StatusOK, gin.H{
			"role":                   "user",
			"user":                   user,
			"needsProfileCompletion": !user.ProfileCompleted,
		})
		return
	}

	c.JSON(http.StatusBadRequest, gin.H{"message": fmt.Sprintf("Invalid role: %s", claims.Role)})
}
