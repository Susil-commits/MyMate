package controllers

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"mymate-backend/config"
	"mymate-backend/models"
	"mymate-backend/socket"
	"mymate-backend/utils"
)

type getOrCreateConvReq struct {
	RecipientID string `json:"recipientId" binding:"required"`
}

type sendMessageReq struct {
	ConversationID string `json:"conversationId" binding:"required"`
	Text           string `json:"text" binding:"required"`
}

func myModel(role string) string {
	if role == "driver" {
		return "Driver"
	}
	return "User"
}

func isConversationMember(conv *models.Conversation, role string, userOID bson.ObjectID) bool {
	if conv == nil {
		return false
	}
	if role == "user" {
		return conv.User == userOID
	}
	if role == "driver" {
		return conv.Driver == userOID
	}
	return false
}

// POST /api/v1/messages/conversations
func GetOrCreateConversation(c *gin.Context) {
	var req getOrCreateConvReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Recipient is required"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	roleVal, _ := c.Get("userRole")
	userRole, _ := roleVal.(string)

	if userRole != "user" && userRole != "driver" {
		c.JSON(http.StatusForbidden, gin.H{"message": "Only users and drivers can start conversations"})
		return
	}

	if req.RecipientID == userOID.Hex() {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Cannot start a conversation with yourself"})
		return
	}

	recipientOID, err := bson.ObjectIDFromHex(req.RecipientID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid recipient ID"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Check recipient exists and isActive
	if userRole == "user" {
		var driver models.Driver
		if err := config.GetCollection("drivers").FindOne(ctx, bson.M{"_id": recipientOID}).Decode(&driver); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "Recipient not found"})
			return
		}
		if !driver.IsActive {
			c.JSON(http.StatusBadRequest, gin.H{"message": "This account is no longer active"})
			return
		}
	} else {
		var user models.User
		if err := config.GetCollection("users").FindOne(ctx, bson.M{"_id": recipientOID}).Decode(&user); err != nil {
			c.JSON(http.StatusNotFound, gin.H{"message": "Recipient not found"})
			return
		}
		if !user.IsActive {
			c.JSON(http.StatusBadRequest, gin.H{"message": "This account is no longer active"})
			return
		}
	}

	var userTarget, driverTarget bson.ObjectID
	if userRole == "user" {
		userTarget = userOID
		driverTarget = recipientOID
	} else {
		userTarget = recipientOID
		driverTarget = userOID
	}

	var conv models.Conversation
	err = config.GetCollection("conversations").FindOne(ctx, bson.M{
		"user":   userTarget,
		"driver": driverTarget,
	}).Decode(&conv)

	if err != nil {
		now := time.Now()
		newConv := models.Conversation{
			ID:            bson.NewObjectID(),
			User:          userTarget,
			Driver:        driverTarget,
			LastMessageAt: now,
			CreatedAt:     now,
			UpdatedAt:     now,
		}
		_, insertErr := config.GetCollection("conversations").InsertOne(ctx, newConv)
		if insertErr != nil {
			// Duplicate key fallback
			_ = config.GetCollection("conversations").FindOne(ctx, bson.M{
				"user":   userTarget,
				"driver": driverTarget,
			}).Decode(&conv)
		} else {
			conv = newConv
		}
	}

	// Populate User & Driver summaries
	var u models.User
	if err := config.GetCollection("users").FindOne(ctx, bson.M{"_id": conv.User}).Decode(&u); err == nil {
		conv.UserObj = &models.UserSummary{
			ID:       u.ID,
			Name:     u.Name,
			Avatar:   u.Avatar,
			Locality: u.Locality,
		}
	}

	var d models.Driver
	if err := config.GetCollection("drivers").FindOne(ctx, bson.M{"_id": conv.Driver}).Decode(&d); err == nil {
		conv.DriverObj = &models.DriverSummary{
			ID:       d.ID,
			Name:     d.Name,
			Avatar:   d.Avatar,
			Locality: d.Locality,
		}
	}

	c.JSON(http.StatusOK, gin.H{"conversation": conv})
}

