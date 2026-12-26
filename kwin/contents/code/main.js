// Watches the pointer and tells cursormap.py when to move it.
const INSET = 4;  // land this far past the seam, so jitter can't bounce back

// Copy the numbers: a stored cursorPos can stay linked to the live pointer.
function pointer() {
    const p = workspace.cursorPos;
    return { x: p.x, y: p.y };
}
let prev = pointer();
let edgeDir = 0;
let edgeTarget = null;
let expected = [];  // our own recent moves, which must not be remapped

function send(msg) {
    callDBus("org.cursormap.Helper", "/Helper", "org.cursormap.Helper",
             "Msg", JSON.stringify(msg));
}

function expect(t) {
    expected.push({ x: t.x, y: t.y, until: Date.now() + 250 });
}

function isOwnMove(p) {
    const now = Date.now();
    expected = expected.filter(t => t.until > now);
    const i = expected.findIndex(t => Math.abs(t.x - p.x) <= 3 && Math.abs(t.y - p.y) <= 3);
    if (i === -1) return false;
    expected.splice(i, 1);
    return true;
}

function fullscreenOpen() {
    return workspace.windowList().some(w =>
        w.fullScreen && !w.minimized &&
        (w.desktops.length === 0 || w.desktops.indexOf(workspace.currentDesktop) !== -1));
}

let paused = true;
function updateState() {
    paused = fullscreenOpen();
    edgeDir = 0;
    edgeTarget = null;
    expected = [];
    prev = pointer();
    const size = workspace.virtualScreenSize;
    send({ t: "state", active: !paused, w: size.width, h: size.height });
}

function screenAt(p) {
    return workspace.screens.find(s => {
        const g = s.geometry;
        return p.x >= g.x && p.x < g.x + g.width && p.y >= g.y && p.y < g.y + g.height;
    });
}

// Same relative height on the other screen.
function mapY(y, from, to) {
    const f = Math.min(Math.max((y - from.y) / from.height, 0), 1);
    return Math.floor(to.y + Math.min(f * to.height, to.height - 1));
}

function clearEdge() {
    if (edgeDir !== 0) send({ t: "edge", dir: 0 });
    edgeDir = 0;
    edgeTarget = null;
}

workspace.cursorPosChanged.connect(() => {
    const cur = pointer();
    const old = prev;
    prev = cur;
    if (paused) return;

    const a = screenAt(old), b = screenAt(cur);
    if (!b) return;

    // Arrival of a dead-zone push done by the helper.
    if (edgeTarget && Math.abs(cur.x - edgeTarget.x) <= 3 && Math.abs(cur.y - edgeTarget.y) <= 3) {
        clearEdge();
        return;
    }
    if (isOwnMove(cur)) return;

    if (a && a.name !== b.name) {
        const ag = a.geometry, bg = b.geometry;
        clearEdge();
        // A height that doesn't exist on the new screen can't be a normal crossing.
        if (old.y < bg.y || old.y >= bg.y + bg.height) return;
        const x = bg.x > ag.x
            ? Math.max(cur.x, bg.x + INSET)
            : Math.min(cur.x, bg.x + bg.width - 1 - INSET);
        const target = { x: x, y: mapY(cur.y, ag, bg) };
        expect(target);
        send({ t: "warp", x: target.x, y: target.y });
        return;
    }

    // Pinned against a side where the neighbour has no pixels at this height?
    const g = b.geometry;
    let dir = 0, target = null;
    for (const s of workspace.screens) {
        const n = s.geometry;
        if (cur.y >= n.y && cur.y < n.y + n.height) continue;
        if (n.x === g.x + g.width && cur.x >= g.x + g.width - 1.5) {
            dir = 1;
            target = { x: n.x + INSET, y: mapY(cur.y, g, n) };
        } else if (n.x + n.width === g.x && cur.x <= g.x + 0.5) {
            dir = -1;
            target = { x: g.x - 1 - INSET, y: mapY(cur.y, g, n) };
        }
    }
    if (dir === 0) {
        clearEdge();
        return;
    }
    edgeDir = dir;
    edgeTarget = target;
    send({ t: "edge", dir: dir, x: target.x, y: target.y });
});

function watch(w) {
    w.fullScreenChanged.connect(updateState);
    w.minimizedChanged.connect(updateState);
    w.desktopsChanged.connect(updateState);
}

workspace.windowList().forEach(watch);
workspace.windowAdded.connect(w => { watch(w); updateState(); });
workspace.windowRemoved.connect(updateState);
workspace.windowActivated.connect(updateState);
workspace.currentDesktopChanged.connect(updateState);
workspace.screensChanged.connect(updateState);
updateState();
