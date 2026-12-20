package transport

import (
	"bytes"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

// staticHandler serves the production build and falls back to the app shell.
func staticHandler(files fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		for _, part := range strings.Split(name, "/") {
			if part == ".." {
				http.NotFound(w, r)
				return
			}
		}
		if name == "" {
			name = "index.html"
		}
		// ServeContent redirects paths ending in /index.html; embedded app shells should
		// be served at the requested URL instead, as in the Bun implementation.
		info, err := fs.Stat(files, name)
		if err != nil || info.IsDir() {
			name = "index.html"
			info, err = fs.Stat(files, name)
			if err != nil || info.IsDir() {
				http.NotFound(w, r)
				return
			}
		}
		data, err := fs.ReadFile(files, name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		// ServeContent supplies MIME detection, HEAD handling and range requests.
		if path.Base(name) == "index.html" && strings.HasSuffix(r.URL.Path, "/index.html") {
			r = r.Clone(r.Context())
			r.URL.Path = strings.TrimSuffix(r.URL.Path, "index.html")
		}
		http.ServeContent(w, r, path.Base(name), info.ModTime(), bytes.NewReader(data))
	})
}
