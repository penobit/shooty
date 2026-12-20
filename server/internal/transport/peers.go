package transport

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

type peer struct {
	id, token string
	conn      *websocket.Conn
	writes    sync.Mutex
	lastSeen  time.Time
}

func (p *peer) send(v any) {
	p.writes.Lock()
	defer p.writes.Unlock()
	_ = p.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	if p.conn.WriteJSON(v) != nil {
		_ = p.conn.Close()
	}
}

type queuedSignal struct {
	signal  map[string]any
	created time.Time
}
type peerDirectory struct {
	mu       sync.Mutex
	peers    map[string]*peer
	pending  map[string][]queuedSignal
	upgrader websocket.Upgrader
}

func NewPeerDirectory() *peerDirectory {
	return &peerDirectory{peers: make(map[string]*peer), pending: make(map[string][]queuedSignal), upgrader: websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}}
}

func (d *peerDirectory) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/net/peerjs/id":
		if r.Method != http.MethodGet {
			http.NotFound(w, r)
			return
		}
		var b [16]byte
		if _, err := rand.Read(b[:]); err != nil {
			http.Error(w, "failed to generate ID", 500)
			return
		}
		b[6] = (b[6] & 15) | 64
		b[8] = (b[8] & 63) | 128
		s := hex.EncodeToString(b[:])
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte(s[:8] + "-" + s[8:12] + "-" + s[12:16] + "-" + s[16:20] + "-" + s[20:]))
	case "/net/peerjs/peers":
		if r.Method != http.MethodGet {
			http.NotFound(w, r)
			return
		}
		d.mu.Lock()
		ids := make([]string, 0, len(d.peers))
		for id := range d.peers {
			ids = append(ids, id)
		}
		d.mu.Unlock()
		writeJSON(w, 200, ids)
	case "/net/peerjs":
		q := r.URL.Query()
		id, token := q.Get("id"), q.Get("token")
		if id == "" || token == "" || q.Get("key") != "peerjs" {
			roomError(w, 400, "invalid peer credentials")
			return
		}
		d.mu.Lock()
		full := len(d.peers) >= 5000 && d.peers[id] == nil
		d.mu.Unlock()
		if full {
			roomError(w, 503, "peer limit reached")
			return
		}
		conn, err := d.upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		p := &peer{id: id, token: token, conn: conn, lastSeen: time.Now()}
		d.mu.Lock()
		if len(d.peers) >= 5000 && d.peers[id] == nil {
			d.mu.Unlock()
			_ = conn.Close()
			return
		}
		previous := d.peers[id]
		if previous != nil && previous.token != token {
			d.mu.Unlock()
			p.send(map[string]any{"type": "ID-TAKEN", "payload": map[string]string{"msg": "ID is taken"}})
			_ = conn.Close()
			return
		}
		d.peers[id] = p
		queued := d.pending[id]
		delete(d.pending, id)
		d.mu.Unlock()
		if previous != nil {
			_ = previous.conn.Close()
		}
		p.send(map[string]string{"type": "OPEN"})
		for _, message := range queued {
			if time.Since(message.created) <= 5*time.Second {
				p.send(message.signal)
			}
		}
		d.readPeer(p)
	default:
		http.NotFound(w, r)
	}
}

func (d *peerDirectory) readPeer(p *peer) {
	p.conn.SetReadLimit(64 * 1024)
	defer func() {
		d.mu.Lock()
		if d.peers[p.id] == p {
			delete(d.peers, p.id)
		}
		d.mu.Unlock()
		_ = p.conn.Close()
	}()
	for {
		_, raw, err := p.conn.ReadMessage()
		if err != nil {
			return
		}
		var value map[string]any
		if json.Unmarshal(raw, &value) != nil {
			continue
		}
		d.mu.Lock()
		if d.peers[p.id] != p {
			d.mu.Unlock()
			return
		}
		p.lastSeen = time.Now()
		typ, _ := value["type"].(string)
		dst, valid := value["dst"].(string)
		if !valid || (typ != "OFFER" && typ != "ANSWER" && typ != "CANDIDATE" && typ != "LEAVE" && typ != "EXPIRE") {
			d.mu.Unlock()
			continue
		}
		signal := map[string]any{"type": typ, "src": p.id, "dst": dst}
		if payload, ok := value["payload"]; ok {
			signal["payload"] = payload
		}
		recipient := d.peers[dst]
		if recipient == nil && typ != "LEAVE" && typ != "EXPIRE" {
			d.pending[dst] = append(d.pending[dst], queuedSignal{signal, time.Now()})
		}
		d.mu.Unlock()
		if recipient != nil {
			recipient.send(signal)
		}
	}
}

func (d *peerDirectory) Sweep(now time.Time) {
	d.mu.Lock()
	var expired []*peer
	type notification struct {
		peer *peer
		id   string
	}
	var notifications []notification
	for _, p := range d.peers {
		if now.Sub(p.lastSeen) > 90*time.Second {
			expired = append(expired, p)
		}
	}
	for id, messages := range d.pending {
		keep := messages[:0]
		for _, message := range messages {
			if now.Sub(message.created) <= 5*time.Second {
				keep = append(keep, message)
			} else if src, ok := message.signal["src"].(string); ok {
				if sender := d.peers[src]; sender != nil {
					notifications = append(notifications, notification{sender, id})
				}
			}
		}
		if len(keep) == 0 {
			delete(d.pending, id)
		} else {
			d.pending[id] = keep
		}
	}
	d.mu.Unlock()
	for _, p := range expired {
		_ = p.conn.Close()
	}
	for _, n := range notifications {
		n.peer.send(map[string]string{"type": "EXPIRE", "src": n.id})
	}
}
