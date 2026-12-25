package game

import (
	"testing"
)

func TestRandomness(t *testing.T) {
	// Any two numbers can be the same by chance, but not all of these.
	numbers := make([]uint8, 1000)
	randomNumbers(numbers)

	seen := map[uint8]bool{}
	for _, number := range numbers {
		if number > 100 {
			t.Errorf("Expected a number from 0 to 100, got %d", number)
		}
		seen[number] = true
	}
	if len(seen) < 50 {
		t.Errorf("Expected at least 50 different numbers, got %d", len(seen))
	}
}
