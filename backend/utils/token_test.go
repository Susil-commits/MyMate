package utils_test

import (
	"testing"

	"mymate-backend/config"
	"mymate-backend/utils"

	"go.mongodb.org/mongo-driver/v2/bson"
)

func TestTokenPurposeSeparation(t *testing.T) {
	config.AppConfig = &config.Config{
		JWTSecret: "unit-test-secret-key-at-least-32-chars",
	}

	id := bson.NewObjectID()

	authTok, err := utils.GenerateToken(id, "user", 3)
	if err != nil {
		t.Fatalf("GenerateToken failed: %v", err)
	}
	claims, err := utils.VerifyToken(authTok)
	if err != nil {
		t.Fatalf("VerifyToken rejected valid auth token: %v", err)
	}
	if claims.ID != id.Hex() || claims.Role != "user" || claims.TV != 3 {
		t.Errorf("unexpected claims: %+v", claims)
	}

	// Regular auth token must not be accepted as a 2FA challenge token
	if _, err := utils.Verify2FAChallengeToken(authTok); err == nil {
		t.Errorf("expected Verify2FAChallengeToken to reject regular auth token")
	}

	challengeTok, err := utils.Generate2FAChallengeToken(id, "driver", 1)
	if err != nil {
		t.Fatalf("Generate2FAChallengeToken failed: %v", err)
	}

	// 2FA challenge token MUST NOT pass VerifyToken
	if _, err := utils.VerifyToken(challengeTok); err == nil {
		t.Errorf("expected VerifyToken to reject 2fa_challenge token")
	}

	cClaims, err := utils.Verify2FAChallengeToken(challengeTok)
	if err != nil {
		t.Fatalf("Verify2FAChallengeToken rejected valid challenge token: %v", err)
	}
	if cClaims.ID != id.Hex() || cClaims.Role != "driver" {
		t.Errorf("unexpected 2FA challenge claims: %+v", cClaims)
	}
}
