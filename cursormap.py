#!/usr/bin/env python3
"""Moves the pointer for the cursormap KWin script.

While paused (fullscreen window open) there is no virtual device and no
mouse device is open.
"""
import json

import dbus
import dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from evdev import AbsInfo, InputDevice, UInput, ecodes as e, list_devices
from gi.repository import GLib

NAME = "org.cursormap.Helper"
PUSH = 10  # mouse counts needed to cross at a dead zone


class Helper(dbus.service.Object):
    def __init__(self, bus):
        super().__init__(bus, "/Helper")
        self.ui = None
        self.size = None
        self.mice = {}  # fd -> (device, watch id)
        self.edge = None
        self.pushed = 0

    def pause(self):
        for dev, watch in self.mice.values():
            GLib.source_remove(watch)
            dev.close()
        self.mice.clear()
        if self.ui:
            self.ui.close()
            self.ui = None
        self.edge = None

    def resume(self, w, h):
        if self.ui and self.size == (w, h):
            return
        self.pause()
        self.size = (w, h)
        self.ui = UInput({
            e.EV_KEY: [e.BTN_LEFT, e.BTN_RIGHT],
            e.EV_ABS: [(e.ABS_X, AbsInfo(0, 0, w - 1, 0, 0, 0)),
                       (e.ABS_Y, AbsInfo(0, 0, h - 1, 0, 0, 0))],
        }, name="cursormap-virtual")
        for path in list_devices():
            dev = InputDevice(path)
            caps = dev.capabilities()
            if (e.REL_X in caps.get(e.EV_REL, [])
                    and e.BTN_LEFT in caps.get(e.EV_KEY, [])):
                watch = GLib.io_add_watch(
                    dev.fd, GLib.PRIORITY_DEFAULT,
                    GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR, self.on_mouse)
                self.mice[dev.fd] = (dev, watch)
            else:
                dev.close()
        print(f"active, watching {len(self.mice)} mouse device(s)", flush=True)

    def on_mouse(self, fd, condition):
        dev = self.mice[fd][0]
        try:
            if condition & (GLib.IO_HUP | GLib.IO_ERR):
                raise OSError
            for ev in dev.read():
                if self.edge and ev.type == e.EV_REL and ev.code == e.REL_X:
                    step = ev.value * self.edge["dir"]
                    self.pushed = self.pushed + step if step > 0 else 0
                    if self.pushed >= PUSH:
                        self.warp(self.edge["x"], self.edge["y"])
                        self.edge = None
        except BlockingIOError:
            pass
        except OSError:  # unplugged
            del self.mice[fd]
            dev.close()
            return False
        return True

    def warp(self, x, y):
        if not self.ui:
            return
        w, h = self.size
        x = min(max(int(x), 0), w - 1)
        y = min(max(int(y), 0), h - 1)
        # The kernel drops unchanged absolute values, so nudge first.
        # Only nudge vertically, so it can never cross between screens.
        for px, py in ((x, y - 1 if y else 1), (x, y)):
            self.ui.write(e.EV_ABS, e.ABS_X, px)
            self.ui.write(e.EV_ABS, e.ABS_Y, py)
            self.ui.syn()

    @dbus.service.method(NAME, in_signature="s")
    def Msg(self, text):
        m = json.loads(str(text))
        if m["t"] == "state":
            if m["active"]:
                self.resume(int(m["w"]), int(m["h"]))
            else:
                self.pause()
                print("paused (fullscreen)", flush=True)
        elif m["t"] == "warp":
            self.warp(m["x"], m["y"])
        elif m["t"] == "edge":
            # Keep the push count while sliding along the same edge.
            if not self.edge or self.edge["dir"] != m["dir"]:
                self.pushed = 0
            self.edge = m if m["dir"] and self.ui else None


DBusGMainLoop(set_as_default=True)
session = dbus.SessionBus()
bus_name = dbus.service.BusName(NAME, session)
Helper(session)
GLib.MainLoop().run()
