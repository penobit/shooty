package transport

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestPeerSignalling(t *testing.T) {
	d := NewPeerDirectory()
	server := httptest.NewServer(d)
	defer server.Close()
	connect := func(id string) *websocket.Conn {
		conn, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"/net/peerjs?key=peerjs&id="+id+"&token=token", nil)
		if err != nil {
			t.Fatal(err)
		}
		var msg map[string]any
		if err := conn.ReadJSON(&msg); err != nil || msg["type"] != "OPEN" {
			t.Fatalf("open: %v %v", msg, err)
		}
		return conn
	}
	a := connect("a")
	defer a.Close()
	b := connect("b")
	defer b.Close()
	if err := a.WriteJSON(map[string]any{"type": "OFFER", "dst": "b", "payload": "hello"}); err != nil {
		t.Fatal(err)
	}
	var msg map[string]any
	if err := b.ReadJSON(&msg); err != nil || msg["type"] != "OFFER" || msg["src"] != "a" || msg["payload"] != "hello" {
		t.Fatalf("signal: %v %v", msg, err)
	}
}

func TestPeerQueuedSignalAndDuplicateID(t *testing.T) {
	d := NewPeerDirectory()
	server := httptest.NewServer(d)
	defer server.Close()
	endpoint := "ws" + strings.TrimPrefix(server.URL, "http") + "/net/peerjs?key=peerjs&id="
	a, _, err := websocket.DefaultDialer.Dial(endpoint+"a&token=one", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	var msg map[string]any
	if err := a.ReadJSON(&msg); err != nil {
		t.Fatal(err)
	}
	if err := a.WriteJSON(map[string]any{"type": "OFFER", "dst": "b"}); err != nil {
		t.Fatal(err)
	}
	// Wait for the queue to be populated, rather than assuming goroutine scheduling order.
	deadline := time.Now().Add(time.Second)
	for {
		d.mu.Lock()
		queued := len(d.pending["b"])
		d.mu.Unlock()
		if queued != 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("signal was not queued")
		}
		time.Sleep(time.Millisecond)
	}
	b, _, err := websocket.DefaultDialer.Dial(endpoint+"b&token=two", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	if err := b.ReadJSON(&msg); err != nil || msg["type"] != "OPEN" {
		t.Fatal(msg, err)
	}
	if err := b.ReadJSON(&msg); err != nil || msg["type"] != "OFFER" || msg["src"] != "a" {
		t.Fatal(msg, err)
	}
	duplicate, _, err := websocket.DefaultDialer.Dial(endpoint+"a&token=wrong", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer duplicate.Close()
	if err := duplicate.ReadJSON(&msg); err != nil || msg["type"] != "ID-TAKEN" {
		t.Fatal(msg, err)
	}
	response, err := http.Get(server.URL + "/net/peerjs/peers")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		t.Fatal(response.StatusCode)
	}
}
