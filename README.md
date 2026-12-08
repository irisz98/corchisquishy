# Photo Booth prototype

Mobile web photo booth: curtain-reveal intro, live camera, single photo / 3-shot strip / Boomerang-style loop (GIF + video), filters, background replacement and AR accessories (MediaPipe, served from this repo), optional BGM, placeholder watermark.

- Watermark: edit `WATERMARK` near the bottom of `index.html`, or add a transparent `watermark.png` in the repo root.
- Runs as a static site (GitHub Pages). Camera needs HTTPS.

# Crispy Squish Lab (`/squish/`)

Immersive DIY "crispy squishy" maker: pick a base shape (low-poly 3D), mix ultra-light vs paper clay (changes softness, slow-rise and texture), dip in wax up to 4 layers, then press to squish and crack the shell. Three.js is vendored in `squish/lib/`, so it runs as a plain static page.
