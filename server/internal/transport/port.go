package transport

import (
	"errors"
	"strconv"
	"strings"
)

func ServerPort(args []string, envPort *string) (int, error) {
	value := "5173"
	if envPort != nil {
		value = *envPort
	}
	for i := 0; i < len(args); i++ {
		arg := args[i]
		if arg == "--port" {
			i++
			if i >= len(args) {
				return 0, errors.New("missing port")
			}
			value = args[i]
		} else if strings.HasPrefix(arg, "--port=") {
			value = strings.TrimPrefix(arg, "--port=")
		} else {
			return 0, errors.New("invalid argument: " + arg)
		}
	}
	if value == "" {
		return 0, errors.New("invalid port")
	}
	for _, r := range value {
		if r < '0' || r > '9' {
			return 0, errors.New("invalid port")
		}
	}
	port, err := strconv.Atoi(value)
	if err != nil || port < 1 || port > 65535 {
		return 0, errors.New("port must be between 1 and 65535")
	}
	return port, nil
}
