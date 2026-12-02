"""Rebuild the game's original music and action sounds with Python 3 and NumPy."""

from farm_foley import render_all
from pastoral_score import render


if __name__ == "__main__":
    render()
    render_all()
