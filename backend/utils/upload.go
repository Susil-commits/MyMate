package utils

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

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

// SaveValidatedUpload inspects a multipart file upload, enforces extension and size bounds,
// and saves it with a sanitized collision-free filename. Returns ("", "", 0, nil) when no file is present.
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

	if err := os.MkdirAll(destDir, 0755); err != nil {
		return "", "", http.StatusInternalServerError, fmt.Errorf("failed to prepare upload directory")
	}

	safeFilename = fmt.Sprintf("%s-%d%s", ownerHex, time.Now().UnixNano(), ext)
	targetPath := filepath.Join(destDir, safeFilename)
	if saveErr := c.SaveUploadedFile(file, targetPath); saveErr != nil {
		return "", "", http.StatusInternalServerError, fmt.Errorf("failed to save uploaded %s", fieldName)
	}

	return "/" + filepath.ToSlash(targetPath), safeFilename, 0, nil
}
