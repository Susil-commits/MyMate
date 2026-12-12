package socket

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"mymate-backend/config"
	"mymate-backend/models"
	"mymate-backend/services"
	"mymate-backend/telemetry"
	"mymate-backend/utils"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"go.mongodb.org/mongo-driver/v2/bson"
)

type WSPacket struct {
	Event string          `json:"event"`
	Data  json.RawMessage `json:"data,omitempty"`
}

type WSOutbound struct {
	Event string      `json:"event"`
	Data  interface{} `json:"data"`
}

type ClusterWSPacket struct {
	Room  string      `json:"room"`
	Event string      `json:"event"`
	Data  interface{} `json:"data"`
}

type LocationUpdateEvent struct {
	BookingID string  `json:"bookingId"`
	Lat       float64 `json:"lat"`
	Lng       float64 `json:"lng"`
	Heading   float64 `json:"heading,omitempty"`
}

const (
	WSClusterChannel = "mymate:ws:broadcast"
	writeWait        = 10 * time.Second
	pongWait         = 60 * time.Second
	pingPeriod       = 25 * time.Second
	maxMessageSize   = 16 * 1024 // 16 KB
)

type Client struct {
	conn   *websocket.Conn
	send   chan []byte
	claims *utils.JWTClaims
	rooms  map[string]bool
	mu     sync.Mutex
}

type Hub struct {
	mu           sync.RWMutex
	rooms        map[string]map[*Client]bool
	clients      map[*Client]bool
	driverConns  map[string]int
	stopCh       chan struct{}
	lastDBUpdate sync.Map
}

var (
	hub      *Hub
	upgrader = websocket.Upgrader{
		ReadBufferSize:  4096,
		WriteBufferSize: 4096,
		CheckOrigin:     checkWSOrigin,
	}
)

func checkWSOrigin(req *http.Request) bool {
	origin := strings.TrimRight(req.Header.Get("Origin"), "/")
	if origin == "" {
		return true // Non-browser native clients
	}
	if config.AppConfig != nil && config.AppConfig.AppEnv != "production" {
		if strings.HasPrefix(origin, "http://localhost:") || origin == "http://localhost" ||
			strings.HasPrefix(origin, "http://127.0.0.1:") || origin == "http://127.0.0.1" {
			return true
		}
	}
	if config.AppConfig != nil {
		for _, allowed := range config.AppConfig.AllowedOrigins {
			a := strings.TrimRight(strings.TrimSpace(allowed), "/")
			if a == "*" || (a != "" && a == origin) {
				return true
			}
		}
	}
	return false
}

func InitSocket() *Hub {
	if hub != nil {
		return hub
	}
	hub = &Hub{
		rooms:       make(map[string]map[*Client]bool),
		clients:     make(map[*Client]bool),
		driverConns: make(map[string]int),
		stopCh:      make(chan struct{}),
	}
	go startRedisWSClusterListener(hub.stopCh)
	log.Println("[WebSocket] Native Gorilla WebSocket Hub initialized at /ws")
	return hub
}

func StopSocket() {
	if hub == nil {
		return
	}
	select {
	case <-hub.stopCh:
	default:
		close(hub.stopCh)
	}
	hub.mu.Lock()
	for c := range hub.clients {
		close(c.send)
		_ = c.conn.Close()
	}
	hub.clients = make(map[*Client]bool)
	hub.rooms = make(map[string]map[*Client]bool)
	hub.driverConns = make(map[string]int)
	hub.mu.Unlock()
	hub = nil
}

func (h *Hub) register(c *Client) {
	h.mu.Lock()
	h.clients[c] = true
	if c.claims != nil {
		h.joinLocked(c, c.claims.ID)
		if c.claims.Role == "admin" {
			h.joinLocked(c, "admin_incidents")
		}
		if c.claims.Role == "driver" {
			h.driverConns[c.claims.ID]++
		}
	}
	h.mu.Unlock()
	telemetry.ActiveWebSockets.Inc()
}

func (h *Hub) unregister(c *Client) {
	var removeDriverID string
	h.mu.Lock()
	if !h.clients[c] {
		h.mu.Unlock()
		return
	}
	delete(h.clients, c)
	c.mu.Lock()
	for room := range c.rooms {
		if set, ok := h.rooms[room]; ok {
			delete(set, c)
			if len(set) == 0 {
				delete(h.rooms, room)
			}
		}
	}
	c.rooms = nil
	c.mu.Unlock()

	if c.claims != nil && c.claims.Role == "driver" {
		h.driverConns[c.claims.ID]--
		if h.driverConns[c.claims.ID] <= 0 {
			delete(h.driverConns, c.claims.ID)
			removeDriverID = c.claims.ID
		}
	}
	close(c.send)
	h.mu.Unlock()

	telemetry.ActiveWebSockets.Dec()

	if removeDriverID != "" {
		h.lastDBUpdate.Delete(removeDriverID)
		if config.RedisClient != nil {
			go func(driverID string) {
				ctxGeo, cancelGeo := context.WithTimeout(context.Background(), 2*time.Second)
				defer cancelGeo()
				_ = config.GeoRemoveDriver(ctxGeo, "drivers:active", driverID)
			}(removeDriverID)
		}
	}
}

