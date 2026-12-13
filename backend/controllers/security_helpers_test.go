package controllers

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"testing"
)

func TestVerifyWebhookSignature(t *testing.T) {
	body := []byte(`{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_123","order_id":"order_456"}}}}`)
	secret := "rzp_whsec_test_secret"

	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	validSig := hex.EncodeToString(mac.Sum(nil))

	if !VerifyWebhookSignature(body, validSig, secret) {
		t.Fatal("expected valid HMAC webhook signature to succeed")
	}
	if VerifyWebhookSignature(body, "deadbeef", secret) {
		t.Fatal("expected mismatched webhook signature to fail")
	}
	if VerifyWebhookSignature(body, validSig, "") {
		t.Fatal("expected empty secret to reject webhook signature")
	}
	if VerifyWebhookSignature(body, "", secret) {
		t.Fatal("expected empty signature to fail")
	}
}
