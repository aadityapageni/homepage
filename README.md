# homepage

homepage is a free, open-source Firefox new-tab workspace for notes, tasks, focus sessions, and a small weather pill. Notes and browsing-time reports stay in Firefox's local extension storage; there are no accounts.

## Features

- Replace the Firefox new-tab page with a personal workspace.
- Keep notes, tasks, a focus timer, and a compact daily time-tracking summary together on the front page.
- Open the full time-tracking report from the sidebar.
- Automatically show six frequently visited sites, using Firefox's own top-sites ranking.
- Keep local notes and tasks in a simple Workspace.
- Use a simple focus timer with 15, 25, 45, and 60 minute sessions.
- Track time spent on the active website while Firefox is focused, then review daily and weekly totals by site and category.
- Pause tracking or clear browsing activity from the Time tracker view.
- Choose the original palette or one of six palettes based on the official [Omarchy themes](https://github.com/omacom/omarchy/tree/master/themes): Everforest, Catppuccin, Gruvbox, Nord, Tokyo Night, or Matte Black.
- Use a compact Material You-inspired workspace with tonal cards, rounded controls, and a surface hierarchy adapted to the selected palette. On desktop, notes and checklist share the first row, with time tracking and focus directly underneath; cards grow with their contents instead of reserving empty height. See Google's [color roles](https://m3.material.io/styles/color/the-color-system) and [shape scale](https://m3.material.io/styles/shape/corner-radius-scale).
- Optionally show a locally AI-generated Himalayan painting with two traditional farmhouses, an open field, and snowy peaks. Each season has 24 locally bundled hourly images with changing light and an illustrated sun or moon; the night sky adds twinkling stars and constellations. No external image or video requests are needed.
- The scenery has less mountain snow in summer, golden autumn leaves, a snowy winter, and spring wildflowers. A light simulated summer shower appears daily from 3 PM to 5 PM local time; it is not based on the live weather forecast.
- When the landscape is enabled, use the bottom-left **Background only** checkbox to temporarily hide or restore the workspace. The view resets when the tab is reloaded.
- Let seasonal colors follow the hemisphere of the saved weather location when available. Without a weather location, the landscape uses the Northern Hemisphere calendar and makes no extra location request.
- Optionally enable a weather pill in Settings and choose a city; weather is off by default.
- Export and import a JSON backup of your boards, notes, tasks, focus sessions, and time-tracking totals.
- Use the workspace offline after installation; live weather updates require an internet connection.

homepage intentionally does not include ambient audio or website blocking.

## Install temporarily in Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Select **Load Temporary Add-on…**.
3. Choose the packaged `homepage.xpi` (or this project's `manifest.json`).
4. Open a new tab to use homepage.

Temporary add-ons are removed when Firefox closes. The add-on also offers its page as Firefox's homepage; allow the homepage change if Firefox asks, then choose **Homepage** for new windows in Settings → Home if needed. For a permanent install, package the extension and submit it to [addons.mozilla.org](https://addons.mozilla.org/) for review.

## Data and privacy

Notes, tasks, boards, focus-session counts, site-time totals, the selected theme, and the scenery preference are saved with `browser.storage.local`. They are not sent to a server. Site tracking stores hostnames only—not page paths or titles—and pauses when Firefox is idle, unfocused, or when tracking is paused in the dashboard. Private windows are not counted.

Firefox top sites are read with the `topSites` permission and are not copied into homepage storage.

Weather lookup is off by default. When enabled in Settings, you can enter a city manually or opt in to approximate IP-based location detection. Automatic detection sends a request to wttr.in without a city so it can estimate your area from your network IP; it does not use device GPS. The selected location, latitude used for seasonal hemisphere selection, and latest forecast are stored locally. Click the weather pill to see current conditions and a three-day forecast. Firefox asks for wttr.in access only when you enable weather; turning weather off attempts to revoke that permission.

The animated landscape is also off by default. When enabled, it uses bundled seasonal artwork and local star and rain overlays (no external image or video requests). It selects an hourly image using the device's local time and checks for changes every 30 seconds. Sun and moon positions and the summer afternoon rain are illustrative, not calculated from location or live weather. It uses the saved weather latitude for hemisphere-based seasons when available; otherwise it falls back to the Northern Hemisphere calendar. Enabling scenery does not trigger a location lookup.

The `topSites` permission reads Firefox's top-sites list for the six shortcuts. The `tabs` permission reads the active tab's hostname; `idle` and `alarms` pause idle tracking and record elapsed time. The extension does not request access to website content. Use **Export data** to make a backup before clearing Firefox extension data or moving to another browser profile.

## Generate artwork locally

The optional development helper `tools/generate_landscape.sh` runs SDXL-Lightning on the CPU with six threads. It is not part of the extension runtime and does not automatically replace the bundled scenery. The bundled 1024 x 576 artwork was generated from original text prompts, with masked farmhouse refinements and an expanded sky. Seasonal variants combine local color adjustments with masked winter and spring edits; the snowy roofs and ground are an interpretation rather than an exact winter version of every detail. The houses are an AI interpretation informed by photographs of [Ghandruk](https://commons.wikimedia.org/wiki/Category:Village_of_Ghandruk), not an exact depiction. The supplied reference and photographs were used for visual direction only, not uploaded or supplied as model inputs.

To regenerate the 24 hourly variants for each of the four seasonal base images, run `python tools/generate_hourly_scenery.py` with Pillow and WebP support installed. This overwrites the generated files in `assets/hourly/` but leaves the four base images unchanged. The sky mask in that helper and the star clip in `newtab.html` must both be updated if the mountain skyline changes.

This PC's generator is built under `~/.cache/homepage-imagegen/stable-diffusion.cpp/build/bin/sd-cli`; the approximately 6.9 GB checkpoint is `~/.cache/homepage-imagegen/models/checkpoints/sdxl_lightning_4step.safetensors`. After setup, generation is offline:

```sh
bash tools/generate_landscape.sh /tmp/alpine-new.png 917
```

Choose another output filename and seed to generate alternatives. Existing output files are not overwritten. The result is a native 1024 x 576 PNG with embedded generation metadata. The helper uses the official four-step checkpoint with Euler sampling, SGM Uniform scheduling, and CFG 1. Composition refinements and seasonal edits require additional generation passes. The smaller SD 1.5 model was tested but rejected for this artwork because it did not reliably produce the requested architecture and paint detail.

For another machine, follow the [stable-diffusion.cpp CPU build guide](https://github.com/leejet/stable-diffusion.cpp/blob/master/docs/build.md) using `~/.cache/homepage-imagegen/stable-diffusion.cpp` as the source directory and `build` as its build directory. Download the official [SDXL-Lightning four-step checkpoint](https://huggingface.co/ByteDance/SDXL-Lightning/blob/c9a24f48e1c025556787b0c58dd67a091ece2e44/sdxl_lightning_4step.safetensors) to the model path above. The expected SHA-256 is `e0d996ee0013e79d9d3561f50fcafb9a17e3ff07b780358e3b66d67932c4d490`.

SDXL-Lightning uses [CreativeML Open RAIL++-M](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md), which includes use restrictions; model weights are not MIT-licensed or bundled with the extension.

## License

This project is released under the MIT License. See [LICENSE](LICENSE).
