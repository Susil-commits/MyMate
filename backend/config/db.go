package config

import (
	"context"
	"log"
	"net/url"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

var (
	MongoClient *mongo.Client
	DB          *mongo.Database
)

func ConnectDB(uris ...string) (*mongo.Client, error) {
	uri := ""
	if len(uris) > 0 && uris[0] != "" {
		uri = uris[0]
	} else if AppConfig != nil {
		uri = AppConfig.MongoURI
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	clientOpts := options.Client().ApplyURI(uri).
		SetMaxPoolSize(100).
		SetMinPoolSize(10).
		SetMaxConnIdleTime(60 * time.Second).
		SetConnectTimeout(10 * time.Second).
		SetServerSelectionTimeout(5 * time.Second)

	client, err := mongo.Connect(clientOpts)
	if err != nil {
		return nil, err
	}

	err = client.Ping(ctx, nil)
	if err != nil {
		return nil, err
	}

	MongoClient = client
	dbName := "mymate"
	if u, err := url.Parse(uri); err == nil {
		path := strings.TrimPrefix(u.Path, "/")
		if path != "" && path != "admin" {
			dbName = path
		}
	}
	DB = client.Database(dbName)

	log.Printf("[MongoDB] Connected to database: %s", dbName)

	// Ensure Indexes
	go initIndexes(DB)

	return client, nil
}

func GetCollection(name string) *mongo.Collection {
	if DB == nil {
		return nil
	}
	return DB.Collection(name)
}

func initIndexes(db *mongo.Database) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	// 1. Users Indexes
	_, _ = db.Collection("users").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "email", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
		{
			Keys: bson.D{{Key: "createdAt", Value: -1}},
		},
		{
			Keys:    bson.D{{Key: "resetPasswordToken", Value: 1}},
			Options: options.Index().SetSparse(true),
		},
		{
			Keys:    bson.D{{Key: "emailVerificationToken", Value: 1}},
			Options: options.Index().SetSparse(true),
		},
	})

	// 1b. Admins Indexes
	_, _ = db.Collection("admins").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "email", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
	})

	// 2. Drivers Indexes (including 2dsphere, text search, and compound search indexes)
	_, _ = db.Collection("drivers").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "email", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
		{
			Keys:    bson.D{{Key: "licenseNumber", Value: 1}},
			Options: options.Index().SetUnique(true).SetSparse(true),
		},
		{
			Keys: bson.D{{Key: "location", Value: "2dsphere"}},
		},
		{
			Keys: bson.D{
				{Key: "name", Value: "text"},
				{Key: "locality", Value: "text"},
				{Key: "bio", Value: "text"},
				{Key: "vehicleTypes", Value: "text"},
			},
		},
		{
			Keys: bson.D{
				{Key: "kycStatus", Value: 1},
				{Key: "isActive", Value: 1},
				{Key: "deletedAt", Value: 1},
				{Key: "averageRating", Value: -1},
			},
		},
		{
			Keys: bson.D{
				{Key: "locality", Value: 1},
				{Key: "availability", Value: 1},
			},
		},
		{
			Keys:    bson.D{{Key: "resetPasswordToken", Value: 1}},
			Options: options.Index().SetSparse(true),
		},
		{
			Keys:    bson.D{{Key: "emailVerificationToken", Value: 1}},
			Options: options.Index().SetSparse(true),
		},
	})

	// 3. Bookings Indexes
	_, _ = db.Collection("bookings").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys: bson.D{{Key: "user", Value: 1}, {Key: "status", Value: 1}},
		},
		{
			Keys: bson.D{{Key: "user", Value: 1}, {Key: "createdAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "driver", Value: 1}, {Key: "status", Value: 1}},
		},
		{
			Keys: bson.D{{Key: "driver", Value: 1}, {Key: "createdAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "user", Value: 1}, {Key: "driver", Value: 1}, {Key: "status", Value: 1}},
		},
		{
			Keys: bson.D{{Key: "createdAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "status", Value: 1}, {Key: "createdAt", Value: 1}},
		},
		{
			Keys: bson.D{{Key: "paymentStatus", Value: 1}, {Key: "createdAt", Value: -1}},
		},
	})

	// 4. Payments Index
	_, _ = db.Collection("payments").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "razorpayOrderId", Value: 1}},
			Options: options.Index().SetSparse(true),
		},
		{
			Keys: bson.D{{Key: "razorpayOrderId", Value: 1}, {Key: "user", Value: 1}, {Key: "status", Value: 1}},
		},
		{
			Keys: bson.D{{Key: "booking", Value: 1}, {Key: "status", Value: 1}},
		},
	})

	// 5. Reviews Index
	_, _ = db.Collection("reviews").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "booking", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
		{
			Keys:    bson.D{{Key: "user", Value: 1}, {Key: "booking", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
		{
			Keys: bson.D{{Key: "driver", Value: 1}, {Key: "createdAt", Value: -1}},
		},
	})

	// 6. Favorites Index
	_, _ = db.Collection("favorites").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "user", Value: 1}, {Key: "driver", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
	})

	// 7. Conversations Index
	_, _ = db.Collection("conversations").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "user", Value: 1}, {Key: "driver", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
		{
			Keys: bson.D{{Key: "user", Value: 1}, {Key: "lastMessageAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "driver", Value: 1}, {Key: "lastMessageAt", Value: -1}},
		},
	})

	// 8. Notifications Index
	_, _ = db.Collection("notifications").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys: bson.D{{Key: "user", Value: 1}, {Key: "userModel", Value: 1}, {Key: "read", Value: 1}, {Key: "createdAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "user", Value: 1}, {Key: "userModel", Value: 1}, {Key: "createdAt", Value: -1}},
		},
	})

	// 9. Wallet Transactions Index (Optimizes wallet page & driver balance history queries)
	_, _ = db.Collection("wallet_transactions").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "owner", Value: 1},
				{Key: "ownerModel", Value: 1},
				{Key: "createdAt", Value: -1},
			},
		},
	})

	// 10. Messages Index (Optimizes chat retrieval and unread counts per conversation)
	_, _ = db.Collection("messages").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "conversation", Value: 1},
				{Key: "createdAt", Value: 1},
			},
		},
		{
			Keys: bson.D{
				{Key: "conversation", Value: 1},
				{Key: "read", Value: 1},
				{Key: "senderModel", Value: 1},
			},
		},
	})

	// 11. Promo Codes & Audit Logs Indexes
	_, _ = db.Collection("promocodes").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "code", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
	})
	_, _ = db.Collection("audit_logs").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys: bson.D{{Key: "createdAt", Value: -1}},
		},
	})

	// 11. Corporate Organizations Indexes
	_, _ = db.Collection("organizations").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "gstin", Value: 1}},
			Options: options.Index().SetUnique(true).SetSparse(true),
		},
		{
			Keys: bson.D{{Key: "adminUser", Value: 1}, {Key: "isActive", Value: 1}},
		},
		{
			Keys: bson.D{{Key: "members", Value: 1}, {Key: "isActive", Value: 1}},
		},
	})

	// 12. Chauffeur Shifts Indexes (Optimizes atomic conflict detection and org roster listing)
	_, _ = db.Collection("shifts").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "driverId", Value: 1},
				{Key: "status", Value: 1},
				{Key: "startDate", Value: 1},
				{Key: "endDate", Value: 1},
			},
		},
		{
			Keys: bson.D{{Key: "organizationId", Value: 1}, {Key: "createdAt", Value: -1}},
		},
	})

	// 13. Driver Payouts Indexes
	_, _ = db.Collection("payouts").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "referenceId", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
		{
			Keys: bson.D{{Key: "driverId", Value: 1}, {Key: "createdAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "status", Value: 1}, {Key: "createdAt", Value: -1}},
		},
	})

	// 14. Emergency SOS Incidents Indexes
	_, _ = db.Collection("incidents").Indexes().CreateMany(ctx, []mongo.IndexModel{
		{
			Keys: bson.D{{Key: "bookingId", Value: 1}, {Key: "createdAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "status", Value: 1}, {Key: "createdAt", Value: -1}},
		},
	})

	log.Println("[MongoDB] Indexes initialized.")
}
