package game

import (
	"crypto/rand"
)

// Browsers refuse to give more random bytes than this at once.
const maxRandomBytes = 65536

// randomNumbers fills numbers with values from 0 to 99, all about as likely.
func randomNumbers(numbers []uint8) {
	for i := 0; i < len(numbers); i += maxRandomBytes {
		rand.Read(numbers[i:min(i+maxRandomBytes, len(numbers))])
	}
	for i, b := range numbers {
		numbers[i] = uint8(uint32(b) * 100 / 256)
	}
}
