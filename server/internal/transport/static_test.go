package transport

import (
	"net/http/httptest"
	"testing"
	"testing/fstest"
)

func TestStaticHandler(t *testing.T) {
	handler := staticHandler(fstest.MapFS{
		"index.html":    &fstest.MapFile{Data: []byte("index")},
		"assets/app.js": &fstest.MapFile{Data: []byte("script")},
	})
	for _, tc := range []struct {
		path, body string
		status     int
	}{
		{"/", "index", 200},
		{"/index.html", "index", 200},
		{"/assets/app.js", "script", 200},
		{"/unknown", "index", 200},
		{"/../secret", "404 page not found\n", 404},
	} {
		t.Run(tc.path, func(t *testing.T) {
			r := httptest.NewRecorder()
			handler.ServeHTTP(r, httptest.NewRequest("GET", tc.path, nil))
			if r.Code != tc.status || r.Body.String() != tc.body {
				t.Errorf("got %d %q, want %d %q", r.Code, r.Body.String(), tc.status, tc.body)
			}
		})
	}
}
