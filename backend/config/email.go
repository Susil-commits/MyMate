package config

import (
	"crypto/tls"
	"fmt"
	"html"
	"log"
	"net"
	"net/smtp"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// emailSem bounds concurrent outbound SMTP goroutines under traffic spikes.
var emailSem = make(chan struct{}, 10)

func sanitizeHeaderVal(v string) string {
	v = strings.ReplaceAll(v, "\r", "")
	v = strings.ReplaceAll(v, "\n", "")
	return strings.TrimSpace(v)
}

type EmailPayload struct {
	To      string
	Subject string
	HTML    string
	Text    string
}

func SendEmail(payload EmailPayload) error {
	cfg := AppConfig
	safeTo := sanitizeHeaderVal(payload.To)
	safeSubject := sanitizeHeaderVal(payload.Subject)
	if cfg == nil || cfg.SMTPHost == "" || cfg.SMTPUser == "" {
		log.Printf("[Email Mock] Would send to: %s | Subject: %s", safeTo, safeSubject)
		return nil
	}

	from := cfg.SMTPFrom
	if from == "" {
		from = cfg.SMTPUser
	}
	from = sanitizeHeaderVal(from)

	headers := make(map[string]string)
	headers["From"] = fmt.Sprintf("MyMate <%s>", from)
	headers["To"] = safeTo
	headers["Subject"] = safeSubject
	headers["MIME-Version"] = "1.0"
	headers["Content-Type"] = "text/html; charset=UTF-8"

	message := ""
	for k, v := range headers {
		message += fmt.Sprintf("%s: %s\r\n", k, v)
	}
	message += "\r\n" + payload.HTML

	addr := net.JoinHostPort(cfg.SMTPHost, strconv.Itoa(cfg.SMTPPort))
	auth := smtp.PlainAuth("", cfg.SMTPUser, cfg.SMTPPass, cfg.SMTPHost)

	// Attempt connection with TLS or STARTTLS with strict timeout & bounded concurrency
	go func() {
		emailSem <- struct{}{}
		defer func() {
			<-emailSem
			if r := recover(); r != nil {
				log.Printf("[Email Error] Panic sending email: %v", r)
			}
		}()

		dialer := &net.Dialer{Timeout: 10 * time.Second}
		var err error
		if cfg.SMTPPort == 465 {
			tlsconfig := &tls.Config{
				InsecureSkipVerify: false,
				ServerName:         cfg.SMTPHost,
			}
			conn, dialErr := tls.DialWithDialer(dialer, "tcp", addr, tlsconfig)
			if dialErr != nil {
				log.Printf("[Email Error] TLS Dial failed: %v", dialErr)
				return
			}
			_ = conn.SetDeadline(time.Now().Add(15 * time.Second))
			defer conn.Close()

			c, clientErr := smtp.NewClient(conn, cfg.SMTPHost)
			if clientErr != nil {
				log.Printf("[Email Error] Client creation failed: %v", clientErr)
				return
			}
			defer func() { _ = c.Quit() }()

			if err = c.Auth(auth); err != nil {
				log.Printf("[Email Error] Auth failed: %v", err)
				return
			}
			if err = c.Mail(from); err != nil {
				log.Printf("[Email Error] MAIL FROM failed: %v", err)
				return
			}
			if err = c.Rcpt(safeTo); err != nil {
				log.Printf("[Email Error] RCPT TO failed: %v", err)
				return
			}
			w, dataErr := c.Data()
			if dataErr != nil {
				log.Printf("[Email Error] DATA failed: %v", dataErr)
				return
			}
			if _, err = w.Write([]byte(message)); err != nil {
				_ = w.Close()
				log.Printf("[Email Error] Write failed: %v", err)
				return
			}
			if err = w.Close(); err != nil {
				log.Printf("[Email Error] Close failed: %v", err)
				return
			}
		} else {
			conn, dialErr := dialer.Dial("tcp", addr)
			if dialErr != nil {
				log.Printf("[Email Warning] Failed to dial SMTP %s: %v", addr, dialErr)
				return
			}
			_ = conn.SetDeadline(time.Now().Add(15 * time.Second))
			defer conn.Close()

			c, clientErr := smtp.NewClient(conn, cfg.SMTPHost)
			if clientErr != nil {
				log.Printf("[Email Warning] Failed to init SMTP client: %v", clientErr)
				return
			}
			defer func() { _ = c.Quit() }()
			if ok, _ := c.Extension("STARTTLS"); ok {
				if err = c.StartTLS(&tls.Config{ServerName: cfg.SMTPHost}); err != nil {
					log.Printf("[Email Warning] STARTTLS failed: %v", err)
					return
				}
			}
			if err = c.Auth(auth); err != nil {
				log.Printf("[Email Warning] SMTP auth failed: %v", err)
				return
			}
			if err = c.Mail(from); err != nil {
				log.Printf("[Email Warning] SMTP MAIL failed: %v", err)
				return
			}
			if err = c.Rcpt(safeTo); err != nil {
				log.Printf("[Email Warning] SMTP RCPT failed: %v", err)
				return
			}
			w, dataErr := c.Data()
			if dataErr != nil {
				log.Printf("[Email Warning] SMTP DATA failed: %v", dataErr)
				return
			}
			if _, err = w.Write([]byte(message)); err != nil {
				_ = w.Close()
				log.Printf("[Email Warning] SMTP Write failed: %v", err)
				return
			}
			if err = w.Close(); err != nil {
				log.Printf("[Email Warning] SMTP Close failed: %v", err)
				return
			}
		}

		log.Printf("[Email Sent] Successfully delivered to %s (Subject: %s)", safeTo, safeSubject)
	}()

	return nil
}

func SendBookingConfirmation(userName, userEmail, driverName, bookingID string) {
	htmlBody := fmt.Sprintf("<p>Hi %s, your booking (ID: %s) with %s has been confirmed.</p>",
		html.EscapeString(userName), html.EscapeString(bookingID), html.EscapeString(driverName))
	_ = SendEmail(EmailPayload{
		To:      userEmail,
		Subject: "Booking Confirmed - MyMate",
		HTML:    htmlBody,
	})
}

func SendBookingStatusUpdate(userName, userEmail, bookingID, status string) {
	htmlBody := fmt.Sprintf("<p>Hi %s, the status of your booking (ID: %s) has been updated to: <strong>%s</strong>.</p>",
		html.EscapeString(userName), html.EscapeString(bookingID), html.EscapeString(status))
	_ = SendEmail(EmailPayload{
		To:      userEmail,
		Subject: fmt.Sprintf("Booking Status Update - %s", sanitizeHeaderVal(status)),
		HTML:    htmlBody,
	})
}

func SendBookingStatusEmail(userEmail, userName, driverName, status, bookingID string) error {
	SendBookingStatusUpdate(userName, userEmail, bookingID, status)
	return nil
}

func SendPasswordResetEmail(email, resetToken string) {
	clientURL := "http://localhost:5173"
	if AppConfig != nil && AppConfig.ClientURL != "" {
		clientURL = strings.Split(AppConfig.ClientURL, ",")[0]
	}
	resetURL := fmt.Sprintf("%s/reset-password/%s", strings.TrimRight(clientURL, "/"), url.PathEscape(resetToken))
	htmlBody := fmt.Sprintf("<p>You requested a password reset. Please click <a href=\"%s\">here</a> to reset your password. If you didn't request this, ignore this email.</p>", html.EscapeString(resetURL))
	_ = SendEmail(EmailPayload{
		To:      email,
		Subject: "Password Reset - MyMate",
		HTML:    htmlBody,
	})
}

func SendVerificationEmail(email, token string, roles ...string) {
	role := "user"
	if len(roles) > 0 && roles[0] == "driver" {
		role = "driver"
	}
	clientURL := "http://localhost:5173"
	if AppConfig != nil && AppConfig.ClientURL != "" {
		clientURL = strings.Split(AppConfig.ClientURL, ",")[0]
	}
	verifyURL := fmt.Sprintf("%s/verify-email?token=%s&role=%s", strings.TrimRight(clientURL, "/"), url.QueryEscape(token), url.QueryEscape(role))
	htmlBody := fmt.Sprintf("<p>Welcome to MyMate. Please click <a href=\"%s\">here</a> to verify your email address.</p>", html.EscapeString(verifyURL))
	_ = SendEmail(EmailPayload{
		To:      email,
		Subject: "Verify your Email - MyMate",
		HTML:    htmlBody,
	})
}

func SendKycStatusEmail(driverName, driverEmail, status string) {
	htmlBody := fmt.Sprintf("<p>Hi %s, your KYC verification status is now: <strong>%s</strong>.</p>",
		html.EscapeString(driverName), html.EscapeString(status))
	_ = SendEmail(EmailPayload{
		To:      driverEmail,
		Subject: fmt.Sprintf("KYC Status Update - %s", sanitizeHeaderVal(status)),
		HTML:    htmlBody,
	})
}
