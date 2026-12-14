/* ==========================================================================
   Simulated Live Collaboration Cursors (Vanilla JavaScript)
   ========================================================================== */
(function () {
  "use strict";

  var PEERS = [
    { id: "aiko-pink", name: "Aiko", color: "#ff85b3", rgb: "255, 133, 179" },
    { id: "aiko-cyan", name: "Aiko", color: "#00f7ff", rgb: "0, 247, 255" },
    { id: "aiko-violet", name: "Aiko", color: "#a78bfa", rgb: "167, 139, 250" },
  ];

  // Maps each data-live-id to a human label and 2-4 alternative strings
  var LIVE_TEXT_DATA = {
    "hero-line": {
      label: "Hero line",
      variants: [
        "MYSTIC-TECH CORE",
        "AIKO NEURAL MATRIX",
        "ARCANE HUD ENGINE",
      ],
    },
    "core-caption": {
      label: "Core hint",
      variants: [
        "Click core to activate hands-free voice · English & සිංහල",
        "Tap center mandala for voice control · English & සිංහල",
        "හඬ විධාන සඳහා මැද core එක ක්ලික් කරන්න · English & සිංහල",
      ],
    },
    "welcome-intro": {
      label: "Welcome intro",
      variants: [
        "Aiko Mystic HUD online. Use the telemetry wings for instant system controls, tap the center core for voice commands, or message me in English or සිංහල.",
        "HUD Command Center ready. Enter your Google AI Studio key in API Key Settings, inspect live CPU and RAM telemetry, or control desktop tools seamlessly.",
        "Aiko Command Center සූදානම්. පද්ධති දත්ත පරීක්ෂා කිරීමට, හඬ විධාන දීමට හෝ English සහ සිංහලෙන් කතා කිරීමට පටන් ගන්න.",
      ],
    },
    "assistant-tagline": {
      label: "Hero line",
      variants: [
        "Lightweight Desktop Assistant · English & සිංහල",
        "Fast Local AI Workspace · English & සිංහල",
        "සිංහල සහ English සහය ඇති Desktop Assistant",
      ],
    },
  };

  var FORBIDDEN_SELECTOR =
    'h1, h2, h3, h4, h5, h6, button, a, nav, [role="navigation"], [data-price], .price, [itemprop="price"]';

  var prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (prefersReducedMotion.matches) {
    return;
  }

  // Grapheme-safe splitter so Sinhala vowel signs & conjuncts never break
  var segmenter =
    typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;

  function splitGraphemes(text) {
    if (!text) return [];
    if (segmenter) {
      var segments = segmenter.segment(text);
      if (
        typeof Symbol !== "undefined" &&
        Symbol.iterator &&
        typeof segments[Symbol.iterator] === "function"
      ) {
        var list = [];
        var iter = segments[Symbol.iterator]();
        var step = iter.next();
        while (!step.done) {
          list.push(step.value.segment);
          step = iter.next();
        }
        return list;
      }
      return Array.from(segments, function (seg) {
        return seg.segment;
      });
    }
    return Array.from(text);
  }

  function randBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function randInt(min, max) {
    return Math.floor(randBetween(min, max + 1));
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function isNarrowScreen() {
    return window.innerWidth < 560;
  }

  function isElementForbidden(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.closest(FORBIDDEN_SELECTOR)) return true;
    if (el.querySelector(FORBIDDEN_SELECTOR)) return true;
    var txt = (el.textContent || "").trim();
    if (/^\s*[$€£¥₹]\s*\d/.test(txt)) return true;
    return false;
  }

  function isElementVisibleInViewport(el) {
    if (!el || !el.isConnected) return false;
    var style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      parseFloat(style.opacity) === 0
    ) {
      return false;
    }

    var rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return false;

    var vw = window.innerWidth;
    var vh = window.innerHeight;
    if (rect.bottom <= 60 || rect.top >= vh - 24 || rect.right <= 0 || rect.left >= vw) {
      return false;
    }

    // Ensure element isn't scrolled out of view inside an overflow scroll ancestor
    var parent = el.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      var ps = window.getComputedStyle(parent);
      var ovY = ps.overflowY;
      var ovX = ps.overflowX;
      if (
        ovY === "auto" ||
        ovY === "scroll" ||
        ovY === "hidden" ||
        ovX === "auto" ||
        ovX === "scroll" ||
        ovX === "hidden"
      ) {
        var pr = parent.getBoundingClientRect();
        if (
          rect.bottom <= pr.top + 4 ||
          rect.top >= pr.bottom - 4 ||
          rect.right <= pr.left + 4 ||
          rect.left >= pr.right - 4
        ) {
          return false;
        }
      }
      parent = parent.parentElement;
    }

    return true;
  }

  function getTargetableElements() {
    var nodes = document.querySelectorAll("[data-live-id]");
    var valid = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var liveId = el.getAttribute("data-live-id");
      if (!liveId || !LIVE_TEXT_DATA[liveId]) continue;
      if (isElementForbidden(el)) continue;
      if (!isElementVisibleInViewport(el)) continue;
      valid.push(el);
    }
    return valid;
  }

  function getForbiddenRects() {
    var nodes = document.querySelectorAll(FORBIDDEN_SELECTOR);
    var rects = [];
    for (var i = 0; i < nodes.length; i++) {
      var r = nodes[i].getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push(r);
    }
    return rects;
  }

  function cursorBoxOverlapsRect(x, y, rect, pad) {
    // Arrow + rounded name tag footprint roughly spans [x, x+124] x [y, y+40]
    var cLeft = x - pad;
    var cRight = x + 124 + pad;
    var cTop = y - pad;
    var cBottom = y + 40 + pad;
    return !(
      cRight < rect.left ||
      cLeft > rect.right ||
      cBottom < rect.top ||
      cTop > rect.bottom
    );
  }

  function avoidForbiddenZones(x, y) {
    var rects = getForbiddenRects();
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var outX = clamp(x, 12, vw - 134);
    var outY = clamp(y, 64, vh - 56);

    for (var i = 0; i < rects.length; i++) {
      if (cursorBoxOverlapsRect(outX, outY, rects[i], 4)) {
        var tryRight = rects[i].right + 10;
        var tryBelow = rects[i].bottom + 8;
        if (tryRight < vw - 134) {
          outX = tryRight;
        } else if (tryBelow < vh - 56) {
          outY = tryBelow;
        }
      }
    }
    return {
      x: clamp(outX, 12, vw - 134),
      y: clamp(outY, 64, vh - 56),
    };
  }

  // Compute exact end-of-text coordinates using Range so the cursor never covers words
  function getEndOfTextPosition(el) {
    var rect = el.getBoundingClientRect();
    var style = window.getComputedStyle(el);
    var lineH = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4 || 20;
    var padLeft = parseFloat(style.paddingLeft) || 0;
    var padTop = parseFloat(style.paddingTop) || 0;

    var textNode = el.firstChild;
    if (textNode && textNode.nodeType === 3 && textNode.length > 0) {
      try {
        var range = document.createRange();
        range.setStart(textNode, textNode.length);
        range.setEnd(textNode, textNode.length);
        var collapsedRects = range.getClientRects();
        if (collapsedRects && collapsedRects.length > 0) {
          var cr = collapsedRects[collapsedRects.length - 1];
          if (cr.height > 0) {
            return {
              caretX: cr.left,
              caretY: cr.top,
              caretH: cr.height || lineH,
              cursorX: clamp(cr.left + 10, 8, window.innerWidth - 132),
              cursorY: clamp(cr.top + 6, 62, window.innerHeight - 54),
            };
          }
        }
        range.selectNodeContents(textNode);
        var fullRects = range.getClientRects();
        if (fullRects && fullRects.length > 0) {
          var lr = fullRects[fullRects.length - 1];
          return {
            caretX: lr.right,
            caretY: lr.top,
            caretH: lr.height || lineH,
            cursorX: clamp(lr.right + 10, 8, window.innerWidth - 132),
            cursorY: clamp(lr.top + 6, 62, window.innerHeight - 54),
          };
        }
      } catch (_e) {
        // fallback below
      }
    }

    return {
      caretX: rect.left + padLeft,
      caretY: rect.top + padTop,
      caretH: lineH,
      cursorX: clamp(rect.left + padLeft + 10, 8, window.innerWidth - 132),
      cursorY: clamp(rect.top + padTop + 6, 62, window.innerHeight - 54),
    };
  }

  function getTextClientRects(el) {
    var textNode = el.firstChild;
    if (!textNode || textNode.nodeType !== 3 || textNode.length === 0) {
      return [];
    }
    try {
      var range = document.createRange();
      range.selectNodeContents(textNode);
      return Array.prototype.slice.call(range.getClientRects());
    } catch (_e) {
      return [];
    }
  }

  // Reserve height of the longest variant so layout never jumps
  function reserveLongestHeightForElement(el) {
    var liveId = el.getAttribute("data-live-id");
    var entry = liveId && LIVE_TEXT_DATA[liveId];
    if (!entry || isElementForbidden(el)) return;

    var style = window.getComputedStyle(el);
    if (style.display === "none" || style.display === "inline") return;
    var rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;

    var probe = document.createElement(el.tagName.toLowerCase());
    probe.style.position = "fixed";
    probe.style.left = "-9999px";
    probe.style.top = "-9999px";
    probe.style.visibility = "hidden";
    probe.style.pointerEvents = "none";
    probe.style.boxSizing = "border-box";
    probe.style.width = rect.width + "px";
    probe.style.fontFamily = style.fontFamily;
    probe.style.fontSize = style.fontSize;
    probe.style.fontWeight = style.fontWeight;
    probe.style.lineHeight = style.lineHeight;
    probe.style.letterSpacing = style.letterSpacing;
    probe.style.padding = style.padding;
    probe.style.borderWidth = style.borderWidth;
    probe.style.borderStyle = style.borderStyle;
    probe.style.whiteSpace = style.whiteSpace;
    probe.style.wordBreak = style.wordBreak;

    document.body.appendChild(probe);

    var maxH = rect.height;
    var candidates = [el.textContent || ""].concat(entry.variants);
    for (var v = 0; v < candidates.length; v++) {
      probe.textContent = candidates[v];
      var h = probe.getBoundingClientRect().height;
      if (h > maxH) maxH = h;
    }

    document.body.removeChild(probe);
    if (maxH > 0) {
      if (style.boxSizing === "content-box") {
        var extraV =
          (parseFloat(style.paddingTop) || 0) +
          (parseFloat(style.paddingBottom) || 0) +
          (parseFloat(style.borderTopWidth) || 0) +
          (parseFloat(style.borderBottomWidth) || 0);
        el.style.minHeight = Math.ceil(Math.max(0, maxH - extraV)) + "px";
      } else {
        el.style.minHeight = Math.ceil(maxH) + "px";
      }
      el.dataset.lcReserved = "1";
    }
  }

  function reserveLongestHeights() {
    var nodes = document.querySelectorAll("[data-live-id]");
    for (var i = 0; i < nodes.length; i++) {
      reserveLongestHeightForElement(nodes[i]);
    }
  }

  // Ease-in-out with gentle overshoot before settling at 1.0
  function easeInOutOvershoot(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var base = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    if (t > 0.72) {
      var tail = (t - 0.72) / 0.28;
      var overshoot = Math.sin(tail * Math.PI) * 0.045 * (1 - tail * 0.35);
      return base + overshoot;
    }
    return base;
  }

  function buildCursorNode(peer, index) {
    var root = document.createElement("div");
    root.className = "lc-cursor";
    root.setAttribute("data-peer-index", String(index));
    root.style.setProperty("--lc-color", peer.color);

    var svgNS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "lc-cursor-arrow");
    svg.setAttribute("width", "20");
    svg.setAttribute("height", "20");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("fill", "none");

    var path = document.createElementNS(svgNS, "path");
    path.setAttribute(
      "d",
      "M2.5 1.8L17.2 8.4L10.6 10.9L8.1 17.5L2.5 1.8Z"
    );
    path.setAttribute("fill", peer.color);
    path.setAttribute("stroke", "#0b0e17");
    path.setAttribute("stroke-width", "1.6");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);

    var tag = document.createElement("div");
    tag.className = "lc-cursor-tag";
    tag.textContent = peer.name + " · Reading";

    root.appendChild(svg);
    root.appendChild(tag);
    return { root: root, tag: tag };
  }

  // ------------------------------------------------------------------------
  // Controller State
  // ------------------------------------------------------------------------
  var enabled = true;
  var destroyed = false;
  var overlayEl = null;
  var outlineBox = null;
  var outlineBadge = null;
  var selectionLayer = null;
  var caretEl = null;
  var demoChip = null;
  var toggleBtn = null;

  var activeEditorPeerId = null;
  var activeEditSession = null;
  var claimedTargets = new Map();
  var allTimers = new Set();
  var allRafs = new Set();
  var scrollTimer = null;
  var resizeTimer = null;
  var peerStates = [];

  function setTrackedTimeout(fn, delay) {
    var id = window.setTimeout(function () {
      allTimers.delete(id);
      if (!destroyed && enabled && !document.hidden) {
        fn();
      }
    }, delay);
    allTimers.add(id);
    return id;
  }

  function clearAllTimersAndRafs() {
    allTimers.forEach(function (id) {
      window.clearTimeout(id);
    });
    allTimers.clear();
    allRafs.forEach(function (id) {
      window.cancelAnimationFrame(id);
    });
    allRafs.clear();
    scrollTimer = null;
    resizeTimer = null;
  }

  function setPeerLabel(peerState, statusWord) {
    peerState.state = statusWord;
    peerState.tag.textContent = peerState.peer.name + " · " + statusWord;
  }

  function setCursorTransform(peerState, x, y) {
    peerState.x = x;
    peerState.y = y;
    peerState.root.style.transform =
      "translate3d(" + x.toFixed(1) + "px, " + y.toFixed(1) + "px, 0)";
  }

  function isPositionOverlappingPeer(peerId, x, y) {
    for (var i = 0; i < peerStates.length; i++) {
      var other = peerStates[i];
      if (other.peer.id === peerId || !other.visible) continue;
      if (Math.abs(other.x - x) < 130 && Math.abs(other.y - y) < 52) {
        return true;
      }
    }
    return false;
  }

  function nudgeOverlappingPeers(activePeerId, targetX, targetY) {
    for (var i = 0; i < peerStates.length; i++) {
      var other = peerStates[i];
      if (other.peer.id === activePeerId || !other.visible) continue;
      if (Math.abs(other.x - targetX) < 130 && Math.abs(other.y - targetY) < 52) {
        var escapePt = pickIdleReadingPoint(other, null);
        setPeerLabel(other, "Reading");
        glideCursor(other, escapePt.x, escapePt.y, randInt(700, 950), function () {
          startIdleDrift(other);
        });
      }
    }
  }

  function pickFreeTarget(peerId) {
    var candidates = getTargetableElements();
    var available = [];
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      var claimedByOther = false;
      claimedTargets.forEach(function (claimedEl, ownerId) {
        if (ownerId !== peerId && claimedEl === el) {
          claimedByOther = true;
        }
      });
      if (!claimedByOther) available.push(el);
    }
    if (available.length === 0) return null;
    return available[randInt(0, available.length - 1)];
  }

  function pickIdleReadingPoint(peerState, targetEl) {
    if (targetEl && isElementVisibleInViewport(targetEl)) {
      var endPos = getEndOfTextPosition(targetEl);
      var candidate = avoidForbiddenZones(
        endPos.cursorX + randBetween(6, 24),
        endPos.cursorY + randBetween(-6, 12)
      );
      if (!isPositionOverlappingPeer(peerState.peer.id, candidate.x, candidate.y)) {
        return candidate;
      }
    }

    var vw = window.innerWidth;
    var vh = window.innerHeight;
    for (var attempt = 0; attempt < 8; attempt++) {
      var rx = randBetween(Math.max(24, vw * 0.12), Math.max(140, vw - 170));
      var ry = randBetween(84, Math.max(140, vh - 100));
      var safe = avoidForbiddenZones(rx, ry);
      if (!isPositionOverlappingPeer(peerState.peer.id, safe.x, safe.y)) {
        return safe;
      }
    }
    return avoidForbiddenZones(40 + peerState.index * 145, 130 + peerState.index * 56);
  }

  function glideCursor(peerState, toX, toY, durationMs, onDone) {
    if (peerState.moveRaf) {
      window.cancelAnimationFrame(peerState.moveRaf);
      allRafs.delete(peerState.moveRaf);
      peerState.moveRaf = null;
    }
    if (peerState.driftRaf) {
      window.cancelAnimationFrame(peerState.driftRaf);
      allRafs.delete(peerState.driftRaf);
      peerState.driftRaf = null;
    }

    var startX = peerState.x;
    var startY = peerState.y;
    var dx = toX - startX;
    var dy = toY - startY;
    var dist = Math.hypot(dx, dy);

    var curveSign = Math.random() > 0.5 ? 1 : -1;
    var curveMag = clamp(dist * 0.16, 10, 56) * curveSign;
    var nx = dist > 1 ? -dy / dist : 0;
    var ny = dist > 1 ? dx / dist : 0;
    var ctrlX = (startX + toX) * 0.5 + nx * curveMag;
    var ctrlY = (startY + toY) * 0.5 + ny * curveMag;

    var startTime = performance.now();

    function step(now) {
      allRafs.delete(peerState.moveRaf);
      if (destroyed || !enabled || document.hidden) return;
      var rawT = clamp((now - startTime) / durationMs, 0, 1);
      var eased = easeInOutOvershoot(rawT);

      var u = 1 - eased;
      var px = u * u * startX + 2 * u * eased * ctrlX + eased * eased * toX;
      var py = u * u * startY + 2 * u * eased * ctrlY + eased * eased * toY;

      setCursorTransform(peerState, px, py);

      if (rawT < 1) {
        peerState.moveRaf = window.requestAnimationFrame(step);
        allRafs.add(peerState.moveRaf);
      } else {
        setCursorTransform(peerState, toX, toY);
        peerState.moveRaf = null;
        if (onDone) onDone();
      }
    }

    peerState.moveRaf = window.requestAnimationFrame(step);
    allRafs.add(peerState.moveRaf);
  }

  function startIdleDrift(peerState) {
    if (peerState.driftRaf) {
      window.cancelAnimationFrame(peerState.driftRaf);
      allRafs.delete(peerState.driftRaf);
    }
    var anchorX = peerState.x;
    var anchorY = peerState.y;
    var phase = peerState.index * 2.1 + Math.random() * 2;
    var start = performance.now();

    function tick(now) {
      allRafs.delete(peerState.driftRaf);
      if (
        destroyed ||
        !enabled ||
        document.hidden ||
        peerState.state !== "Reading"
      ) {
        return;
      }
      var dt = now - start;
      var ox = Math.sin(dt * 0.0014 + phase) * 3.2;
      var oy = Math.cos(dt * 0.0011 + phase * 1.3) * 2.4;
      setCursorTransform(peerState, anchorX + ox, anchorY + oy);
      peerState.driftRaf = window.requestAnimationFrame(tick);
      allRafs.add(peerState.driftRaf);
    }

    peerState.driftRaf = window.requestAnimationFrame(tick);
    allRafs.add(peerState.driftRaf);
  }

  // ------------------------------------------------------------------------
  // Overlay Visual Helpers for Edit Sequence
  // ------------------------------------------------------------------------
  function clearSelectionHighlight() {
    while (selectionLayer.firstChild) {
      selectionLayer.removeChild(selectionLayer.firstChild);
    }
  }

  function showSelectionHighlight(el, rgb) {
    clearSelectionHighlight();
    var rects = getTextClientRects(el);
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i];
      if (r.width <= 0 || r.height <= 0) continue;
      var box = document.createElement("div");
      box.className = "lc-selection-rect";
      box.style.left = r.left + "px";
      box.style.top = r.top + "px";
      box.style.width = r.width + "px";
      box.style.height = r.height + "px";
      box.style.backgroundColor = "rgba(" + rgb + ", 0.25)";
      selectionLayer.appendChild(box);
    }
  }

  function showOutlineForElement(el, peer, badgeText) {
    var rect = el.getBoundingClientRect();
    outlineBox.style.setProperty("--lc-color", peer.color);
    outlineBox.style.setProperty("--lc-soft-bg", "rgba(" + peer.rgb + ", 0.22)");
    outlineBox.style.left = rect.left - 5 + "px";
    outlineBox.style.top = rect.top - 4 + "px";
    outlineBox.style.width = rect.width + 10 + "px";
    outlineBox.style.height = rect.height + 8 + "px";
    outlineBox.classList.remove("is-flashing");
    outlineBox.classList.add("is-active");
    outlineBadge.textContent = badgeText;
  }

  function updateCaretAtEnd(el, peer) {
    var pos = getEndOfTextPosition(el);
    caretEl.style.left = pos.caretX + "px";
    caretEl.style.top = pos.caretY + "px";
    caretEl.style.height = pos.caretH + "px";
    caretEl.style.backgroundColor = peer.color;
    caretEl.classList.add("is-active");
    return pos;
  }

  function hideEditOverlays() {
    clearSelectionHighlight();
    caretEl.classList.remove("is-active");
    outlineBox.classList.remove("is-active");
    outlineBox.classList.remove("is-flashing");
  }

  function cancelActiveEdit(restoreOriginal) {
    if (!activeEditSession) return;
    var session = activeEditSession;
    session.cancelled = true;
    for (var i = 0; i < session.timers.length; i++) {
      window.clearTimeout(session.timers[i]);
      allTimers.delete(session.timers[i]);
    }
    if (restoreOriginal && session.el && session.el.isConnected) {
      session.el.textContent = session.originalText;
    }
    hideEditOverlays();
    activeEditorPeerId = null;
    activeEditSession = null;
    setPeerLabel(session.peerState, "Reading");
  }

  // ------------------------------------------------------------------------
  // 5-Step Edit Sequence (Strictly 1 Cursor Types at a Time)
  // ------------------------------------------------------------------------
  function runEditSequence(peerState, el, onComplete) {
    var liveId = el.getAttribute("data-live-id");
    var entry = liveId && LIVE_TEXT_DATA[liveId];
    if (!entry || !isElementVisibleInViewport(el)) {
      onComplete();
      return;
    }

    if (el.dataset.lcReserved !== "1") {
      reserveLongestHeightForElement(el);
    }

    var currentText = (el.textContent || "").trim();
    var choices = entry.variants.filter(function (v) {
      return v !== currentText;
    });
    if (choices.length === 0) choices = entry.variants;
    var nextText = choices[randInt(0, choices.length - 1)];
    var graphemes = splitGraphemes(nextText);
    var label = el.getAttribute("data-live-label") || entry.label || liveId;

    activeEditorPeerId = peerState.peer.id;
    var session = {
      peerState: peerState,
      el: el,
      originalText: el.textContent || "",
      timers: [],
      cancelled: false,
    };
    activeEditSession = session;

    function schedule(fn, ms) {
      var id = setTrackedTimeout(function () {
        if (session.cancelled) return;
        if (!el.hasAttribute("data-live-id") || !isElementVisibleInViewport(el)) {
          cancelActiveEdit(true);
          onComplete();
          return;
        }
        fn();
      }, ms);
      session.timers.push(id);
    }

    // Step 1: Glide to END of the text without covering words
    var startPos = getEndOfTextPosition(el);
    nudgeOverlappingPeers(peerState.peer.id, startPos.cursorX, startPos.cursorY);
    setPeerLabel(peerState, "Selecting");

    glideCursor(
      peerState,
      startPos.cursorX,
      startPos.cursorY,
      randInt(700, 1100),
      function () {
        if (
          session.cancelled ||
          !el.hasAttribute("data-live-id") ||
          !isElementVisibleInViewport(el)
        ) {
          cancelActiveEdit(true);
          onComplete();
          return;
        }

        // Step 2: 1.5px outline + badge above element
        showOutlineForElement(
          el,
          peerState.peer,
          peerState.peer.name + " · " + label
        );

        // Step 3: Highlight old text (cursor color at 25% opacity)
        showSelectionHighlight(el, peerState.peer.rgb);

        schedule(function () {
          // Step 4: Delete old text & type new text letter-by-letter (35-70ms random)
          clearSelectionHighlight();
          setPeerLabel(peerState, "Editing");
          el.textContent = "";

          var caretPos = updateCaretAtEnd(el, peerState.peer);
          setCursorTransform(peerState, caretPos.cursorX, caretPos.cursorY);

          var idx = 0;
          var built = "";

          function typeNextGrapheme() {
            if (session.cancelled) return;
            if (!el.hasAttribute("data-live-id") || !isElementVisibleInViewport(el)) {
              cancelActiveEdit(true);
              onComplete();
              return;
            }

            if (idx < graphemes.length) {
              built += graphemes[idx];
              idx += 1;
              el.textContent = built; // textContent ONLY, never innerHTML

              showOutlineForElement(
                el,
                peerState.peer,
                peerState.peer.name + " · " + label
              );
              var pos = updateCaretAtEnd(el, peerState.peer);
              setCursorTransform(peerState, pos.cursorX, pos.cursorY);

              schedule(typeNextGrapheme, randInt(35, 70));
            } else {
              // Step 5: Tag shows "Done", 1s soft flash, outline fades out
              caretEl.classList.remove("is-active");
              setPeerLabel(peerState, "Done");
              outlineBox.classList.add("is-flashing");

              schedule(function () {
                hideEditOverlays();
                activeEditorPeerId = null;
                activeEditSession = null;
                setPeerLabel(peerState, "Reading");
                startIdleDrift(peerState);
                onComplete();
              }, 1000);
            }
          }

          schedule(typeNextGrapheme, randInt(160, 260));
        }, randInt(420, 620));
      }
    );
  }

  // ------------------------------------------------------------------------
  // Independent Peer Loop
  // ------------------------------------------------------------------------
  function runPeerCycle(peerState) {
    if (destroyed || !enabled || document.hidden) return;

    if (isNarrowScreen() && peerState.index > 0) {
      peerState.visible = false;
      peerState.root.classList.remove("is-visible");
      claimedTargets.delete(peerState.peer.id);
      return;
    }

    peerState.visible = true;
    peerState.root.classList.add("is-visible");

    var targetEl = pickFreeTarget(peerState.peer.id);
    if (targetEl) {
      claimedTargets.set(peerState.peer.id, targetEl);
    } else {
      claimedTargets.delete(peerState.peer.id);
    }

    var shouldAttemptEdit =
      Boolean(targetEl) &&
      activeEditorPeerId === null &&
      Math.random() < 0.65;

    if (shouldAttemptEdit && targetEl) {
      runEditSequence(peerState, targetEl, function () {
        if (peerState.cycleTimer) {
          window.clearTimeout(peerState.cycleTimer);
          allTimers.delete(peerState.cycleTimer);
        }
        peerState.cycleTimer = setTrackedTimeout(function () {
          peerState.cycleTimer = null;
          runPeerCycle(peerState);
        }, randInt(600, 1800));
      });
      return;
    }

    // Otherwise glide into a human Reading pose near an element without overlapping
    setPeerLabel(peerState, "Reading");
    var pt = pickIdleReadingPoint(peerState, targetEl);
    glideCursor(peerState, pt.x, pt.y, randInt(700, 1100), function () {
      startIdleDrift(peerState);
      if (peerState.cycleTimer) {
        window.clearTimeout(peerState.cycleTimer);
        allTimers.delete(peerState.cycleTimer);
      }
      peerState.cycleTimer = setTrackedTimeout(function () {
        peerState.cycleTimer = null;
        runPeerCycle(peerState);
      }, randInt(600, 1800));
    });
  }

  function startAllPeers() {
    if (!enabled || destroyed || document.hidden) return;
    reserveLongestHeights();

    for (var i = 0; i < peerStates.length; i++) {
      (function (ps, idx) {
        if (isNarrowScreen() && idx > 0) {
          ps.visible = false;
          ps.root.classList.remove("is-visible");
          return;
        }
        if (ps.cycleTimer) {
          window.clearTimeout(ps.cycleTimer);
          allTimers.delete(ps.cycleTimer);
        }
        // Staggered start so peers never move in sync
        ps.cycleTimer = setTrackedTimeout(function () {
          ps.cycleTimer = null;
          runPeerCycle(ps);
        }, 260 + idx * 920 + randInt(0, 350));
      })(peerStates[i], i);
    }
  }

  function pauseAllPeers(clearEdit) {
    clearAllTimersAndRafs();
    claimedTargets.clear();
    if (clearEdit) {
      cancelActiveEdit(true);
    }
    for (var i = 0; i < peerStates.length; i++) {
      peerStates[i].moveRaf = null;
      peerStates[i].driftRaf = null;
      peerStates[i].cycleTimer = null;
    }
  }

  // ------------------------------------------------------------------------
  // Initialization & Event Listeners
  // ------------------------------------------------------------------------
  function init() {
    overlayEl = document.createElement("div");
    overlayEl.className = "lc-overlay";
    overlayEl.setAttribute("aria-hidden", "true");

    selectionLayer = document.createElement("div");
    selectionLayer.className = "lc-selection-layer";

    outlineBox = document.createElement("div");
    outlineBox.className = "lc-outline-box";
    outlineBadge = document.createElement("div");
    outlineBadge.className = "lc-outline-badge";
    outlineBox.appendChild(outlineBadge);

    caretEl = document.createElement("div");
    caretEl.className = "lc-caret";

    overlayEl.appendChild(selectionLayer);
    overlayEl.appendChild(outlineBox);
    overlayEl.appendChild(caretEl);

    for (var i = 0; i < PEERS.length; i++) {
      var nodes = buildCursorNode(PEERS[i], i);
      overlayEl.appendChild(nodes.root);
      var ps = {
        peer: PEERS[i],
        index: i,
        root: nodes.root,
        tag: nodes.tag,
        state: "Reading",
        x: 60 + i * 145,
        y: 120 + i * 54,
        visible: false,
        moveRaf: null,
        driftRaf: null,
        cycleTimer: null,
      };
      setCursorTransform(ps, ps.x, ps.y);
      peerStates.push(ps);
    }

    document.body.appendChild(overlayEl);

    // Demo preview chip with On/Off toggle
    demoChip = document.createElement("div");
    demoChip.className = "lc-demo-chip";

    var chipLabel = document.createElement("span");
    chipLabel.className = "lc-demo-label";
    chipLabel.textContent = "Demo preview";

    toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "lc-demo-toggle";
    toggleBtn.setAttribute("role", "switch");
    toggleBtn.setAttribute("aria-checked", "true");
    toggleBtn.setAttribute("aria-label", "Toggle simulated live cursors");
    toggleBtn.textContent = "On";

    toggleBtn.addEventListener("click", function () {
      enabled = !enabled;
      toggleBtn.setAttribute("aria-checked", String(enabled));
      toggleBtn.textContent = enabled ? "On" : "Off";

      if (enabled) {
        overlayEl.style.display = "";
        startAllPeers();
      } else {
        pauseAllPeers(true);
        overlayEl.style.display = "none";
        for (var k = 0; k < peerStates.length; k++) {
          peerStates[k].root.classList.remove("is-visible");
        }
      }
    });

    demoChip.appendChild(chipLabel);
    demoChip.appendChild(toggleBtn);
    document.body.appendChild(demoChip);

    // Scroll handling: cancel out-of-view edits & glide into new view 150ms after scroll stops
    function handleAnyScroll() {
      if (!enabled || destroyed || document.hidden) return;
      if (activeEditSession && !isElementVisibleInViewport(activeEditSession.el)) {
        cancelActiveEdit(true);
      } else if (activeEditSession) {
        var activeId = activeEditSession.el.getAttribute("data-live-id");
        var activeEntry = activeId && LIVE_TEXT_DATA[activeId];
        var activeLabel =
          activeEditSession.el.getAttribute("data-live-label") ||
          (activeEntry ? activeEntry.label : activeId) ||
          "Editing";
        showOutlineForElement(
          activeEditSession.el,
          activeEditSession.peerState.peer,
          activeEditSession.peerState.peer.name + " · " + activeLabel
        );
        if (caretEl.classList.contains("is-active")) {
          updateCaretAtEnd(activeEditSession.el, activeEditSession.peerState.peer);
        }
      }

      if (scrollTimer) {
        window.clearTimeout(scrollTimer);
        allTimers.delete(scrollTimer);
      }
      scrollTimer = setTrackedTimeout(function () {
        scrollTimer = null;
        for (var i = 0; i < peerStates.length; i++) {
          (function (ps) {
            if (isNarrowScreen() && ps.index > 0) return;
            if (ps.peer.id === activeEditorPeerId) return;
            if (ps.cycleTimer) {
              window.clearTimeout(ps.cycleTimer);
              allTimers.delete(ps.cycleTimer);
              ps.cycleTimer = null;
            }
            var nextTarget = pickFreeTarget(ps.peer.id);
            if (nextTarget) {
              claimedTargets.set(ps.peer.id, nextTarget);
            } else {
              claimedTargets.delete(ps.peer.id);
            }
            var pt = pickIdleReadingPoint(ps, nextTarget);
            setPeerLabel(ps, "Reading");
            glideCursor(ps, pt.x, pt.y, randInt(700, 1100), function () {
              startIdleDrift(ps);
              ps.cycleTimer = setTrackedTimeout(function () {
                ps.cycleTimer = null;
                runPeerCycle(ps);
              }, randInt(600, 1800));
            });
          })(peerStates[i]);
        }
      }, 150);
    }

    window.addEventListener("scroll", handleAnyScroll, { passive: true, capture: true });

    window.addEventListener("resize", function () {
      if (resizeTimer) {
        window.clearTimeout(resizeTimer);
        allTimers.delete(resizeTimer);
      }
      resizeTimer = setTrackedTimeout(function () {
        resizeTimer = null;
        reserveLongestHeights();
        if (!enabled) return;
        for (var i = 0; i < peerStates.length; i++) {
          if (isNarrowScreen() && i > 0) {
            peerStates[i].visible = false;
            peerStates[i].root.classList.remove("is-visible");
            claimedTargets.delete(peerStates[i].peer.id);
          } else if (!peerStates[i].visible && !document.hidden) {
            peerStates[i].visible = true;
            peerStates[i].root.classList.add("is-visible");
            runPeerCycle(peerStates[i]);
          }
        }
      }, 150);
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        pauseAllPeers(true);
      } else if (enabled && !prefersReducedMotion.matches) {
        startAllPeers();
      }
    });

    prefersReducedMotion.addEventListener("change", function (ev) {
      if (ev.matches) {
        destroyed = true;
        pauseAllPeers(true);
        if (overlayEl) overlayEl.remove();
        if (demoChip) demoChip.remove();
      }
    });

    // Wait for web fonts before measuring longest text heights
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (!destroyed && enabled && !document.hidden) {
          startAllPeers();
        }
      });
    } else {
      startAllPeers();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
