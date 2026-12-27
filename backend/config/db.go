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
	ensureIndexes(ctx, db, "users", []mongo.IndexModel{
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
	ensureIndexes(ctx, db, "admins", []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "email", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
	})

	// 2. Drivers Indexes (including 2dsphere, text search, and compound search indexes)
	ensureIndexes(ctx, db, "drivers", []mongo.IndexModel{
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
				{Key: "kycStatus", Value: 1},
				{Key: "profileCompleted", Value: 1},
				{Key: "deletedAt", Value: 1},
				{Key: "updatedAt", Value: -1},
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
	ensureIndexes(ctx, db, "bookings", []mongo.IndexModel{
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
		{
			Keys:    bson.D{{Key: "organizationId", Value: 1}, {Key: "createdAt", Value: -1}},
			Options: options.Index().SetSparse(true),
		},
	})

	// 4. Payments Index
	ensureIndexes(ctx, db, "payments", []mongo.IndexModel{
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
	ensureIndexes(ctx, db, "reviews", []mongo.IndexModel{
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
	ensureIndexes(ctx, db, "favorites", []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "user", Value: 1}, {Key: "driver", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
	})

	// 7. Conversations Index
	ensureIndexes(ctx, db, "conversations", []mongo.IndexModel{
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
	ensureIndexes(ctx, db, "notifications", []mongo.IndexModel{
		{
			Keys: bson.D{{Key: "user", Value: 1}, {Key: "userModel", Value: 1}, {Key: "read", Value: 1}, {Key: "createdAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "user", Value: 1}, {Key: "userModel", Value: 1}, {Key: "createdAt", Value: -1}},
		},
	})

	// 9. Wallet Transactions Index (Optimizes wallet page & driver balance history queries)
	ensureIndexes(ctx, db, "wallet_transactions", []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "owner", Value: 1},
				{Key: "ownerModel", Value: 1},
				{Key: "createdAt", Value: -1},
			},
		},
	})

	// 10. Messages Index (Optimizes chat retrieval and unread counts per conversation)
	ensureIndexes(ctx, db, "messages", []mongo.IndexModel{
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
	ensureIndexes(ctx, db, "promocodes", []mongo.IndexModel{
		{
			Keys:    bson.D{{Key: "code", Value: 1}},
			Options: options.Index().SetUnique(true),
		},
	})
	ensureIndexes(ctx, db, "audit_logs", []mongo.IndexModel{
		{
			Keys: bson.D{{Key: "createdAt", Value: -1}},
		},
	})

	// 11. Corporate Organizations Indexes
	ensureIndexes(ctx, db, "organizations", []mongo.IndexModel{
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
	ensureIndexes(ctx, db, "shifts", []mongo.IndexModel{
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
	ensureIndexes(ctx, db, "payouts", []mongo.IndexModel{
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
	ensureIndexes(ctx, db, "incidents", []mongo.IndexModel{
		{
			Keys: bson.D{{Key: "bookingId", Value: 1}, {Key: "createdAt", Value: -1}},
		},
		{
			Keys: bson.D{{Key: "status", Value: 1}, {Key: "createdAt", Value: -1}},
		},
	})

	log.Println("[MongoDB] Indexes initialized.")
}

func ensureIndexes(ctx context.Context, db *mongo.Database, name string, models []mongo.IndexModel) {
	if _, err := db.Collection(name).Indexes().CreateMany(ctx, models); err != nil {
		log.Printf("[MongoDB Warning] Index creation failed on collection '%s': %v", name, err)
	}
}