func (h *Hub) joinLocked(c *Client, room string) {
	if room == "" {
		return
	}
	if _, ok := h.rooms[room]; !ok {
		h.rooms[room] = make(map[*Client]bool)
	}
	h.rooms[room][c] = true
	c.mu.Lock()
	if c.rooms != nil {
		c.rooms[room] = true
	}
	c.mu.Unlock()
}

func (h *Hub) JoinRoom(c *Client, room string) {
	h.mu.Lock()
	h.joinLocked(c, room)
	h.mu.Unlock()
}

func (h *Hub) LeaveRoom(c *Client, room string) {
	h.mu.Lock()
	if set, ok := h.rooms[room]; ok {
		delete(set, c)
		if len(set) == 0 {
			delete(h.rooms, room)
		}
	}
	c.mu.Lock()
	if c.rooms != nil {
		delete(c.rooms, room)
	}
	c.mu.Unlock()
	h.mu.Unlock()
}

func (h *Hub) broadcastLocal(room, event string, data interface{}) {
	payload, err := json.Marshal(WSOutbound{Event: event, Data: data})
	if err != nil {
		return
	}

	h.mu.RLock()
	set := h.rooms[room]
	targets := make([]*Client, 0, len(set))
	for c := range set {
		targets = append(targets, c)
	}
	h.mu.RUnlock()

	for _, c := range targets {
		select {
		case c.send <- payload:
		default:
			// Slow client backpressure protection: drop slow connection instead of blocking cluster
			go func(client *Client) {
				_ = client.conn.Close()
				h.unregister(client)
			}(c)
		}
	}
}

func authenticateWSRequest(r *http.Request) *utils.JWTClaims {
	token := ""
	if cookie, err := r.Cookie("token"); err == nil && cookie != nil {
		token = cookie.Value
	}
	if token == "" {
		authHeader := r.Header.Get("Authorization")
		if strings.HasPrefix(authHeader, "Bearer ") {
			token = strings.TrimPrefix(authHeader, "Bearer ")
		}
	}
	if token == "" {
		return nil
	}
	claims, err := utils.VerifyToken(token)
	if err != nil {
		return nil
	}

	if config.DB == nil {
		return claims
	}

	objID, err := bson.ObjectIDFromHex(claims.ID)
	if err != nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	switch claims.Role {
	case "user":
		var u models.User
		if err := config.DB.Collection("users").FindOne(ctx, bson.M{"_id": objID}).Decode(&u); err != nil ||
			u.TokenVersion != claims.TV || u.DeletedAt != nil || !u.IsActive {
			return nil
		}
	case "driver":
		var d models.Driver
		if err := config.DB.Collection("drivers").FindOne(ctx, bson.M{"_id": objID}).Decode(&d); err != nil ||
			d.TokenVersion != claims.TV || d.DeletedAt != nil || (d.KycStatus == "approved" && !d.IsActive) {
			return nil
		}
	case "admin":
		var a models.Admin
		if err := config.DB.Collection("admins").FindOne(ctx, bson.M{"_id": objID}).Decode(&a); err != nil ||
			a.TokenVersion != claims.TV {
			return nil
		}
	default:
		return nil
	}

	return claims
}

func Handler() gin.HandlerFunc {
	return func(c *gin.Context) {
		if hub == nil {
			InitSocket()
		}
		claims := authenticateWSRequest(c.Request)
		if claims == nil {
			c.JSON(http.StatusUnauthorized, gin.H{"message": "WebSocket authentication required"})
			return
		}

		conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
		if err != nil {
			log.Printf("[WebSocket Warning] Upgrade error: %v", err)
			return
		}

		client := &Client{
			conn:   conn,
			send:   make(chan []byte, 64),
			claims: claims,
			rooms:  make(map[string]bool),
		}

		hub.register(client)
		go client.writePump()
		go client.readPump(hub)
	}
}

func (c *Client) writePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		_ = c.conn.Close()
	}()

	for {
		select {
		case msg, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

func (c *Client) readPump(h *Hub) {
	defer func() {
		h.unregister(c)
		_ = c.conn.Close()
	}()

	c.conn.SetReadLimit(maxMessageSize)
	_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			break
		}

		var pkt WSPacket
		if err := json.Unmarshal(message, &pkt); err != nil {
			continue
		}
		handleClientEvent(h, c, pkt.Event, pkt.Data)
	}
}

