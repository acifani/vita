package game

import (
	"crypto/rand"
)

func randomNumber() int {
	var b [1]byte
	randomNumbers(b[:])
	return int(b[0])
}

// randomNumbers fills numbers with values from 0 to 100. It asks for random
// bytes in blocks, because every request leaves WebAssembly and browsers refuse
// more than 64 KiB at once.
func randomNumbers(numbers []uint8) {
	const block = 1 << 16
	for start := 0; start < len(numbers); start += block {
		rand.Read(numbers[start:min(start+block, len(numbers))])
	}

	for i, b := range numbers {
		val := b >> 1
		if val > 100 {
			val = val >> 1
		}
		numbers[i] = val
	}
}
