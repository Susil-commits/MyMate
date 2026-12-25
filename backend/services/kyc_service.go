package services

import (
	"encoding/base64"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"mymate-backend/config"
)

var sharedKycHTTPClient = &http.Client{
	Timeout: 8 * time.Second,
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 2 || !isAllowedKycHost(req.URL) {
			return http.ErrUseLastResponse
		}
		return nil
	},
}

func isAllowedKycHost(u *url.URL) bool {
	if u == nil || u.Scheme != "https" {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "res.cloudinary.com"
}

type KycResult struct {
	ExtractedLicenseNumber string   `json:"extractedLicenseNumber"`
	Confidence             int      `json:"confidence"`
	IsValid                bool     `json:"isValid"`
	Flags                  []string `json:"flags"`
	Method                 string   `json:"method,omitempty"`
}

var licenseRegexes = []*regexp.Regexp{
	regexp.MustCompile(`(?i)\b([A-Z]{2}[-\s]?\d{2}[-\s]?\d{4}[-\s]?\d{7})\b`),
	regexp.MustCompile(`(?i)\b([A-Z]{2}[-\s]?\d{2}[-\s]?\d{4}[-\s]?\d{6})\b`),
	regexp.MustCompile(`(?i)\b([A-Z]{2}\d{13})\b`),
}

func ValidateLicenseNumber(raw string) KycResult {
	upper := strings.ToUpper(strings.TrimSpace(raw))
	var extracted string

	for _, re := range licenseRegexes {
		match := re.FindStringSubmatch(upper)
		if len(match) > 1 {
			extracted = strings.ReplaceAll(strings.ReplaceAll(match[1], " ", ""), "-", "")
			break
		}
	}

	flags := []string{}
	if extracted == "" {
		flags = append(flags, "NO_LICENSE_NUMBER_FOUND")
	}

	confidence := 85
	if len(flags) > 0 {
		confidence = 30
	}

	return KycResult{
		ExtractedLicenseNumber: extracted,
		Confidence:             confidence,
		IsValid:                extracted != "",
		Flags:                  flags,
		Method:                 "pattern",
	}
}

// InspectLicenseDocument attempts Gemini Vision OCR on the uploaded license document URL or local path,
// and falls back cleanly to regex pattern extraction if vision OCR is unavailable.
func InspectLicenseDocument(imageURL string) KycResult {
	if config.AppConfig != nil && config.AppConfig.GeminiAPIKey != "" && imageURL != "" {
		imgBytes, mimeType := loadDocumentBytes(imageURL)
		if len(imgBytes) > 0 && mimeType != "" {
			b64 := base64.StdEncoding.EncodeToString(imgBytes)
			contents := []map[string]interface{}{
				{
					"role": "user",
					"parts": []map[string]interface{}{
						{
							"text": "Extract the Indian Driving Licence number from this document image (format like MH0220180012345 or DL-04-2019-1234567). Return ONLY the extracted licence number or NONE if unreadable.",
						},
						{
							"inline_data": map[string]string{
								"mime_type": mimeType,
								"data":      b64,
							},
						},
					},
				},
			}

			ocrText, err := CallGeminiCascade(contents, "You are an accurate Indian Driving Licence OCR extractor.")
			if err == nil && ocrText != "" {
				res := ValidateLicenseNumber(ocrText)
				res.Method = "gemini_vision"
				if res.IsValid {
					res.Confidence = 95
				}
				return res
			}
		}
	}

	res := ValidateLicenseNumber(imageURL)
	if !res.IsValid {
		res.Flags = append(res.Flags, "MANUAL_REVIEW_REQUIRED")
	}
	return res
}

func loadDocumentBytes(imageURL string) ([]byte, string) {
	const maxDocSize = 5 * 1024 * 1024

	// 1. Local /uploads/... file path (strictly confined inside ./uploads/)
	if strings.HasPrefix(imageURL, "/uploads/") {
		baseDir, baseErr := filepath.Abs("uploads")
		if baseErr != nil {
			return nil, ""
		}
		cleanRel := filepath.Clean(strings.TrimPrefix(imageURL, "/"))
		absTarget, absErr := filepath.Abs(cleanRel)
		if absErr != nil {
			return nil, ""
		}
		prefix := baseDir + string(os.PathSeparator)
		if strings.HasPrefix(absTarget, prefix) {
			if data, err := os.ReadFile(absTarget); err == nil && len(data) <= maxDocSize {
				return data, http.DetectContentType(data)
			}
		}
		return nil, ""
	}

	// 2. Remote HTTPS URL (strictly allowlisted to Cloudinary CDN to prevent SSRF)
	parsed, parseErr := url.Parse(imageURL)
	if parseErr == nil && isAllowedKycHost(parsed) {
		resp, err := sharedKycHTTPClient.Get(parsed.String())
		if err != nil {
			return nil, ""
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return nil, ""
		}
		data, err := io.ReadAll(io.LimitReader(resp.Body, maxDocSize))
		if err != nil || len(data) == 0 {
			return nil, ""
		}
		mime := resp.Header.Get("Content-Type")
		if mime == "" || mime == "application/octet-stream" {
			mime = http.DetectContentType(data)
		}
		if idx := strings.Index(mime, ";"); idx != -1 {
			mime = strings.TrimSpace(mime[:idx])
		}
		if strings.HasPrefix(mime, "image/") || mime == "application/pdf" {
			return data, mime
		}
	}

	return nil, ""
}
