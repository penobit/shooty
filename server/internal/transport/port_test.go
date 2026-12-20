package transport

import "testing"

func TestServerPort(t *testing.T) {
	env := func(v string) *string { return &v }
	for _, c := range []struct {
		args []string
		env  *string
		want int
	}{
		{nil, nil, 5173}, {nil, env("4321"), 4321}, {[]string{"--port", "1234"}, env("4321"), 1234}, {[]string{"--port=1234"}, nil, 1234},
	} {
		got, err := ServerPort(c.args, c.env)
		if err != nil || got != c.want {
			t.Fatal(c, got, err)
		}
	}
	for _, value := range []string{"", "0", "65536", "-1", "1.5", "abc"} {
		if _, err := ServerPort([]string{"--port", value}, nil); err == nil {
			t.Fatalf("accepted %q", value)
		}
	}
	if _, err := ServerPort([]string{"--unknown"}, nil); err == nil {
		t.Fatal("unknown flag accepted")
	}
	if _, err := ServerPort(nil, env("")); err == nil {
		t.Fatal("empty environment accepted")
	}
}
