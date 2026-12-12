package controllers

import (
	"testing"
	"time"

	"mymate-backend/models"
)

func TestComputeAmountAndSameDayHandling(t *testing.T) {
	driver := &models.Driver{
		HourlyRate: 250,
		DailyRate:  1600,
	}

	start := time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC)

	// Same calendar day end in monthly/daily mode should bill 1 day, not 30 days
	sameDayEnd := time.Date(2026, 12, 20, 9, 0, 0, 0, time.UTC)
	amt := computeAmount("monthly", start, &sameDayEnd, driver)
	if amt != 1600 {
		t.Errorf("expected 1600 for same-day monthly/daily booking, got %.2f", amt)
	}

	// Omitted end date in monthly mode defaults to 30 days
	amt30 := computeAmount("monthly", start, nil, driver)
	if amt30 != 30*1600 {
		t.Errorf("expected 48000 for 30-day open monthly plan, got %.2f", amt30)
	}

	// Temporary 3.5h rounds up to 4 hours
	endTemp := start.Add(210 * time.Minute)
	amtTemp := computeAmount("temporary", start, &endTemp, driver)
	if amtTemp != 4*250 {
		t.Errorf("expected 1000 for 3.5h temporary trip, got %.2f", amtTemp)
	}
}

func TestParseBookingTime(t *testing.T) {
	cases := []struct {
		input string
		valid bool
	}{
		{"2026-12-20", true},
		{"2026-12-20T14:30", true},
		{"2026-12-20T14:30:00Z", true},
		{"2026-12-20T14:30:00.000Z", true},
		{"not-a-date", false},
	}

	for _, tc := range cases {
		_, err := parseBookingTime(tc.input)
		if tc.valid && err != nil {
			t.Errorf("expected %q to parse cleanly, got error: %v", tc.input, err)
		}
		if !tc.valid && err == nil {
			t.Errorf("expected %q to fail parsing", tc.input)
		}
	}
}

func TestEscapeCSVCell(t *testing.T) {
	if got := escapeCSVCell("=CMD('calc')"); got != "'=CMD('calc')" {
		t.Errorf("expected formula escape, got %q", got)
	}
	if got := escapeCSVCell("+SUM(1,2)"); got != "'+SUM(1,2)" {
		t.Errorf("expected formula escape for +, got %q", got)
	}
	if got := escapeCSVCell("Rohan Sharma"); got != "Rohan Sharma" {
		t.Errorf("expected safe string untouched, got %q", got)
	}
}