// GET /api/v1/messages/conversations
func GetConversations(c *gin.Context) {
	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	roleVal, _ := c.Get("userRole")
	userRole, _ := roleVal.(string)

	if userRole != "user" && userRole != "driver" {
		c.JSON(http.StatusForbidden, gin.H{"message": "Only users and drivers can start conversations"})
		return
	}

	filter := bson.M{"user": userOID}
	if userRole == "driver" {
		filter = bson.M{"driver": userOID}
	}

	limit := 100
	if l, err := strconv.Atoi(c.Query("limit")); err == nil && l > 0 && l <= 200 {
		limit = l
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	findOpts := options.Find().SetSort(bson.M{"lastMessageAt": -1}).SetLimit(int64(limit))
	cursor, err := config.GetCollection("conversations").Find(ctx, filter, findOpts)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to fetch conversations"})
		return
	}
	defer cursor.Close(ctx)

	var conversations []models.Conversation
	if err := cursor.All(ctx, &conversations); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to decode conversations"})
		return
	}
	if conversations == nil {
		conversations = []models.Conversation{}
	}

	if len(conversations) > 0 {
		convIDs := make([]bson.ObjectID, 0, len(conversations))
		userIDs := make([]bson.ObjectID, 0, len(conversations))
		driverIDs := make([]bson.ObjectID, 0, len(conversations))
		for _, conv := range conversations {
			convIDs = append(convIDs, conv.ID)
			if !conv.User.IsZero() {
				userIDs = append(userIDs, conv.User)
			}
			if !conv.Driver.IsZero() {
				driverIDs = append(driverIDs, conv.Driver)
			}
		}

		me := myModel(userRole)
		unreadMap := make(map[bson.ObjectID]int)
		aggPipeline := mongo.Pipeline{
			{{Key: "$match", Value: bson.M{
				"conversation": bson.M{"$in": convIDs},
				"senderModel":  bson.M{"$ne": me},
				"read":         false,
			}}},
			{{Key: "$group", Value: bson.M{
				"_id":   "$conversation",
				"count": bson.M{"$sum": 1},
			}}},
		}
		if aggCur, aggErr := config.GetCollection("messages").Aggregate(ctx, aggPipeline); aggErr == nil {
			defer aggCur.Close(ctx)
			for aggCur.Next(ctx) {
				var row struct {
					ID    bson.ObjectID `bson:"_id"`
					Count int           `bson:"count"`
				}
				if err := aggCur.Decode(&row); err == nil {
					unreadMap[row.ID] = row.Count
				}
			}
		}

		userMap := make(map[bson.ObjectID]models.UserSummary)
		if len(userIDs) > 0 {
			uOpts := options.Find().SetProjection(bson.M{"_id": 1, "name": 1, "avatar": 1, "locality": 1})
			if uCur, uErr := config.GetCollection("users").Find(ctx, bson.M{"_id": bson.M{"$in": userIDs}}, uOpts); uErr == nil {
				defer uCur.Close(ctx)
				for uCur.Next(ctx) {
					var u models.User
					if err := uCur.Decode(&u); err == nil {
						userMap[u.ID] = models.UserSummary{
							ID:       u.ID,
							Name:     u.Name,
							Avatar:   u.Avatar,
							Locality: u.Locality,
						}
					}
				}
			}
		}

		driverMap := make(map[bson.ObjectID]models.DriverSummary)
		if len(driverIDs) > 0 {
			dOpts := options.Find().SetProjection(bson.M{"_id": 1, "name": 1, "avatar": 1, "locality": 1})
			if dCur, dErr := config.GetCollection("drivers").Find(ctx, bson.M{"_id": bson.M{"$in": driverIDs}}, dOpts); dErr == nil {
				defer dCur.Close(ctx)
				for dCur.Next(ctx) {
					var d models.Driver
					if err := dCur.Decode(&d); err == nil {
						driverMap[d.ID] = models.DriverSummary{
							ID:       d.ID,
							Name:     d.Name,
							Avatar:   d.Avatar,
							Locality: d.Locality,
						}
					}
				}
			}
		}

		for i := range conversations {
			conversations[i].UnreadCount = unreadMap[conversations[i].ID]
			if u, ok := userMap[conversations[i].User]; ok {
				uCopy := u
				conversations[i].UserObj = &uCopy
			}
			if d, ok := driverMap[conversations[i].Driver]; ok {
				dCopy := d
				conversations[i].DriverObj = &dCopy
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{"conversations": conversations})
}

// GET /api/v1/messages/:conversationId
func GetMessages(c *gin.Context) {
	convOID, err := bson.ObjectIDFromHex(c.Param("conversationId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid conversation ID"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	roleVal, _ := c.Get("userRole")
	userRole, _ := roleVal.(string)

	if userRole != "user" && userRole != "driver" {
		c.JSON(http.StatusForbidden, gin.H{"message": "Only users and drivers can start conversations"})
		return
	}

	limit := 100
	if l, err := strconv.Atoi(c.Query("limit")); err == nil && l > 0 && l <= 200 {
		limit = l
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var conv models.Conversation
	if err := config.GetCollection("conversations").FindOne(ctx, bson.M{"_id": convOID}).Decode(&conv); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Conversation not found"})
		return
	}

	if !isConversationMember(&conv, userRole, userOID) {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}

	msgFilter := bson.M{"conversation": convOID}
	if beforeStr := strings.TrimSpace(c.Query("before")); beforeStr != "" {
		if beforeTime, pErr := time.Parse(time.RFC3339Nano, beforeStr); pErr == nil {
			msgFilter["createdAt"] = bson.M{"$lt": beforeTime}
		}
	}

	findOpts := options.Find().SetSort(bson.M{"createdAt": -1}).SetLimit(int64(limit))
	cursor, err := config.GetCollection("messages").Find(ctx, msgFilter, findOpts)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to fetch messages"})
		return
	}
	defer cursor.Close(ctx)

	var messages []models.Message
	if err := cursor.All(ctx, &messages); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to decode messages"})
		return
	}
	if messages == nil {
		messages = []models.Message{}
	}
	for i, j := 0, len(messages)-1; i < j; i, j = i+1, j-1 {
		messages[i], messages[j] = messages[j], messages[i]
	}

	// Mark messages from other party as read
	me := myModel(userRole)
	_, _ = config.GetCollection("messages").UpdateMany(ctx,
		bson.M{"conversation": convOID, "senderModel": bson.M{"$ne": me}, "read": false},
		bson.M{"$set": bson.M{"read": true, "updatedAt": time.Now()}},
	)

	c.JSON(http.StatusOK, gin.H{
		"messages": messages,
		"hasMore":  len(messages) == limit,
	})
}

// POST /api/v1/messages
func SendMessage(c *gin.Context) {
	var req sendMessageReq
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid request: " + err.Error()})
		return
	}

	cleanText := strings.TrimSpace(req.Text)
	if cleanText == "" {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Message cannot be empty"})
		return
	}
	if len(cleanText) > 4000 {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Message exceeds maximum length of 4000 characters"})
		return
	}

	convOID, err := bson.ObjectIDFromHex(req.ConversationID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid conversation ID"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	roleVal, _ := c.Get("userRole")
	userRole, _ := roleVal.(string)

	if userRole != "user" && userRole != "driver" {
		c.JSON(http.StatusForbidden, gin.H{"message": "Only users and drivers can start conversations"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var conv models.Conversation
	if err := config.GetCollection("conversations").FindOne(ctx, bson.M{"_id": convOID}).Decode(&conv); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Conversation not found"})
		return
	}

	if !isConversationMember(&conv, userRole, userOID) {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}

	me := myModel(userRole)
	now := time.Now()
	msg := models.Message{
		ID:           bson.NewObjectID(),
		Conversation: convOID,
		Sender:       userOID,
		SenderModel:  me,
		Text:         cleanText,
		Read:         false,
		CreatedAt:    now,
		UpdatedAt:    now,
	}

	_, err = config.GetCollection("messages").InsertOne(ctx, msg)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"message": "Failed to send message"})
		return
	}

	// Update preview on conversation (UTF-8 rune-safe truncation)
	preview := cleanText
	if len([]rune(preview)) > 100 {
		preview = utils.TruncateRunes(preview, 97) + "..."
	}
	_, _ = config.GetCollection("conversations").UpdateOne(ctx,
		bson.M{"_id": convOID},
		bson.M{"$set": bson.M{
			"lastMessage":     preview,
			"lastMessageAt":   now,
			"lastSenderModel": me,
			"updatedAt":       now,
		}},
	)

	// Determine recipient
	var recipientOID bson.ObjectID
	var recipientModel string
	if userRole == "user" {
		recipientOID = conv.Driver
		recipientModel = "Driver"
	} else {
		recipientOID = conv.User
		recipientModel = "User"
	}

	previewShort := utils.TruncateRunes(cleanText, 80)

	notif := models.Notification{
		ID:        bson.NewObjectID(),
		User:      recipientOID,
		UserModel: recipientModel,
		Title:     "New Message",
		Message:   previewShort,
		Type:      "message",
		Link:      "/messages/" + convOID.Hex(),
		Read:      false,
		CreatedAt: now,
		UpdatedAt: now,
	}
	_, _ = config.GetCollection("notifications").InsertOne(ctx, notif)

	// Broadcast via WebSocket
	socket.EmitChatMessage(convOID.Hex(), msg)
	socket.EmitNotification(recipientOID.Hex(), notif)

	c.JSON(http.StatusCreated, gin.H{"message": msg})
}

