# Visual explainers

12 small interactive pages. Each one shows how one idea from geometry, physics or mechanics works.

**Open the site: https://max-lsne.github.io/visual-explainers/**

[![The gallery with the first six pages](shared/gallery.jpg)](https://max-lsne.github.io/visual-explainers/)

These were daily experiments. Most of the code was written by Claude Code from the owner's direction. 12 pages are kept here out of 116.

## The pages

| Page | What it shows | Method or formula |
|---|---|---|
| [shortest-path](shortest-path/) | The shortest route around blocks | Visibility graph, then Dijkstra's algorithm |
| [visibility-map](visibility-map/) | How much of a room you can see from each spot | Visibility polygon: rays to each wall end and each wall crossing |
| [blue-noise-stippling](blue-noise-stippling/) | Shading a picture with dots of one size | Bridson's Poisson disc sampling, with a radius of gap ÷ √darkness |
| [space-filling-tour](space-filling-tour/) | A short tour through points | Sort by position along a Hilbert curve |
| [voronoi-relaxation](voronoi-relaxation/) | Points that spread out evenly | Lloyd's algorithm on Voronoi cells |
| [cup-caustic](cup-caustic/) | The bright curve inside a cup | Envelope of the rays that a round mirror reflects |
| [harmonograph](harmonograph/) | A drawing made by two pendulums | x = e^(−dt) sin(f₁t + φ), y = e^(−dt) sin(f₂t) |
| [fastest-track](fastest-track/) | Why the straight line is not the fastest track | Brachistochrone: a cycloid, T = θ√(a/g) |
| [pick-a-lock](pick-a-lock/) | How a pin lock opens, and why it can be picked | A model of pins that bind one at a time |
| [stone-arch](stone-arch/) | Why a stone arch stands or falls | Line of thrust and Heyman's safe theorem |
| [reefing-a-sail](reefing-a-sail/) | When a sailing boat needs a smaller sail | Balance of ½ρACV²h·cos²θ and Δg·GM·sin θ |
| [four-bar-linkage](four-bar-linkage/) | Bars that only turn, and a pen that moves almost straight | Chebyshev linkage with lengths 4, 5, 5, 2 |

## Run it

There is no build step and there are no packages.

```
python3 -m http.server
```

Then open http://localhost:8000/.

## Tests

You need Node 22 or newer. The page check also needs Chrome.

```
node --test tests/maths/*.test.mjs
node tests/check-pages.mjs
```

- `tests/maths` compares each page with a second method or a known value. Examples: Dijkstra against Bellman-Ford, the race against the exact cycloid time, and the thinnest half-circle arch against the published 0.1075 of the radius.
- `tests/check-pages.mjs` opens all 13 pages at two widths, light and dark, and uses each slider and button. It fails on console errors, failed requests, dead links, low contrast, a page that is too wide, or a drawing that starts too low.
- `tests/make-screenshots.mjs` makes the pictures of the gallery.

The tests found wrong results in four of the experiments. The commits that start with "Correct" show each fix and its proof.

## Known limits

- **visibility-map**: it scores the centre of each grid cell, not each point of the floor.
- **cup-caustic**: it crosses 1,200 rays with their neighbours. The curve is a line through these points.
- **fastest-track**: it is a simulation with steps of 1/480 of a second. The times are within 0.003 seconds of the exact ones.
- **four-bar-linkage**: it measures the path at 3,600 positions of the short bar.
- **stone-arch**: it cuts half of the arch into 72 pieces and searches for the best line. A bare half circle gives 0.1074 of the radius, and the published value is 0.1075. The stones cannot slide or break in this model.
- **voronoi-relaxation**: it pauses after 80 steps, often before the points stop.
- **space-filling-tour**: the tour is short, but it is not the shortest.
- **pick-a-lock** and **reefing-a-sail**: simple models. The four boats are invented.

## Licence

[MIT](LICENSE)
