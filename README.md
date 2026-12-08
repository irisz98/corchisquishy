# Photo Booth prototype

Mobile web photo booth: curtain-reveal intro, live camera, single photo / 3-shot strip / Boomerang-style loop (GIF + video), filters, background replacement and AR accessories (MediaPipe, served from this repo), optional BGM, placeholder watermark.

- Watermark: edit `WATERMARK` near the bottom of `index.html`, or add a transparent `watermark.png` in the repo root.
- Runs as a static site (GitHub Pages). Camera needs HTTPS.

# Crispy Squish Lab (`/squish/`)

Immersive DIY "crispy squishy" maker: pick a base shape (soap, butter, translucent toothpaste, translucent milk tea, kitty, cheese; low-poly 3D), choose a filling (clay with an ultra-light vs paper ratio, Vaseline, liquid flour, slow-rise coconut oil, or loud building blocks), dip in wax up to 4 layers, then press to squish and crack the shell. Squishing gradually sheds the wax; once it is bare you can re-dip. Three.js is vendored in `squish/lib/`, so it runs as a plain static page.

## Squishy Lab (`/squish/`)

Entrance page with two modes: Crispy Squishy (`/squish/crispy.html`) and Handmade Ball (`/squish/ball.html`). The logo in each mode goes back to the Lab.

## Handmade ball mode (`/squish/ball.html`)

Chosen from the intro screen. Optional crispy clay core (plain, perlite, or popping beads that burst and tint the filling), a filling layer (Vaseline, slushie, slime), spoonfuls of add-ins (glitter, pearls, shells, gummies, tube beads, daisy gears, snowflakes, conches, ice blocks) with per-item and total limits, then a clear (or tinted) skin to squeeze.

## Sound (`/squish/asmr.js`, sound board at `/squish/sounds.html`)

Both pages share one ASMR sound engine. Every sound is a small synth recipe on one of three loudness tiers (UI −36, material −30, climax −27 LUFS before the master lift), with a calibration gain per recipe so nothing jumps out. Squeeze, stretch and knead sounds follow the finger (speed sets the level, finger position sets left/right). To re-level after changing a recipe, open `sounds.html` and run `(await import('./asmr.js')).calibrate()` in the console, then paste the result into `CAL`.

## Share card

The saved image carries the brand logo and a QR code of the current page. When the game is embedded in an iframe, add `?share=<page url>` to the iframe src so the QR leads to the page that hosts it.

### three.js build
`squish/lib/three.custom.min.js` is three.js r170 with only the classes the games use (about a fifth smaller). After using a new `THREE.*` class in a page, run `tools/build-three.sh` to rebuild it, or that class will be undefined.
