package utils

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"

	"mymate-backend/models"
)

func TestGenerateInvoicePDF_UnicodeAndLongAddresses(t *testing.T) {
	booking := &models.Booking{
		ID:              bson.NewObjectID(),
		HireType:        "temporary",
		PickupLocation:  strings.Repeat("DLF Cyber City Gurugram Sector 24 ", 4) + "₹500 🚗",
		DropLocation:    "Indira Gandhi International Airport Terminal 3, New Delhi",
		Stops:           []string{"Connaught Place", "India Gate"},
		BaseAmount:      1000,
		SurgeMultiplier: 1.5,
		DiscountAmount:  100,
		PromoCode:       "SAVE100",
		TotalAmount:     1400,
		StartDate:       time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC),
		UpdatedAt:       time.Date(2026, 12, 20, 12, 0, 0, 0, time.UTC),
	}
	user := &models.User{Name: "अर्जुन शर्मा", Email: "arjun@example.com"}
	driver := &models.Driver{Name: "Vikram Singh", Email: "vikram@example.com"}

	pdfBytes, err := GenerateInvoicePDF(booking, user, driver)
	if err != nil {
		t.Fatalf("GenerateInvoicePDF failed: %v", err)
	}
	if !bytes.HasPrefix(pdfBytes, []byte("%PDF-")) {
		t.Fatalf("expected valid PDF header, got %q", string(pdfBytes[:8]))
	}
}

func TestSanitizePDFText(t *testing.T) {
	got := sanitizePDFText("Fare ₹500\nLine 2 🚗")
	if got != "Fare Rs. 500 Line 2" {
		t.Fatalf("unexpected sanitized PDF text: %q", got)
	}
}
