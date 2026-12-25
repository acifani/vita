package game

import (
	"testing"
)

func TestUniverse(t *testing.T) {
	t.Run("NewUniverse", func(t *testing.T) {
		u := NewUniverse(24, 32)

		if u.Height() != 24 {
			t.Errorf("Expected height to be 24, got %d", u.Height())
		}

		if u.Width() != 32 {
			t.Errorf("Expected width to be 32, got %d", u.Width())
		}

		var i uint32
		for i = 0; i < u.Height()*u.Width(); i++ {
			if u.Cell(i) != Dead {
				t.Errorf("Expected cell %d to be dead, got %d", i, u.Cell(uint32(i)))
			}
		}
	})

	t.Run("Tick", func(t *testing.T) {
		u := NewUniverse(24, 32)
		u.cells[u.GetIndex(10, 12)] = Alive
		u.cells[u.GetIndex(11, 12)] = Alive
		u.cells[u.GetIndex(12, 12)] = Alive
		u.cells[u.GetIndex(11, 13)] = Alive

		u.Tick()

		if u.Stable() {
			t.Errorf("Expected universe to not be stable")
		}

		if u.MooreNeighbors(0, 0) != 0 {
			t.Errorf("Expected cell %d to have 0 alive neighbors, got %d", 0, u.MooreNeighbors(0, 0))
		}

		if u.MooreNeighbors(11, 12) != 6 {
			t.Errorf("Expected cell %d to have 6 alive neighbors, got %d", 0, u.MooreNeighbors(11, 12))
		}

		u.Tick()

		if u.Stable() {
			t.Errorf("Expected universe to not be stable")
		}

		if u.Cell(u.GetIndex(11, 12)) != Dead {
			t.Errorf("Expected cell %d to be dead, got %d", u.GetIndex(11, 12), u.Cell(u.GetIndex(11, 12)))
		}

		if u.MooreNeighbors(11, 12) != 5 {
			t.Errorf("Expected cell %d to have 5 alive neighbors, got %d", u.GetIndex(11, 12), u.MooreNeighbors(11, 12))
		}

		if u.Cell(u.GetIndex(11, 13)) != Dead {
			t.Errorf("Expected cell %d to be dead, got %d", u.GetIndex(11, 12), u.Cell(u.GetIndex(11, 12)))
		}

		if u.MooreNeighbors(11, 13) != 3 {
			t.Errorf("Expected cell %d to have 3 alive neighbors, got %d", u.GetIndex(11, 13), u.MooreNeighbors(11, 13))
		}
	})

	t.Run("Stable", func(t *testing.T) {
		u := NewUniverse(24, 32)

		// https://conwaylife.com/wiki/Beehive
		u.SetRectangle(3, 3, Beehive().Values())

		u.Tick()

		if !u.Stable() {
			t.Errorf("Expected universe to be stable")
		}

		u.Tick()

		if !u.Stable() {
			t.Errorf("Expected universe to be stable")
		}
	})

	t.Run("ReaderWriter", func(t *testing.T) {
		u := NewUniverse(24, 32)
		u.Randomize(50)
		if u.Dead() {
			t.Errorf("Expected universe to be alive, got dead")
		}

		data := make([]byte, u.Size())
		u.Read(data)

		u2 := NewUniverse(24, 32)
		if !u2.Dead() {
			t.Errorf("Expected universe to be dead, got alive")
		}

		u2.Write(data)

		if u2.Dead() {
			t.Errorf("Expected universe to be alive, got dead")
		}

		var i uint32
		for i = 0; i < uint32(u.Size()); i++ {
			if u.Cell(i) != u2.Cell(i) {
				t.Errorf("Expected cell %d in u2 to be %d, got %d", i, u.Cell(uint32(i)), u2.Cell(uint32(i)))
			}
		}
	})

	t.Run("Read and Write when invalid", func(t *testing.T) {
		u := NewUniverse(24, 32)
		u.Randomize(50)

		data := make([]byte, 10)
		if _, err := u.Read(data); err != errInvalidLength {
			t.Errorf("Expected error to be %v, got %v", errInvalidLength, err)
		}

		if _, err := u.Write(data); err != errInvalidLength {
			t.Errorf("Expected error to be %v, got %v", errInvalidLength, err)
		}
	})

	t.Run("Parse", func(t *testing.T) {
		u := NewUniverse(24, 32)
		u.Randomize(50)

		u2 := NewUniverse(24, 32)
		data := u.String()
		if err := u2.Parse(data); err != nil {
			t.Errorf("Expected error to be nil, got %v", err)
		}

		var i uint32
		for i = 0; i < uint32(u.Size()); i++ {
			if u.Cell(i) != u2.Cell(i) {
				t.Errorf("Expected cell %d in u2 to be %d, got %d", i, u.Cell(uint32(i)), u2.Cell(uint32(i)))
			}
		}
	})

	t.Run("Parse error", func(t *testing.T) {
		u := NewUniverse(24, 32)
		u.Randomize(50)

		u2 := NewUniverse(10, 10)
		if err := u2.Parse(u.String()); err == nil {
			t.Errorf("Expected parse error")
		}
	})
}

func TestSetRectangleClipsAtTheEdges(t *testing.T) {
	glider := Glider()

	t.Run("top left", func(t *testing.T) {
		u := NewUniverse(5, 5)
		row, column := uint32(0), uint32(0)
		u.SetRectangle(row-glider.DeltaX(), column-glider.DeltaY(), glider.Values())

		expected := ".O...\nOO...\n.....\n.....\n.....\n"
		if u.String() != expected {
			t.Errorf("Expected\n%s\ngot\n%s", expected, u)
		}
	})

	t.Run("bottom right", func(t *testing.T) {
		u := NewUniverse(5, 5)
		row, column := uint32(4), uint32(4)
		u.SetRectangle(row-glider.DeltaX(), column-glider.DeltaY(), glider.Values())

		expected := ".....\n.....\n.....\n....O\n.....\n"
		if u.String() != expected {
			t.Errorf("Expected\n%s\ngot\n%s", expected, u)
		}
	})
}