func extractStringArg(raw json.RawMessage, keys ...string) string {
	var str string
	if json.Unmarshal(raw, &str) == nil && str != "" {
		return str
	}
	var m map[string]string
	if json.Unmarshal(raw, &m) == nil {
		for _, k := range keys {
			if v := m[k]; v != "" {
				return v
			}
		}
	}
	return ""
}

func isAuthorizedForBooking(claims *utils.JWTClaims, bookingID string) bool {
	if claims == nil || bookingID == "" {
		return false
	}
	if claims.Role == "admin" {
		return true
	}
	if config.DB == nil {
		return false
	}
	bOID, err := bson.ObjectIDFromHex(bookingID)
	if err != nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	var booking models.Booking
	if err := config.DB.Collection("bookings").FindOne(ctx, bson.M{"_id": bOID}).Decode(&booking); err != nil {
		return false
	}
	if claims.Role == "user" {
		return booking.User.Hex() == claims.ID
	}
	if claims.Role == "driver" {
		return booking.Driver.Hex() == claims.ID
	}
	return false
}

func isAuthorizedForConversation(claims *utils.JWTClaims, convID string) bool {
	if claims == nil || convID == "" || config.DB == nil {
		return false
	}
	cOID, err := bson.ObjectIDFromHex(convID)
	if err != nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()

	var conv models.Conversation
	if err := config.DB.Collection("conversations").FindOne(ctx, bson.M{"_id": cOID}).Decode(&conv); err != nil {
		return false
	}
	if claims.Role == "user" {
		return conv.User.Hex() == claims.ID
	}
	if claims.Role == "driver" {
		return conv.Driver.Hex() == claims.ID
	}
	return false
}

func handleClientEvent(h *Hub, c *Client, event string, raw json.RawMessage) {
	if c.claims == nil {
		return
	}

	switch event {
	case "join_booking":
		bookingID := extractStringArg(raw, "bookingId", "id")
		if isAuthorizedForBooking(c.claims, bookingID) {
			h.JoinRoom(c, "booking_"+bookingID)
		}

	case "leave_booking":
		bookingID := extractStringArg(raw, "bookingId", "id")
		if bookingID != "" {
			h.LeaveRoom(c, "booking_"+bookingID)
		}

	case "join_conversation":
		convID := extractStringArg(raw, "conversationId", "id")
		if isAuthorizedForConversation(c.claims, convID) {
			h.JoinRoom(c, "conv_"+convID)
		}

	case "leave_conversation":
		convID := extractStringArg(raw, "conversationId", "id")
		if convID != "" {
			h.LeaveRoom(c, "conv_"+convID)
		}

	case "join_radar":
		h.JoinRoom(c, "radar_pool")

	case "leave_radar":
		h.LeaveRoom(c, "radar_pool")

	case "typing_start", "typing_stop":
		convID := extractStringArg(raw, "conversationId", "id")
		if convID == "" {
			return
		}
		c.mu.Lock()
		inRoom := c.rooms != nil && c.rooms["conv_"+convID]
		c.mu.Unlock()
		if !inRoom {
			return
		}
		BroadcastCluster("conv_"+convID, event, map[string]interface{}{
			"conversationId": convID,
			"userId":         c.claims.ID,
		})

	case "location_update":
		if c.claims.Role != "driver" {
			return
		}
		var data LocationUpdateEvent
		if err := json.Unmarshal(raw, &data); err != nil {
			return
		}
		if data.Lat < -90 || data.Lat > 90 || data.Lng < -180 || data.Lng > 180 {
			return
		}

		driverID := c.claims.ID
		if config.RedisClient != nil {
			ctxGeo, cancelGeo := context.WithTimeout(context.Background(), 1*time.Second)
			_ = config.GeoAddDriver(ctxGeo, "drivers:active", data.Lng, data.Lat, driverID)
			cancelGeo()
		}

		locPayload := map[string]interface{}{
			"driverId":  driverID,
			"lat":       data.Lat,
			"lng":       data.Lng,
			"heading":   data.Heading,
			"timestamp": time.Now().UnixMilli(),
		}

		// Broadcast to active radar viewers
		BroadcastCluster("radar_pool", "location_update", locPayload)

		// Broadcast to booking room ONLY if this driver owns the booking
		if data.BookingID != "" && isAuthorizedForBooking(c.claims, data.BookingID) {
			BroadcastCluster("booking_"+data.BookingID, "location_update", locPayload)
		}

		// Throttle MongoDB updates per driver (once every 10s)
		if config.DB != nil {
			now := time.Now().UnixMilli()
			lastVal, exists := h.lastDBUpdate.Load(driverID)
			if !exists || now-lastVal.(int64) > 10000 {
				h.lastDBUpdate.Store(driverID, now)

				go func(dID, bID string, lat, lng float64) {
					ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
					defer cancel()

					dObjID, err := bson.ObjectIDFromHex(dID)
					if err == nil {
						_, _ = config.DB.Collection("drivers").UpdateOne(ctx,
							bson.D{{Key: "_id", Value: dObjID}},
							bson.D{{Key: "$set", Value: bson.D{
								{Key: "location", Value: models.GeoPoint{
									Type:        "Point",
									Coordinates: []float64{lng, lat},
								}},
							}}},
						)
					}

					if bID == "" {
						return
					}
					bObjID, err := bson.ObjectIDFromHex(bID)
					if err == nil {
						var booking models.Booking
						err := config.DB.Collection("bookings").FindOne(ctx, bson.D{
							{Key: "_id", Value: bObjID},
							{Key: "driver", Value: dObjID},
						}).Decode(&booking)
						if err == nil && booking.Status == "ongoing" && !booking.DriverArrivedNotified && booking.PickupCoordinates != nil {
							distMeters := services.HaversineKm(lat, lng, booking.PickupCoordinates.Lat, booking.PickupCoordinates.Lng) * 1000.0
							if distMeters <= 500 {
								res, _ := config.DB.Collection("bookings").UpdateOne(ctx,
									bson.D{{Key: "_id", Value: bObjID}, {Key: "driverArrivedNotified", Value: false}},
									bson.D{{Key: "$set", Value: bson.D{{Key: "driverArrivedNotified", Value: true}}}},
								)
								if res != nil && res.ModifiedCount > 0 {
									_ = models.CreateNotification(ctx, config.DB, models.Notification{
										User:      booking.User,
										UserModel: "User",
										Title:     "Driver Arriving Soon",
										Message:   "Your driver is within 500 meters of the pickup location.",
										Type:      "system",
										Link:      "/bookings/" + booking.ID.Hex(),
									})
									EmitNotification(booking.User.Hex(), map[string]string{
										"title":   "Driver Arriving Soon",
										"message": "Your driver is arriving shortly!",
										"link":    "/bookings/" + booking.ID.Hex(),
									})
								}
							}
						}
					}
				}(driverID, data.BookingID, data.Lat, data.Lng)
			}
		}
	}
}

