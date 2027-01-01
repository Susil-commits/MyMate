package utils

import (
	"fmt"
	"strings"
	"time"

	"mymate-backend/models"
)

func escapeICSText(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, "\r\n", `\n`)
	s = strings.ReplaceAll(s, "\n", `\n`)
	s = strings.ReplaceAll(s, "\r", "")
	s = strings.ReplaceAll(s, ",", `\,`)
	s = strings.ReplaceAll(s, ";", `\;`)
	return s
}

func escapeICSParam(s string) string {
	s = strings.ReplaceAll(s, "\r", "")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.ReplaceAll(s, `"`, `'`)
	if strings.ContainsAny(s, ";:,") {
		return `"` + s + `"`
	}
	return s
}

func icsEventStatus(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "cancelled", "rejected":
		return "CANCELLED"
	case "pending":
		return "TENTATIVE"
	default:
		return "CONFIRMED"
	}
}

func GenerateICS(booking *models.Booking, user *models.User, driver *models.Driver) string {
	formatICSTime := func(t time.Time) string {
		return t.UTC().Format("20060102T150405Z")
	}

	start := booking.StartDate
	end := start.Add(1 * time.Hour)
	if booking.EndDate != nil && !booking.EndDate.IsZero() && booking.EndDate.After(start) {
		end = *booking.EndDate
	}

	driverName := "Driver"
	driverEmail := "driver@example.com"
	if driver != nil {
		if driver.Name != "" {
			driverName = driver.Name
		}
		if driver.Email != "" {
			driverEmail = driver.Email
		}
	}

	userName := "Customer"
	userEmail := "user@example.com"
	if user != nil {
		if user.Name != "" {
			userName = user.Name
		}
		if user.Email != "" {
			userEmail = user.Email
		}
	}

	uid := fmt.Sprintf("booking-%s@mymate.com", booking.ID.Hex())
	now := formatICSTime(time.Now())
	cleanUserEmail := strings.Map(func(r rune) rune {
		if r == '\r' || r == '\n' || r == ' ' {
			return -1
		}
		return r
	}, userEmail)
	cleanDriverEmail := strings.Map(func(r rune) rune {
		if r == '\r' || r == '\n' || r == ' ' {
			return -1
		}
		return r
	}, driverEmail)

	lines := []string{
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//MyMate//Booking Calendar//EN",
		"CALSCALE:GREGORIAN",
		"METHOD:REQUEST",
		"BEGIN:VEVENT",
		fmt.Sprintf("UID:%s", uid),
		fmt.Sprintf("DTSTAMP:%s", now),
		fmt.Sprintf("DTSTART:%s", formatICSTime(start)),
		fmt.Sprintf("DTEND:%s", formatICSTime(end)),
		fmt.Sprintf("SUMMARY:MyMate Booking with %s", escapeICSText(driverName)),
		fmt.Sprintf("DESCRIPTION:Booking ID: %s\\nPickup: %s\\nDrop: %s\\nPurpose: %s", booking.ID.Hex(), escapeICSText(booking.PickupLocation), escapeICSText(booking.DropLocation), escapeICSText(booking.Purpose)),
		fmt.Sprintf("LOCATION:%s", escapeICSText(booking.PickupLocation)),
		fmt.Sprintf("STATUS:%s", icsEventStatus(booking.Status)),
		"ORGANIZER;CN=MyMate:mailto:noreply@mymate.com",
		fmt.Sprintf("ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=%s:mailto:%s", escapeICSParam(userName), cleanUserEmail),
		fmt.Sprintf("ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;CN=%s:mailto:%s", escapeICSParam(driverName), cleanDriverEmail),
		"END:VEVENT",
		"END:VCALENDAR",
	}

	return strings.Join(lines, "\r\n") + "\r\n"
}
