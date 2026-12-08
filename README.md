# Photo Booth prototype

Mobile web photo booth: curtain-reveal intro, live camera, single photo / 3-shot strip / Boomerang-style loop (GIF + video), filters, background replacement and AR accessories (MediaPipe, served from this repo), optional BGM, placeholder watermark.

- Watermark: edit `WATERMARK` near the bottom of `index.html`, or add a transparent `watermark.png` in the repo root.
- Runs as a static site (GitHub Pages). Camera needs HTTPS.

# Crispy Squish Lab (`/squish/`)

Immersive DIY "crispy squishy" maker: pick a base shape (soap, butter, translucent toothpaste, translucent milk tea, kitty, cheese; low-poly 3D), choose a filling (clay with an ultra-light vs paper ratio, Vaseline, liquid flour, slow-rise coconut oil, or loud building blocks), dip in wax up to 4 layers, then press to squish and crack the shell. Squishing gradually sheds the wax; once it is bare you can re-dip. Three.js is vendored in `squish/lib/`, so it runs as a plain static page.

## Handmade ball mode (`/squish/ball.html`)

Chosen from the intro screen. Optional crispy clay core (plain, perlite, or popping beads that burst and tint the filling), a filling layer (Vaseline, slushie, slime), spoonfuls of add-ins (glitter, pearls, shells, gummies, tube beads, daisy gears, snowflakes, conches, ice blocks) with per-item and total limits, then a clear (or tinted) skin to squeeze.
