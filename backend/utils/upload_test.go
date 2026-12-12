package utils_test

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"mymate-backend/utils"
)

func buildMultipartRequest(t *testing.T, fieldName, filename string, payload []byte) *http.Request {
	t.Helper()
	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile(fieldName, filename)
	if err != nil {
		t.Fatalf("failed to create form file: %v", err)
	}
	if _, err := part.Write(payload); err != nil {
		t.Fatalf("failed to write payload: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("failed to close writer: %v", err)
	}
	req := httptest.NewRequest(http.MethodPost, "/upload", body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	return req
}

func TestSaveValidatedUpload_Scenarios(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tempDir := t.TempDir()

	t.Run("Accepts safe JPG image and neutralizes path traversal filename", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		validJPG := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00, 0x01}
		c.Request = buildMultipartRequest(t, "avatar", "../../evil/hack.jpg", validJPG)

		destDir := filepath.Join(tempDir, "avatars")
		url, safeName, status, err := utils.SaveValidatedUpload(
			c, "avatar", destDir, "driver123", utils.DefaultImageExtensions, 1024*1024,
		)
		if err != nil || status != 0 {
			t.Fatalf("expected clean upload, got status=%d err=%v", status, err)
		}
		if strings.Contains(safeName, "..") || !strings.HasPrefix(safeName, "driver123-") || !strings.HasSuffix(safeName, ".jpg") {
			t.Errorf("unexpected sanitized filename: %q", safeName)
		}
		if !strings.HasSuffix(url, safeName) {
			t.Errorf("expected URL ending in %q, got %q", safeName, url)
		}
		if _, statErr := os.Stat(filepath.Join(destDir, safeName)); statErr != nil {
			t.Errorf("expected saved file to exist on disk: %v", statErr)
		}
	})

	t.Run("Rejects spoofed MIME header masquerading as JPG", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = buildMultipartRequest(t, "avatar", "spoof.jpg", []byte("<html><script>alert(1)</script></html>"))

		_, _, status, err := utils.SaveValidatedUpload(
			c, "avatar", filepath.Join(tempDir, "avatars"), "driver123", utils.DefaultImageExtensions, 1024*1024,
		)
		if err == nil || status != http.StatusBadRequest {
			t.Errorf("expected 400 Bad Request for spoofed content type, got status=%d err=%v", status, err)
		}
	})

	t.Run("Rejects disallowed executable file extension", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = buildMultipartRequest(t, "avatar", "shell.exe", []byte("MZ"))

		_, _, status, err := utils.SaveValidatedUpload(
			c, "avatar", filepath.Join(tempDir, "avatars"), "driver123", utils.DefaultImageExtensions, 1024*1024,
		)
		if err == nil || status != http.StatusBadRequest {
			t.Errorf("expected 400 Bad Request for .exe upload, got status=%d err=%v", status, err)
		}
	})

	t.Run("Rejects oversized file payload", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		oversized := make([]byte, 2048)
		c.Request = buildMultipartRequest(t, "avatar", "large.png", oversized)

		_, _, status, err := utils.SaveValidatedUpload(
			c, "avatar", filepath.Join(tempDir, "avatars"), "driver123", utils.DefaultImageExtensions, 1024,
		)
		if err == nil || status != http.StatusBadRequest {
			t.Errorf("expected 400 Bad Request for oversized upload, got status=%d err=%v", status, err)
		}
	})

	t.Run("Returns empty without error when field omitted", func(t *testing.T) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodPost, "/upload", nil)

		url, safeName, status, err := utils.SaveValidatedUpload(
			c, "avatar", filepath.Join(tempDir, "avatars"), "driver123", utils.DefaultImageExtensions, 1024,
		)
		if err != nil || status != 0 || url != "" || safeName != "" {
			t.Errorf("expected empty noop when no file present, got url=%q name=%q status=%d err=%v", url, safeName, status, err)
		}
	})
}
