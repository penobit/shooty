package main

import (
	"context"
	"embed"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"shooty/server/internal/game"
	"shooty/server/internal/transport"
)

//go:embed all:assets
var embeddedAssets embed.FS

func main() {
	var envPort *string
	if value, ok := os.LookupEnv("PORT"); ok {
		envPort = &value
	}
	port, err := transport.ServerPort(os.Args[1:], envPort)
	dev := os.Getenv("SHOOTY_DEV") == "1"
	if dev && len(os.Args) == 3 && os.Args[1] == "--port" && os.Args[2] == "0" {
		port, err = 0, nil
	}
	if err != nil {
		log.Fatal(err)
	}
	assets, err := fs.Sub(embeddedAssets, "assets")
	if err != nil {
		log.Fatal(err)
	}
	if _, err = fs.Stat(assets, "index.html"); err != nil && !dev {
		log.Fatal("frontend assets missing; use the Go compile script")
	}
	rooms, peers := game.NewGameRooms(), transport.NewPeerDirectory()
	server := &http.Server{Addr: fmt.Sprintf(":%d", port), Handler: transport.NewServerHandler(assets, rooms, peers), ReadHeaderTimeout: 10 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		tick := time.NewTicker(50 * time.Millisecond)
		sweep := time.NewTicker(2 * time.Second)
		defer tick.Stop()
		defer sweep.Stop()
		for {
			select {
			case now := <-tick.C:
				rooms.Tick(now)
			case now := <-sweep.C:
				peers.Sweep(now)
			case <-ctx.Done():
				return
			}
		}
	}()
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(shutdown)
	}()
	listener, err := net.Listen("tcp", server.Addr)
	if err != nil {
		log.Fatal(err)
	}
	if dev {
		fmt.Printf("SHOOTY_DEV_PORT=%d\n", listener.Addr().(*net.TCPAddr).Port)
	}
	if !dev {
		if interfaces, err := net.InterfaceAddrs(); err == nil {
			for _, addr := range interfaces {
				if ipnet, ok := addr.(*net.IPNet); ok && !ipnet.IP.IsLoopback() && ipnet.IP.To4() != nil {
					log.Printf("LAN multiplayer: http://%s:%d", ipnet.IP.String(), port)
				}
			}
		}
	}
	if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
