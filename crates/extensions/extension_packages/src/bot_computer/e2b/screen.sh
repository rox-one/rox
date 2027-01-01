# Serve the screen with new passwords, kept in file $1: $2 to use the mouse and
# keyboard, $3 only to look. The server itself tells them apart. Whoever
# watched with an old one is dropped with the old server.
set -u
umask 077
printf '%s\n__BEGIN_VIEWONLY__\n%s\n' "$2" "$3" >"$1" || exit 1

pkill -x x11vnc
for _ in $(seq 1 20); do
  pgrep -x x11vnc >/dev/null || break
  sleep 0.1
done
pkill -KILL -x x11vnc

setsid nohup x11vnc -display :0 -forever -shared -wait 50 -localhost \
  -rfbport 5900 -passwdfile "$1" >/dev/null 2>&1 </dev/null &
if ! pgrep -f novnc_proxy >/dev/null; then
  cd /opt/noVNC/utils || exit 1
  setsid nohup ./novnc_proxy --vnc localhost:5900 --listen 6080 \
    --web /opt/noVNC >/dev/null 2>&1 </dev/null &
fi

for _ in $(seq 1 50); do
  if (exec 3<>/dev/tcp/127.0.0.1/5900) 2>/dev/null &&
    (exec 3<>/dev/tcp/127.0.0.1/6080) 2>/dev/null; then
    exit 0
  fi
  sleep 0.2
done
echo "the screen is not served" >&2
exit 1
