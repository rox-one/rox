# Turn the desktop on: a screen of $1 by $2 pixels and XFCE on it.
# Everything that stays is cut off from this script's output, or whoever
# started it would wait for it for ever.
set -u
size="$1x$2x24"

up() {
  for _ in $(seq 1 70); do
    "$@" >/dev/null 2>&1 && return 0
    sleep 0.2
  done
  echo "not up: $*" >&2
  return 1
}

setsid nohup Xvfb :0 -ac -screen 0 "$size" -retro -dpi 96 \
  -nolisten tcp -nolisten unix >/dev/null 2>&1 </dev/null &
up xdpyinfo -display :0 || exit 1
setsid nohup startxfce4 >/dev/null 2>&1 </dev/null &
up pgrep -x xfwm4 || exit 1
