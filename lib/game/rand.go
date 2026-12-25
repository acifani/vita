package game

import (
	"crypto/rand"
)

// randomNumbers fills numbers with values from 0 to 100.
func randomNumbers(numbers []uint8) {
	rand.Read(numbers)
	for i, b := range numbers {
		val := b >> 1
		if val > 100 {
			val = val >> 1
		}
		numbers[i] = val
	}
}
