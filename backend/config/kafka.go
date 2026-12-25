package config

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"log"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/segmentio/kafka-go"
	"github.com/segmentio/kafka-go/sasl/plain"
	"github.com/segmentio/kafka-go/sasl/scram"
)

const (
	TopicBookingCreated       = "mymate.booking.created"
	TopicBookingStatusChanged = "mymate.booking.status_changed"
	TopicPaymentCompleted     = "mymate.payment.completed"
	TopicDriverKycStatus      = "mymate.driver.kyc_status"
)

var (
	kafkaWriterMu  sync.RWMutex
	kafkaWriter    *kafka.Writer
	kafkaReaders   []*kafka.Reader
	kafkaReadersMu sync.Mutex
	kafkaCancel    context.CancelFunc
	kafkaActive    bool
	kafkaPubSem    = make(chan struct{}, 64)
)

func InitKafka() {
	cfg := AppConfig
	if cfg == nil || !cfg.KafkaEnabled || len(cfg.KafkaBrokers) == 0 {
		log.Println("[Kafka] Kafka messaging disabled via configuration.")
		return
	}

	var dialer *kafka.Dialer

	var tlsConfig *tls.Config
	if cfg.KafkaSSL {
		tlsConfig = &tls.Config{
			InsecureSkipVerify: false,
		}
		if cfg.KafkaCAPath != "" {
			caCert, err := os.ReadFile(cfg.KafkaCAPath)
			if err == nil {
				caCertPool := x509.NewCertPool()
				caCertPool.AppendCertsFromPEM(caCert)
				tlsConfig.RootCAs = caCertPool
			} else {
				log.Printf("[Kafka Warning] Could not load CA file %s: %v", cfg.KafkaCAPath, err)
			}
		}
	}

	dialer = &kafka.Dialer{
		Timeout:   10 * time.Second,
		DualStack: true,
		TLS:       tlsConfig,
	}

	if cfg.KafkaSASLUsername != "" && cfg.KafkaSASLPassword != "" {
		mech := strings.ToLower(cfg.KafkaSASLMechanism)
		if strings.Contains(mech, "scram") {
			algo := scram.SHA256
			if strings.Contains(mech, "512") {
				algo = scram.SHA512
			}
			scramMech, err := scram.Mechanism(algo, cfg.KafkaSASLUsername, cfg.KafkaSASLPassword)
			if err == nil {
				dialer.SASLMechanism = scramMech
			} else {
				log.Printf("[Kafka Warning] SCRAM auth init error: %v, falling back to plain", err)
				dialer.SASLMechanism = plain.Mechanism{
					Username: cfg.KafkaSASLUsername,
					Password: cfg.KafkaSASLPassword,
				}
			}
		} else {
			dialer.SASLMechanism = plain.Mechanism{
				Username: cfg.KafkaSASLUsername,
				Password: cfg.KafkaSASLPassword,
			}
		}
	}

	kafkaWriterMu.Lock()
	kafkaWriter = &kafka.Writer{
		Addr:     kafka.TCP(cfg.KafkaBrokers...),
		Balancer: &kafka.LeastBytes{},
		Transport: &kafka.Transport{
			Dial: dialer.DialFunc,
			TLS:  tlsConfig,
			SASL: dialer.SASLMechanism,
		},
		BatchTimeout: 10 * time.Millisecond,
		Async:        true,
	}
	kafkaActive = true
	kafkaWriterMu.Unlock()
	log.Printf("[Kafka] Producer initialized for brokers: %v", cfg.KafkaBrokers)

	// Initialize Kafka Consumer Group Reader for asynchronous domain events
	go StartKafkaConsumer(dialer)
}

// StartKafkaConsumer initializes and runs the background Kafka consumer worker
func StartKafkaConsumer(dialer *kafka.Dialer) {
	cfg := AppConfig
	if cfg == nil || !cfg.KafkaEnabled || len(cfg.KafkaBrokers) == 0 {
		return
	}

	ctx, cancel := context.WithCancel(context.Background())
	kafkaReadersMu.Lock()
	kafkaCancel = cancel
	kafkaReadersMu.Unlock()

	topics := []string{TopicBookingCreated, TopicPaymentCompleted}
	for _, topic := range topics {
		go func(t string) {
			reader := kafka.NewReader(kafka.ReaderConfig{
				Brokers:     cfg.KafkaBrokers,
				GroupID:     cfg.KafkaGroupID,
				Topic:       t,
				MinBytes:    10e3, // 10KB
				MaxBytes:    10e6, // 10MB
				MaxWait:     500 * time.Millisecond,
				Dialer:      dialer,
				StartOffset: kafka.LastOffset,
			})
			kafkaReadersMu.Lock()
			kafkaReaders = append(kafkaReaders, reader)
			kafkaReadersMu.Unlock()
			defer reader.Close()

			log.Printf("[Kafka Consumer] Listening on topic: %s (Group: %s)", t, cfg.KafkaGroupID)

			backoff := 500 * time.Millisecond
			for {
				msg, err := reader.ReadMessage(ctx)
				if err != nil {
					if ctx.Err() != nil {
						break
					}
					log.Printf("[Kafka Consumer Warning] Topic %s read error: %v (retrying in %v)", t, err, backoff)
					select {
					case <-ctx.Done():
						return
					case <-time.After(backoff):
					}
					if backoff < 10*time.Second {
						backoff *= 2
					}
					continue
				}
				backoff = 500 * time.Millisecond

				// Asynchronous event processing
				log.Printf("[Kafka Consumer Event Received] Topic: %s | Partition: %d | Offset: %d | Key: %s",
					msg.Topic, msg.Partition, msg.Offset, string(msg.Key))
			}
		}(topic)
	}
}

func PublishKafkaEvent(topic, key string, payload interface{}) {
	kafkaWriterMu.RLock()
	active := kafkaActive
	writer := kafkaWriter
	kafkaWriterMu.RUnlock()
	if !active || writer == nil {
		return
	}

	bytes, err := json.Marshal(payload)
	if err != nil {
		log.Printf("[Kafka Error] Marshal failed for topic %s: %v", topic, err)
		return
	}

	select {
	case kafkaPubSem <- struct{}{}:
		go func() {
			defer func() { <-kafkaPubSem }()
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()

			err := writer.WriteMessages(ctx, kafka.Message{
				Topic: topic,
				Key:   []byte(key),
				Value: bytes,
				Time:  time.Now(),
			})
			if err != nil {
				log.Printf("[Kafka Warning] Failed to publish event to %s: %v", topic, err)
			} else {
				log.Printf("[Kafka Event Published] Topic: %s | Key: %s", topic, key)
			}
		}()
	default:
		log.Printf("[Kafka Warning] Publisher backpressure drop for topic %s (key: %s)", topic, key)
	}
}

func PublishKafkaMessage(topic, key string, payload interface{}) error {
	PublishKafkaEvent(topic, key, payload)
	return nil
}

func IsKafkaConnected() bool {
	kafkaWriterMu.RLock()
	defer kafkaWriterMu.RUnlock()
	return kafkaActive && kafkaWriter != nil
}

func StopKafka() {
	kafkaReadersMu.Lock()
	if kafkaCancel != nil {
		kafkaCancel()
		kafkaCancel = nil
	}
	for _, r := range kafkaReaders {
		if r != nil {
			_ = r.Close()
		}
	}
	kafkaReaders = nil
	kafkaReadersMu.Unlock()

	kafkaWriterMu.Lock()
	w := kafkaWriter
	kafkaWriter = nil
	kafkaActive = false
	kafkaWriterMu.Unlock()
	if w != nil {
		_ = w.Close()
	}
}
