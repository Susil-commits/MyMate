package utils

import (
	"strings"
	"testing"
	"time"

	"mymate-backend/models"

	"go.mongodb.org/mongo-driver/v2/bson"
)

func TestGenerateICS_StatusAndSanitization(t *testing.T) {
	start := time.Date(2026, 5, 10, 9, 0, 0, 0, time.UTC)
	earlier := start.Add(-2 * time.Hour)

	booking := &models.Booking{
		ID:             bson.NewObjectID(),
		StartDate:      start,
		EndDate:        &earlier,
		Status:         "cancelled",
		PickupLocation: "Gate 1, Terminal 3\r\nSTATUS:CONFIRMED",
		DropLocation:   "Cyber City; Tower B",
		Purpose:        "Airport transfer",
	}
	user := &models.User{
		Name:  `Asha; "VIP": Rider`,
		Email: "asha@example.com\r\nBcc:evil@x.com",
	}
	driver := &models.Driver{
		Name:  "Rajesh, Driver",
		Email: "rajesh@example.com",
	}

	ics := GenerateICS(booking, user, driver)

	if !strings.Contains(ics, "STATUS:CANCELLED\r\n") {
		t.Fatalf("expected STATUS:CANCELLED, got:\n%s", ics)
	}
	if !strings.Contains(ics, "DTEND:20260510T100000Z\r\n") {
		t.Fatalf("expected fallback DTEND +1h when EndDate < StartDate, got:\n%s", ics)
	}
	if !strings.Contains(ics, `CN="Asha; 'VIP': Rider":mailto:asha@example.comBcc:evil@x.com`) {
		t.Fatalf("expected quoted/sanitized CN and stripped CRLF email, got:\n%s", ics)
	}
	if !strings.Contains(ics, `CN="Rajesh, Driver":mailto:rajesh@example.com`) {
		t.Fatalf("expected quoted driver CN, got:\n%s", ics)
	}
	if strings.Contains(ics, "\r\nSTATUS:CONFIRMED\r\n") {
		t.Fatalf("injected CRLF line should not appear in ICS output:\n%s", ics)
	}
}
