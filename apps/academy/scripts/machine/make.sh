#!/usr/bin/env bash
# Makes the pictures of the landing page again: apps/academy/scripts/machine/make.sh [scene…]
# Scenes: opening, p1 to p7. Without one, all of them. Needs Blender (`render-3d`), `magick`
# and `avifenc`. `make.sh row` puts the seven beside each other at 200px, in
# /tmp/machine/row.png, to see that nobody can mix up two. ROUGH=1 makes quick small ones in
# /tmp/machine and changes no file of the app. KEEP=1 makes the files again from the renders
# that are in /tmp/machine.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
to="$here/../../public/machine"
big=${BIG:-/tmp/machine}
mkdir -p "$to" "$big"

if [ "${1:-}" = row ]; then
  magick "$to"/p[1-7]-720.avif -resize 200x -background '#0c0a09' -alpha remove +append "$big/row.png"
  exit
fi

scenes=("$@")
[ $# -gt 0 ] || scenes=(opening p1 p2 p3 p4 p5 p6 p7)

render() { # scene width samples
  render-3d "$here/render.py" "$1" "$big/$1.png" "$2" "$3" | grep -E "RENDERED|Error"
}

# The cover of the thesis shows the machine, so that picture comes first, and is made again
# with every p7: one from before would show the machine as it was then.
export COVER="$big/cover.png"
if [[ " ${scenes[*]} " == *" p7 "* && ! ( ${KEEP:-} && -f $COVER ) ]]; then
  render cover 1000 96
fi

encode() { # scene width most-kB
  local file="$to/$1-$2.avif" q
  magick "$big/$1.png" -resize "$2x" "$big/$1-$2.png"
  # As good as the weight allows (docs/UI_CONTEXT/_.md, "The machine").
  for q in 68 62 56 50 44 38; do
    avifenc -q $q --qalpha $((q + 12)) -s 4 -y 444 "$big/$1-$2.png" "$file" >/dev/null
    [ "$(stat -c %s "$file")" -gt $(($3 * 1000)) ] || break
  done
  echo "$file $(stat -c %s "$file") bytes at $q"
}

for scene in "${scenes[@]}"; do
  if [ "${ROUGH:-}" ]; then
    render "$scene" 700 24
  elif [ "$scene" = opening ]; then
    [ "${KEEP:-}" ] || render opening 1600 160
    encode opening 1600 160
    encode opening 1100 160
    encode opening 760 70
  else
    [ "${KEEP:-}" ] || render "$scene" 1520 128
    for width in 1520 1040 720; do encode "$scene" $width 70; done
  fi
done
