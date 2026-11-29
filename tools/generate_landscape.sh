#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" == "--help" ]]; then
  printf 'Usage: bash tools/generate_landscape.sh [output.png] [seed]\n'
  exit 0
fi
if (( $# > 2 )); then
  printf 'Expected an output filename and optional numeric seed.\n' >&2
  exit 1
fi

generator_dir="$HOME/.cache/homepage-imagegen"
binary="$generator_dir/stable-diffusion.cpp/build/bin/sd-cli"
model="$generator_dir/models/checkpoints/sdxl_lightning_4step.safetensors"
output="${1:-$generator_dir/output/alpine-local.png}"
seed="${2:-917}"

if [[ ! "$seed" =~ ^[0-9]+$ ]]; then
  printf 'Seed must be a non-negative integer.\n' >&2
  exit 1
fi
if [[ ! -x "$binary" || ! -f "$model" ]]; then
  printf 'Local generator or SDXL-Lightning weights are missing. See README.md for setup.\n' >&2
  exit 1
fi
if [[ -e "$output" ]]; then
  printf 'Output already exists: %s. Choose a different filename.\n' "$output" >&2
  exit 1
fi
if [[ "$output" != *.png ]]; then
  printf 'Output filename must end in .png.\n' >&2
  exit 1
fi

mkdir -p "$(dirname "$output")"
exec nice -n 10 "$binary" \
  --model "$model" --backend cpu --threads 6 \
  --width 1024 --height 576 --steps 4 \
  --sampling-method euler --scheduler sgm_uniform --cfg-scale 1 --seed "$seed" \
  --prompt "A panoramic fine art oil painting of rural Nepal in the Annapurna region. Two traditional two-story Nepali farmhouses stand side by side among trees on the left foreground, with low pitched earthy brown roofs, white plaster walls, red ochre trim, dark wooden doors and verandas. A narrow stone path runs in front of the houses, beside an open sunlit green field on the right. No crowded village, no temples or pagodas. Beyond the farmhouses is a deep rugged mountain valley with overlapping forested ridges and a broad range of distinct snow-covered Himalayan peaks. Bright blue sky, warm golden sunlight, expressive textured brushstrokes on canvas." \
  --output "$output"
