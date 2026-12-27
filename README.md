# kde-same-size-monitor-cursor-fix

A KDE Plasma 6 (Wayland) workaround for side-by-side monitors that have the
**same physical height but different resolutions**, such as 1080p next to 1440p.

KWin maps the pointer pixel for pixel, so it jumps up or down when it crosses
between such screens. This keeps it at the same *relative* height, without
changing display scaling.

## How it works

- A KWin script watches the pointer and detects screen crossings.
- A small Python helper moves the pointer with a virtual uinput device.
- Where the taller screen has no neighbouring pixels (top and bottom), a small
  push carries the pointer across.
- While a fullscreen window is open, the helper removes the virtual device and
  stops reading the mouse.

## Install

The installer is for Arch-based distros (tested setup: CachyOS). It needs sudo.

    bash install.sh

The service runs `cursormap.py` from the cloned folder. If you move the folder,
run `bash install.sh` again.

Set **System Settings > Mouse & Touchpad > Screen Edges > Edge barrier** to 0
and turn off **Corner barrier**.

## Limitations

- Tested on one machine: a 1920x1080 and a 2560x1440 monitor, both at 100% scale.
- Side-by-side layouts only. Display scaling is untested.
- The part of the cursor image overlapping the seam is not remapped, and you may
  see it at the unmapped height for a split second.
- After replugging a mouse, restart the helper:
  `systemctl --user restart cursormap`

## Games and anti-cheat

Automatic pausing is **no guarantee** that anti-cheat will ignore this tool.
To stop it completely while playing, use these Steam launch options:

    systemctl --user stop cursormap; %command%; systemctl --user start cursormap

## Permissions

The installer lets programs running as your user read mouse input and create
virtual input devices. It does not grant keyboard access.

## Uninstall

    systemctl --user disable --now cursormap
    kwriteconfig6 --file kwinrc --group Plugins --key cursormapEnabled false
    qdbus6 org.kde.KWin /KWin reconfigure
    sudo rm /etc/udev/rules.d/70-cursormap.rules /etc/modules-load.d/cursormap.conf
    rm -r ~/.local/share/kwin/scripts/cursormap ~/.config/systemd/user/cursormap.service

## License

MIT