func startRedisWSClusterListener(stopCh <-chan struct{}) {
	if config.RedisClient == nil {
		return
	}

	go func() {
		backoff := 500 * time.Millisecond
		for {
			select {
			case <-stopCh:
				return
			default:
			}

			ctx, cancel := context.WithCancel(context.Background())
			pubsub := config.SubscribeWSChannel(ctx, WSClusterChannel)
			if pubsub == nil {
				cancel()
				return
			}

			ch := pubsub.Channel()
			log.Println("[WebSocket Cluster] Connected to Redis Pub/Sub multi-pod bridge")
			backoff = 500 * time.Millisecond

		readLoop:
			for {
				select {
				case <-stopCh:
					_ = pubsub.Close()
					cancel()
					return
				case msg, ok := <-ch:
					if !ok {
						break readLoop
					}
					var packet ClusterWSPacket
					if err := json.Unmarshal([]byte(msg.Payload), &packet); err == nil && hub != nil {
						hub.broadcastLocal(packet.Room, packet.Event, packet.Data)
					}
				}
			}

			_ = pubsub.Close()
			cancel()
			log.Printf("[WebSocket Cluster] Redis Pub/Sub disconnected, reconnecting in %v...", backoff)
			select {
			case <-stopCh:
				return
			case <-time.After(backoff):
			}
			if backoff < 10*time.Second {
				backoff *= 2
			}
		}
	}()
}

// BroadcastCluster delivers the event to local WebSocket connections and relays to other cluster pods via Redis
func BroadcastCluster(room, event string, data interface{}) {
	if hub == nil {
		return
	}
	hub.broadcastLocal(room, event, data)

	if config.RedisClient != nil {
		packet := ClusterWSPacket{
			Room:  room,
			Event: event,
			Data:  data,
		}
		if bytesData, err := json.Marshal(packet); err == nil {
			go func() {
				ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
				defer cancel()
				_ = config.PublishWSMessage(ctx, WSClusterChannel, string(bytesData))
			}()
		}
	}
}

func EmitBookingUpdate(bookingID string, data interface{}) {
	BroadcastCluster("booking_"+bookingID, "booking_update", data)
}

func EmitNotification(userID string, data interface{}) {
	BroadcastCluster(userID, "new_notification", data)
}

func EmitChatMessage(convID string, message interface{}) {
	BroadcastCluster("conv_"+convID, "receive_message", message)
}
