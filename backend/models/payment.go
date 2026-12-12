package models

import (
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type Payment struct {
	ID                bson.ObjectID `bson:"_id,omitempty" json:"_id"`
	Booking           bson.ObjectID `bson:"booking,omitempty" json:"booking,omitempty"`
	User              bson.ObjectID `bson:"user" json:"user"`
	Driver            bson.ObjectID `bson:"driver,omitempty" json:"driver,omitempty"`
	OwnerModel        string        `bson:"ownerModel,omitempty" json:"ownerModel,omitempty"`
	Type              string        `bson:"type,omitempty" json:"type,omitempty"`     // "booking" or "wallet_topup"
	Method            string        `bson:"method,omitempty" json:"method,omitempty"` // "razorpay" or "wallet"
	Amount            float64       `bson:"amount" json:"amount"`
	Currency          string        `bson:"currency" json:"currency"`
	RazorpayOrderID   string        `bson:"razorpayOrderId,omitempty" json:"razorpayOrderId,omitempty"`
	RazorpayPaymentID string        `bson:"razorpayPaymentId,omitempty" json:"razorpayPaymentId,omitempty"`
	RazorpaySignature string        `bson:"razorpaySignature,omitempty" json:"razorpaySignature,omitempty"`
	Status            string        `bson:"status" json:"status"`
	PaidAt            *time.Time    `bson:"paidAt,omitempty" json:"paidAt,omitempty"`
	CreatedAt         time.Time     `bson:"createdAt" json:"createdAt"`
	UpdatedAt         time.Time     `bson:"updatedAt" json:"updatedAt"`
}
