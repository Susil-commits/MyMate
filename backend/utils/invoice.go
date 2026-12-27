package utils

import (
	"bytes"
	"fmt"
	"strings"
	"time"
	"unicode"

	"mymate-backend/models"

	"github.com/jung-kurt/gofpdf"
)

// sanitizePDFText strips non-ASCII characters unsupported by gofpdf's built-in Latin-1 fonts
// so customer names, Hindi/emoji addresses, or stops never produce garbled glyph output.
func sanitizePDFText(s string) string {
	s = strings.ReplaceAll(s, "₹", "Rs. ")
	s = strings.ReplaceAll(s, "\r", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r >= 0x20 && r <= 0x7e {
			b.WriteRune(r)
		} else if r >= 0xa0 && r <= 0xff {
			b.WriteRune(r)
		} else if unicode.IsSpace(r) {
			b.WriteByte(' ')
		}
	}
	return strings.TrimSpace(b.String())
}

func GenerateInvoicePDF(booking *models.Booking, user *models.User, driver *models.Driver) ([]byte, error) {
	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(20, 20, 20)
	pdf.AddPage()

	// Title
	pdf.SetFont("Arial", "B", 20)
	pdf.CellFormat(0, 15, "MyMate Invoice", "", 1, "C", false, 0, "")
	pdf.Ln(5)

	// Booking Info (use booking timestamp so re-downloading an old invoice preserves its date)
	invoiceDate := booking.UpdatedAt
	if invoiceDate.IsZero() {
		invoiceDate = booking.CreatedAt
	}
	if invoiceDate.IsZero() {
		invoiceDate = time.Now()
	}

	pdf.SetFont("Arial", "", 12)
	pdf.CellFormat(0, 8, fmt.Sprintf("Invoice Number: %s", booking.ID.Hex()), "", 1, "L", false, 0, "")
	pdf.CellFormat(0, 8, fmt.Sprintf("Date: %s", invoiceDate.Format("02/01/2006")), "", 1, "L", false, 0, "")
	pdf.Ln(4)

	// Customer & Driver
	userName := "Customer"
	userEmail := "N/A"
	if user != nil {
		if user.Name != "" {
			userName = user.Name
		}
		if user.Email != "" {
			userEmail = user.Email
		}
	}
	driverName := "Driver"
	driverEmail := "N/A"
	if driver != nil {
		if driver.Name != "" {
			driverName = driver.Name
		}
		if driver.Email != "" {
			driverEmail = driver.Email
		}
	}

	pdf.MultiCell(0, 7, fmt.Sprintf("Customer: %s (%s)", sanitizePDFText(userName), sanitizePDFText(userEmail)), "", "L", false)
	pdf.MultiCell(0, 7, fmt.Sprintf("Driver: %s (%s)", sanitizePDFText(driverName), sanitizePDFText(driverEmail)), "", "L", false)
	pdf.Ln(4)

	// Trip Details (MultiCell wraps long addresses safely inside margins)
	pdf.MultiCell(0, 7, fmt.Sprintf("Pickup: %s", sanitizePDFText(booking.PickupLocation)), "", "L", false)
	if booking.DropLocation != "" {
		pdf.MultiCell(0, 7, fmt.Sprintf("Drop: %s", sanitizePDFText(booking.DropLocation)), "", "L", false)
	}
	if len(booking.Stops) > 0 {
		cleaned := make([]string, 0, len(booking.Stops))
		for _, st := range booking.Stops {
			if t := sanitizePDFText(st); t != "" {
				cleaned = append(cleaned, t)
			}
		}
		if len(cleaned) > 0 {
			pdf.MultiCell(0, 7, fmt.Sprintf("Stops: %s", strings.Join(cleaned, ", ")), "", "L", false)
		}
	}
	pdf.CellFormat(0, 8, fmt.Sprintf("Hire Type: %s", sanitizePDFText(booking.HireType)), "", 1, "L", false, 0, "")
	pdf.CellFormat(0, 8, fmt.Sprintf("Start Date: %s", booking.StartDate.Format("02/01/2006 15:04")), "", 1, "L", false, 0, "")
	if booking.EndDate != nil && !booking.EndDate.IsZero() {
		pdf.CellFormat(0, 8, fmt.Sprintf("End Date: %s", booking.EndDate.Format("02/01/2006 15:04")), "", 1, "L", false, 0, "")
	}
	pdf.Ln(4)

	// Pricing breakdown
	pdf.CellFormat(0, 8, fmt.Sprintf("Base Amount: Rs. %.2f", booking.BaseAmount), "", 1, "L", false, 0, "")
	if booking.SurgeMultiplier > 1 {
		pdf.CellFormat(0, 8, fmt.Sprintf("Surge Multiplier: x%.2f", booking.SurgeMultiplier), "", 1, "L", false, 0, "")
	}
	if booking.DiscountAmount > 0 {
		pdf.CellFormat(0, 8, fmt.Sprintf("Discount (%s): - Rs. %.2f", sanitizePDFText(booking.PromoCode), booking.DiscountAmount), "", 1, "L", false, 0, "")
	}
	pdf.Ln(6)

	pdf.SetFont("Arial", "B", 16)
	pdf.CellFormat(0, 10, fmt.Sprintf("Total Paid: Rs. %.2f", booking.TotalAmount), "T", 1, "L", false, 0, "")
	pdf.Ln(15)

	pdf.SetFont("Arial", "I", 10)
	pdf.CellFormat(0, 8, "Thank you for using MyMate!", "", 1, "C", false, 0, "")

	var buf bytes.Buffer
	err := pdf.Output(&buf)
	if err != nil {
		return nil, err
	}

	return buf.Bytes(), nil
}
