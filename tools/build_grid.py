#!/usr/bin/env python3
"""Lay a fixed set of answers into one interlocking 9x9 grid.

    python tools/build_grid.py --answers SRILANKA ARSENAL DRAGON MANJU SHAMI

Used when an editor has written the clues and the answers are fixed, so the
engine's eight-word shapes do not apply. Prints the grid as JSON.
"""
import argparse
import itertools
import json

SIZE = 9


def fits(grid, word, row, col, direction):
    dr, dc = (0, 1) if direction == "across" else (1, 0)
    end_r, end_c = row + dr * (len(word) - 1), col + dc * (len(word) - 1)
    if not (0 <= row < SIZE and 0 <= col < SIZE and 0 <= end_r < SIZE and 0 <= end_c < SIZE):
        return None
    crossings = 0
    for i, ch in enumerate(word):
        r, c = row + dr * i, col + dc * i
        cell = grid[r][c]
        if cell not in ("#", "") and cell != ch:
            return None
        if cell == ch:
            crossings += 1
        else:
            # a letter next to a parallel word would make a second word
            if direction == "across":
                if (r > 0 and grid[r - 1][c] not in ("#", "")) or (r < SIZE - 1 and grid[r + 1][c] not in ("#", "")):
                    return None
            else:
                if (c > 0 and grid[r][c - 1] not in ("#", "")) or (c < SIZE - 1 and grid[r][c + 1] not in ("#", "")):
                    return None
    # the cell just before and after the word must be empty
    pr, pc = row - dr, col - dc
    if 0 <= pr < SIZE and 0 <= pc < SIZE and grid[pr][pc] not in ("#", ""):
        return None
    nr, nc = end_r + dr, end_c + dc
    if 0 <= nr < SIZE and 0 <= nc < SIZE and grid[nr][nc] not in ("#", ""):
        return None
    return crossings


def place(grid, word, row, col, direction):
    dr, dc = (0, 1) if direction == "across" else (1, 0)
    for i, ch in enumerate(word):
        grid[row + dr * i][col + dc * i] = ch


def solve(words):
    words = sorted(words, key=len, reverse=True)

    def rec(grid, remaining, placed):
        if not remaining:
            return grid, placed
        word = remaining[0]
        for direction in ("across", "down"):
            span = SIZE - len(word) + 1
            for row in range(span if direction == "down" else SIZE):
                for col in range(span if direction == "across" else SIZE):
                    if placed and fits(grid, word, row, col, direction) in (None, 0):
                        continue
                    if not placed:
                        if direction != "across":
                            continue
                        if fits(grid, word, row, col, direction) is None:
                            continue
                    probe = [row[:] for row in grid]
                    place(probe, word, row, col, direction)
                    out = rec(probe, remaining[1:], placed + [(word, row, col, direction)])
                    if out:
                        return out
        return None

    empty = [["#"] * SIZE for _ in range(SIZE)]
    result = rec(empty, words, [])
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--answers", nargs="+", required=True)
    args = ap.parse_args()
    out = solve([a.upper() for a in args.answers])
    if not out:
        raise SystemExit("these answers do not interlock in a 9x9 grid")
    grid, placed = out
    rows = ["".join(ch for ch in row) for row in grid]
    print(json.dumps({"grid": rows, "placed": [
        {"answer": w, "row": r, "col": c, "dir": d} for w, r, c, d in placed]}, indent=1))


if __name__ == "__main__":
    main()