// PUT /api/v1/messages/:conversationId/read
func MarkConversationRead(c *gin.Context) {
	convOID, err := bson.ObjectIDFromHex(c.Param("conversationId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"message": "Invalid conversation ID"})
		return
	}

	userID, _ := c.Get("userId")
	userOID, _ := userID.(bson.ObjectID)
	roleVal, _ := c.Get("userRole")
	userRole, _ := roleVal.(string)

	if userRole != "user" && userRole != "driver" {
		c.JSON(http.StatusForbidden, gin.H{"message": "Only users and drivers can start conversations"})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	var conv models.Conversation
	if err := config.GetCollection("conversations").FindOne(ctx, bson.M{"_id": convOID}).Decode(&conv); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"message": "Conversation not found"})
		return
	}

	if !isConversationMember(&conv, userRole, userOID) {
		c.JSON(http.StatusForbidden, gin.H{"message": "Not authorized"})
		return
	}

	me := myModel(userRole)
	_, _ = config.GetCollection("messages").UpdateMany(ctx,
		bson.M{"conversation": convOID, "senderModel": bson.M{"$ne": me}, "read": false},
		bson.M{"$set": bson.M{"read": true, "updatedAt": time.Now()}},
	)

	c.JSON(http.StatusOK, gin.H{"message": "Marked as read"})
}
