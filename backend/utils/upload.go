package utils

import (
	"bytes"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"mymate-backend/config"

	"github.com/gin-gonic/gin"
)

var sharedUploadClient = &http.Client{
	Timeout: 20 * time.Second,
	Transport: &http.Transport{
		MaxIdleConns:        20,
		MaxIdleConnsPerHost: 10,
		IdleConnTimeout:     60 * time.Second,
	},
}

func sanitizeOwnerSlug(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			b.WriteRune(r)
		}
	}
	if b.Len() == 0 {
		return "upload"
	}
	return b.String()
}

// DefaultImageExtensions lists safe raster image formats for avatars and KYC uploads.
var DefaultImageExtensions = map[string]bool{
	".jpg":  true,
	".jpeg": true,
	".png":  true,
	".webp": true,
}

// DefaultDocumentExtensions lists safe image and PDF formats for KYC documents.
var DefaultDocumentExtensions = map[string]bool{
	".jpg":  true,
	".jpeg": true,
	".png":  true,
	".webp": true,
	".pdf":  true,
}

var allowedMimeByExt = map[string][]string{
	".jpg":  {"image/jpeg"},
	".jpeg": {"image/jpeg"},
	".png":  {"image/png"},
	".webp": {"image/webp"},
	".pdf":  {"application/pdf"},
}

func validateFileMagicBytes(f multipart.File, ext string) error {
	buf := make([]byte, 512)
	n, err := f.Read(buf)
	if err != nil && err != io.EOF {
		return fmt.Errorf("failed to inspect uploaded file")
	}
	if seeker, ok := f.(io.Seeker); ok {
		_, _ = seeker.Seek(0, io.SeekStart)
	}
	detected := http.DetectContentType(buf[:n])
	allowed, exists := allowedMimeByExt[ext]
	if !exists {
		return fmt.Errorf("unsupported file extension '%s'", ext)
	}
	for _, m := range allowed {
		if strings.HasPrefix(detected, m) {
			return nil
		}
	}
	return fmt.Errorf("file content (%s) does not match extension %s", detected, ext)
}

func uploadToCloudinary(fileBytes []byte, filename, folder, publicID string) (string, string, error) {
	cfg := config.AppConfig
	if cfg == nil || cfg.CloudinaryCloudName == "" || cfg.CloudinaryAPIKey == "" || cfg.CloudinaryAPISecret == "" {
		return "", "", fmt.Errorf("cloudinary not configured")
	}

	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	params := map[string]string{
		"folder":    folder,
		"public_id": publicID,
		"timestamp": timestamp,
	}

	keys := make([]string, 0, len(params))
	for k := range params {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	var sigParts []string
	for _, k := range keys {
		if params[k] != "" {
			sigParts = append(sigParts, fmt.Sprintf("%s=%s", k, params[k]))
		}
	}
	toSign := strings.Join(sigParts, "&") + cfg.CloudinaryAPISecret
	sum := sha1.Sum([]byte(toSign))
	signature := hex.EncodeToString(sum[:])

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	_ = writer.WriteField("api_key", cfg.CloudinaryAPIKey)
	_ = writer.WriteField("timestamp", timestamp)
	_ = writer.WriteField("folder", folder)
	_ = writer.WriteField("public_id", publicID)
	_ = writer.WriteField("signature", signature)

	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		return "", "", err
	}
	if _, err := part.Write(fileBytes); err != nil {
		return "", "", err
	}
	_ = writer.Close()

	endpoint := fmt.Sprintf("https://api.cloudinary.com/v1_1/%s/auto/upload", url.PathEscape(cfg.CloudinaryCloudName))
	req, err := http.NewRequest(http.MethodPost, endpoint, &body)
	if err != nil {
		return "", "", err
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())

	resp, err := sharedUploadClient.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", "", err
	}
	if resp.StatusCode >= 400 {
		return "", "", fmt.Errorf("cloudinary upload failed (%d): %s", resp.StatusCode, string(respBody))
	}

	var parsed struct {
		SecureURL string `json:"secure_url"`
		PublicID  string `json:"public_id"`
	}
	if err := json.Unmarshal(respBody, &parsed); err != nil || parsed.SecureURL == "" {
		return "", "", fmt.Errorf("invalid cloudinary response")
	}

	return parsed.SecureURL, parsed.PublicID, nil
}

// SaveValidatedUpload inspects a multipart file upload, enforces extension, magic-byte content,
// and size bounds, and persists either to Cloudinary (when configured) or sanitized local storage.
// Returns ("", "", 0, nil) when no file is present.
func SaveValidatedUpload(
	c *gin.Context,
	fieldName string,
	destDir string,
	ownerHex string,
	allowedExts map[string]bool,
	maxBytes int64,
) (publicURL string, safeFilename string, statusCode int, err error) {
	file, err := c.FormFile(fieldName)
	if err != nil || file == nil {
		return "", "", 0, nil
	}

	ext := strings.ToLower(filepath.Ext(filepath.Base(file.Filename)))
	if !allowedExts[ext] {
		return "", "", http.StatusBadRequest, fmt.Errorf("unsupported file type '%s' for %s", ext, fieldName)
	}

	if maxBytes > 0 && file.Size > maxBytes {
		return "", "", http.StatusBadRequest, fmt.Errorf("%s exceeds maximum allowed size (%d MB)", fieldName, maxBytes/(1024*1024))
	}

	src, err := file.Open()
	if err != nil {
		return "", "", http.StatusBadRequest, fmt.Errorf("unable to read uploaded %s", fieldName)
	}
	defer src.Close()

	if err := validateFileMagicBytes(src, ext); err != nil {
		return "", "", http.StatusBadRequest, err
	}

	safeFilename = fmt.Sprintf("%s-%d%s", sanitizeOwnerSlug(ownerHex), time.Now().UnixNano(), ext)

	// Prefer Cloudinary object storage in multi-pod / ephemeral container deployments when configured
	if config.AppConfig != nil &&
		config.AppConfig.CloudinaryCloudName != "" &&
		config.AppConfig.CloudinaryAPIKey != "" &&
		config.AppConfig.CloudinaryAPISecret != "" {
		limit := maxBytes
		if limit <= 0 {
			limit = 10 * 1024 * 1024
		}
		fileBytes, readErr := io.ReadAll(io.LimitReader(src, limit+1))
		if readErr == nil && int64(len(fileBytes)) <= limit {
			cloudFolder := strings.TrimPrefix(filepath.ToSlash(destDir), "uploads/")
			pubID := strings.TrimSuffix(safeFilename, ext)
			if url, cid, cloudErr := uploadToCloudinary(fileBytes, safeFilename, cloudFolder, pubID); cloudErr == nil {
				return url, cid, 0, nil
			}
		}
	}

	if err := os.MkdirAll(destDir, 0755); err != nil {
		return "", "", http.StatusInternalServerError, fmt.Errorf("failed to prepare upload directory")
	}

	targetPath := filepath.Join(destDir, safeFilename)
	if saveErr := c.SaveUploadedFile(file, targetPath); saveErr != nil {
		return "", "", http.StatusInternalServerError, fmt.Errorf("failed to save uploaded %s", fieldName)
	}

	return "/" + filepath.ToSlash(targetPath), safeFilename, 0, nil
}
