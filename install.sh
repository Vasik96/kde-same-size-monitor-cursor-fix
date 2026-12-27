#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

sudo pacman -S --needed python-evdev python-dbus python-gobject

for f in metadata.json contents/code/main.js; do
    install -Dm644 "kwin/$f" "$HOME/.local/share/kwin/scripts/cursormap/$f"
done

# Give the logged-in user access to mice and uinput only (not keyboards).
sudo tee /etc/udev/rules.d/70-cursormap.rules >/dev/null <<'EOF'
SUBSYSTEM=="input", ENV{ID_INPUT_MOUSE}=="1", TAG+="uaccess"
KERNEL=="uinput", SUBSYSTEM=="misc", TAG+="uaccess", OPTIONS+="static_node=uinput"
EOF
echo uinput | sudo tee /etc/modules-load.d/cursormap.conf >/dev/null
sudo modprobe uinput
sudo udevadm control --reload
sudo udevadm trigger --subsystem-match=input --subsystem-match=misc
sudo udevadm settle

mkdir -p ~/.config/systemd/user
# The service runs cursormap.py from this folder; rerun this script if you move it.
cat > ~/.config/systemd/user/cursormap.service <<EOF
[Unit]
Description=Cursor height mapping between monitors
PartOf=graphical-session.target

[Service]
ExecStart=/usr/bin/python3 "$PWD/cursormap.py"
Restart=on-failure

[Install]
WantedBy=graphical-session.target
EOF
systemctl --user daemon-reload
systemctl --user enable cursormap.service
systemctl --user restart cursormap.service

kwriteconfig6 --file kwinrc --group Plugins --key cursormapEnabled false
qdbus6 org.kde.KWin /KWin reconfigure
sleep 1
kwriteconfig6 --file kwinrc --group Plugins --key cursormapEnabled true
qdbus6 org.kde.KWin /KWin reconfigure

echo "Done. Check with: systemctl --user status cursormap"
