// The website's Liquid Audio background: one full-screen WebGL canvas behind the page.
//
// The shader and every look come from the app (site/liquid-data.js is generated from mobile/src/liquid by
// site/tools/build-liquid.mjs). As you scroll, the sculpture glides between sections and melts from one
// section's look into the next. There is no music on the website, so it only breathes at the app's idle
// level and never pretends to be in sync with a song.
//
// Comfort and battery: Reduce Motion gets a still sculpture (it still follows the scroll, but never moves on
// its own); nothing animates while the tab is hidden; the canvas is drawn at a reduced resolution (the
// liquid is soft, so it barely shows) and drops further if the computer can't keep up.
(function () {
  'use strict';
  var data = window.UNHEARD_LIQUID;
  var canvas = document.getElementById('liquid');
  if (!data || !canvas) return;

  var gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
  if (!gl) { document.documentElement.classList.add('no-webgl'); return; }

  // ---- Shader setup ----
  var VERT = 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }';
  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  var prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, data.shader));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err) {
    console.warn('Liquid Audio could not start:', err);
    document.documentElement.classList.add('no-webgl');
    return;
  }
  gl.useProgram(prog);
  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var aLoc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(aLoc);
  gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
  var U = {};
  ['uRes', 'uPhase', 'uAudio', 'uBeat', 'uBall0', 'uBall1', 'uBall2', 'uBall3', 'uBall4', 'uForm', 'uDeep', 'uMid', 'uHigh',
    'uMat', 'uLight', 'uFilm', 'uPresence', 'uTouch', 'uTouchShape', 'uCentre', 'uUnit', 'uDim'].forEach(function (n) {
    U[n] = gl.getUniformLocation(prog, n);
  });

  // ---- Scenes: each section names a look and where the sculpture sits while it is on screen ----
  // x, y: centre as a share of the window (y from the top). size: the sculpture's reach as a share of the
  // window's shorter side. dim: how bright it is (lower where text sits over it).
  var LAYOUTS = {
    wide: {
      hero: { x: 0.7, y: 0.52, size: 0.62, dim: 1 },
      manifesto: { x: 0.5, y: 0.5, size: 0.42, dim: 0.42 },
      discover: { x: 0.7, y: 0.5, size: 0.52, dim: 1 },
      demospace: { x: 0.3, y: 0.5, size: 0.52, dim: 1 },
      backstage: { x: 0.7, y: 0.5, size: 0.5, dim: 1 },
      services: { x: 0.3, y: 0.5, size: 0.46, dim: 0.9 },
      artists: { x: 0.5, y: 0.5, size: 0.5, dim: 0.38 },
      liquid: { x: 0.64, y: 0.5, size: 0.7, dim: 1 },
      safety: { x: 0.5, y: 0.5, size: 0.45, dim: 0.36 },
      beta: { x: 0.5, y: 0.5, size: 0.78, dim: 0.85 },
    },
    narrow: {
      hero: { x: 0.5, y: 0.24, size: 0.66, dim: 1 },
      manifesto: { x: 0.5, y: 0.45, size: 0.62, dim: 0.35 },
      discover: { x: 0.5, y: 0.27, size: 0.72, dim: 0.85 },
      demospace: { x: 0.5, y: 0.27, size: 0.72, dim: 0.85 },
      backstage: { x: 0.5, y: 0.27, size: 0.72, dim: 0.85 },
      services: { x: 0.5, y: 0.27, size: 0.7, dim: 0.8 },
      artists: { x: 0.5, y: 0.45, size: 0.7, dim: 0.32 },
      liquid: { x: 0.5, y: 0.3, size: 0.86, dim: 0.95 },
      safety: { x: 0.5, y: 0.45, size: 0.7, dim: 0.3 },
      beta: { x: 0.5, y: 0.4, size: 0.8, dim: 0.5 },
    },
  };
  // Which look each section uses (manifesto and beta reuse the hero's look).
  var LOOK_OF = { manifesto: 'hero', beta: 'hero' };

  var sections = Array.prototype.slice.call(document.querySelectorAll('[data-scene]'));
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // A look can be swapped for a random one (the "Shuffle" button in the Liquid Audio section).
  var looks = {};
  Object.keys(data.looks).forEach(function (k) { looks[k] = data.looks[k]; });

  // ---- Helpers ----
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpArr(a, b, t) { var o = []; for (var i = 0; i < a.length; i++) o.push(lerp(a[i], b[i], t)); return o; }
  function ease(t) { return t * t * (3 - 2 * t); }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

  // ---- Sizing ----
  var scale = 0.6; // share of device pixels drawn; lowered if frames drop
  var W = 0, H = 0, vw = 0, vh = 0;
  function resize() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(vw * dpr * scale));
    H = Math.max(1, Math.round(vh * dpr * scale));
    canvas.width = W;
    canvas.height = H;
    gl.viewport(0, 0, W, H);
    needsDraw = true;
  }

  // ---- Where the page is: blend between the two sections either side of the window's middle ----
  function sceneState() {
    var layout = vw >= 860 ? LAYOUTS.wide : LAYOUTS.narrow;
    var mid = vh * 0.5;
    var prev = null, next = null, prevD = -Infinity, nextD = Infinity;
    for (var i = 0; i < sections.length; i++) {
      var r = sections[i].getBoundingClientRect();
      var c = r.top + Math.min(r.height, vh) * 0.5; // where this section is "centred" for the liquid
      var d = c - mid;
      if (d <= 0 && d > prevD) { prevD = d; prev = sections[i]; }
      if (d > 0 && d < nextD) { nextD = d; next = sections[i]; }
    }
    if (!prev) prev = next;
    if (!next) next = prev;
    var t = 0;
    if (prev !== next) {
      var span = nextD - prevD;
      // Hold each scene while its section fills the window, then melt across the gap.
      t = clamp((-prevD / span - 0.2) / 0.6, 0, 1);
      t = ease(t);
    }
    var a = prev.getAttribute('data-scene'), b = next.getAttribute('data-scene');
    return { a: a, b: b, t: t, la: layout[a], lb: layout[b] };
  }

  // ---- Motion state ----
  var IDLE = [0.12, 0.12, 0.06, 0.15]; // the app's idle audio level: breathing, not music
  var phase = 3.0;
  var angles = [0, 0, 0, 0, 0];
  var anglesReady = false;
  var presence = 0; // fades the liquid in on load
  var current = null;
  var needsDraw = true;

  // Touch and drag (desktop mouse and pen; on phones a finger mostly scrolls, so a tap just presses).
  var touch = { on: false, ax: 0, ay: 0, cx: 0, cy: 0 };
  var springs = {
    press: { x: 0, v: 0, target: 0 },
    sx: { x: 0, v: 0, target: 0 }, sy: { x: 0, v: 0, target: 0 },
    lx: { x: 0, v: 0, target: 0 }, ly: { x: 0, v: 0, target: 0 },
  };
  function stepSpring(s, k, c, dt) {
    var a = k * (s.target - s.x) - c * s.v;
    s.v += a * dt;
    s.x += s.v * dt;
  }

  function mix(la, lb, t) {
    var A = looks[LOOK_OF[la] || la] || looks.hero;
    var B = looks[LOOK_OF[lb] || lb] || looks.hero;
    return {
      deep: lerpArr(A.palette[0], B.palette[0], t),
      mid: lerpArr(A.palette[1], B.palette[1], t),
      high: lerpArr(A.palette[2], B.palette[2], t),
      balls: A.balls.map(function (b, i) { return lerpArr(b, B.balls[i], t); }),
      form: lerpArr(A.form, B.form, t),
      mat: lerpArr(A.mat, B.mat, t),
      light: lerpArr(A.light, B.light, t),
      film: lerp(A.film, B.film, t),
      speed: lerp(A.speed, B.speed, t),
      feel: t < 0.5 ? A.feel : B.feel,
    };
  }

  // Sculpture units at a point on screen (CSS pixels), for the current placement.
  function toSculpture(px, py) {
    if (!current) return [0, 0];
    var unitCss = current.unit / (W / vw);
    var k = 2 / unitCss / current.look.form[3];
    return [(px - current.cxCss) * k, -(py - current.cyCss) * k];
  }

  // The shader's bodies(), worked out here so a press can tell if it landed on the liquid
  // (a straight port of mobile/src/liquid/shape.ts without the drag).
  function liquidAmount(x, y) {
    if (!current) return 0;
    var L = current.look, f = L.form[1], t = phase, a = L.form[0] * (0.55 + 0.9 * IDLE[1]);
    var ux = x + a * 0.085 * Math.sin(y * f + t * 0.9);
    var uy = y + a * 0.085 * Math.sin(x * f * 1.1 - t * 0.7);
    var rx = ux, ry = uy;
    ux = rx + a * 0.045 * Math.sin(ry * f * 2.3 - t * 1.3 + 1.7);
    uy = ry + a * 0.045 * Math.sin(rx * f * 2.1 + t * 1.1 + 0.4);
    var r = Math.sqrt(ux * ux + uy * uy);
    var ang = L.form[2] * (0.55 * Math.sin(t * 0.37) + 0.38 * IDLE[0]) * r;
    var c = Math.cos(ang), s = Math.sin(ang);
    var wx = c * ux - s * uy, wy = s * ux + c * uy;
    var sum = 0;
    for (var i = 0; i < 5; i++) {
      var b = current.balls[i];
      var tt = b[2];
      var cx = b[0] * Math.cos(tt), cy = b[0] * Math.sin(tt * 1.31 + i);
      var swell = 0.3 * IDLE[0] * (0.55 + 0.45 * Math.sin(i * 2.1 + t * 0.8));
      var sigma = b[3] * 1.2 * (1 + swell);
      var vx = wx - cx, vy = wy - cy;
      sum += Math.exp(-(vx * vx + vy * vy) / (sigma * sigma));
    }
    return sum * 2 * presence;
  }

  function interactive(el) {
    return el && el.closest && el.closest('a, button, input, textarea, select, summary, [data-no-liquid]');
  }
  window.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || interactive(e.target)) return;
    var p = toSculpture(e.clientX, e.clientY);
    if (liquidAmount(p[0], p[1]) < 0.8) return;
    touch.on = true;
    touch.ax = p[0]; touch.ay = p[1]; touch.cx = p[0]; touch.cy = p[1];
    springs.press.target = current.look.feel.holdPress + 0.25;
    document.documentElement.classList.add('liquid-held');
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selection while pulling the liquid
  });
  window.addEventListener('pointermove', function (e) {
    if (!touch.on) {
      // A hint that the liquid can be touched.
      if (e.pointerType === 'mouse' && current && !interactive(e.target)) {
        var q = toSculpture(e.clientX, e.clientY);
        document.documentElement.classList.toggle('liquid-hover', liquidAmount(q[0], q[1]) >= 0.8);
      }
      return;
    }
    var p = toSculpture(e.clientX, e.clientY);
    var feel = current.look.feel;
    var dx = p[0] - touch.ax, dy = p[1] - touch.ay;
    var len = Math.sqrt(dx * dx + dy * dy);
    // The grabbed part stretches less and less the further you pull, up to the liquid's own limit.
    var reach = feel.stretch * (1 - Math.exp(-len / feel.stretch));
    var k = len > 0 ? reach / len : 0;
    springs.sx.target = dx * k * (1 - feel.follow);
    springs.sy.target = dy * k * (1 - feel.follow);
    springs.lx.target = dx * feel.follow;
    springs.ly.target = dy * feel.follow;
    springs.press.target = feel.holdPress * Math.exp(-len * 1.5);
  });
  function release() {
    if (!touch.on) return;
    touch.on = false;
    springs.press.target = 0;
    springs.sx.target = springs.sy.target = springs.lx.target = springs.ly.target = 0;
    document.documentElement.classList.remove('liquid-held');
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);

  // ---- Drawing ----
  function draw(look, place) {
    var unit = place.size * Math.min(W, H);
    var cx = place.x * W, cy = (1 - place.y) * H;
    var feel = look.feel;
    var s = springs;
    // Touch uniforms (see field() in the shader): where the finger holds the liquid now, how far the grabbed
    // part is stretched, how hard it presses, how wide a part it grabs and how far the body leans.
    var tx = touch.ax + s.lx.x + s.sx.x, ty = touch.ay + s.ly.x + s.sy.x;
    gl.uniform2f(U.uRes, W, H);
    gl.uniform1f(U.uPhase, phase);
    gl.uniform4f(U.uAudio, IDLE[0], IDLE[1], IDLE[2], IDLE[3]);
    gl.uniform1f(U.uBeat, 0);
    for (var i = 0; i < 5; i++) {
      var b = current.balls[i];
      gl.uniform4f(U['uBall' + i], b[0], 0, b[2], b[3]);
    }
    gl.uniform4fv(U.uForm, look.form);
    gl.uniform3fv(U.uDeep, look.deep);
    gl.uniform3fv(U.uMid, look.mid);
    gl.uniform3fv(U.uHigh, look.high);
    gl.uniform4fv(U.uMat, look.mat);
    gl.uniform4fv(U.uLight, look.light);
    gl.uniform1f(U.uFilm, look.film);
    gl.uniform1f(U.uPresence, presence);
    gl.uniform4f(U.uTouch, tx, ty, s.sx.x, s.sy.x);
    gl.uniform4f(U.uTouchShape, Math.max(-0.4, Math.min(1.2, s.press.x)), feel.width, s.lx.x, s.ly.x);
    gl.uniform2f(U.uCentre, cx, cy);
    gl.uniform1f(U.uUnit, unit);
    gl.uniform1f(U.uDim, place.dim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  var last = 0;
  var slowFrames = 0, frameCount = 0, frameTime = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    var still = reduceMotion.matches;

    var st = sceneState();
    var look = mix(st.a, st.b, st.t);
    var place = {
      x: lerp(st.la.x, st.lb.x, st.t), y: lerp(st.la.y, st.lb.y, st.t),
      size: lerp(st.la.size, st.lb.size, st.t), dim: lerp(st.la.dim, st.lb.dim, st.t),
    };

    // Each blob's orbit angle is added up here (not in the shader), so melting between two looks with
    // different orbit speeds never makes the blobs jump or spin.
    var speed = look.speed * (0.35 + 1.3 * IDLE[3]);
    if (!anglesReady) { for (var i = 0; i < 5; i++) angles[i] = look.balls[i][2] + phase * look.balls[i][1]; anglesReady = true; }
    var moving = !still;
    if (moving) {
      phase += dt * speed;
      for (var j = 0; j < 5; j++) angles[j] += dt * speed * look.balls[j][1];
    }
    // Start from the section's own orbit angle offsets, blended, so a reload looks the same.
    var balls = look.balls.map(function (b, k) { return [b[0], 0, angles[k], b[3]]; });

    presence = still ? 1 : Math.min(1, presence + dt * 0.9);
    var pr = presence < 1 ? ease(presence) : 1;

    var springsMoving = false;
    var fl = look.feel;
    var keys = ['press', 'sx', 'sy', 'lx', 'ly'];
    for (var m = 0; m < keys.length; m++) {
      var sp = springs[keys[m]];
      var kind = keys[m] === 'press' ? fl.press : (keys[m][0] === 's' ? fl.grip : fl.body);
      if (still) { sp.x = sp.target; sp.v = 0; continue; }
      // Small steps keep stiff springs stable.
      for (var n = 0; n < 4; n++) stepSpring(sp, kind.stiffness, kind.damping, dt / 4);
      if (Math.abs(sp.v) > 1e-4 || Math.abs(sp.target - sp.x) > 1e-4) springsMoving = true;
    }

    var key = st.a + st.b + st.t.toFixed(4) + vw + vh;
    if (!moving && !springsMoving && !needsDraw && key === draw.key) return;
    draw.key = key;
    needsDraw = false;

    current = { look: look, balls: balls, unit: place.size * Math.min(W, H), cxCss: place.x * vw, cyCss: place.y * vh };
    var savedPresence = presence;
    presence = pr;
    draw(look, place);
    presence = savedPresence;

    // If the computer can't keep up (under about 40 frames a second for two seconds), draw fewer pixels.
    if (moving) {
      frameCount++;
      frameTime += dt;
      if (frameTime > 2) {
        var fps = frameCount / frameTime;
        if (fps < 40 && scale > 0.36) { slowFrames++; if (slowFrames >= 1) { scale = Math.max(0.35, scale * 0.75); resize(); slowFrames = 0; } }
        frameCount = 0; frameTime = 0;
      }
    }
  }

  // Shuffle: give the Liquid Audio section a new random look, in the same family.
  window.UNHEARD_SHUFFLE = function () {
    var names = Object.keys(data.looks);
    var from = looks.liquid;
    var pick = data.looks[names[Math.floor(Math.random() * names.length)]];
    if (pick === from) pick = data.looks[names[(names.indexOf('liquid') + 1) % names.length]];
    var start = performance.now();
    var to = pick;
    function step(now) {
      var t = Math.min(1, (now - start) / (reduceMotion.matches ? 1 : 1200));
      var e = ease(t);
      looks.liquid = {
        palette: [lerpArr(from.palette[0], to.palette[0], e), lerpArr(from.palette[1], to.palette[1], e), lerpArr(from.palette[2], to.palette[2], e)],
        balls: from.balls.map(function (b, i) { return lerpArr(b, to.balls[i], e); }),
        form: lerpArr(from.form, to.form, e), mat: lerpArr(from.mat, to.mat, e), light: lerpArr(from.light, to.light, e),
        film: lerp(from.film, to.film, e), speed: lerp(from.speed, to.speed, e), feel: e < 0.5 ? from.feel : to.feel,
      };
      needsDraw = true;
      if (t < 1) requestAnimationFrame(step); else looks.liquid = to;
    }
    requestAnimationFrame(step);
    return to;
  };

  window.addEventListener('resize', resize);
  window.addEventListener('scroll', function () { needsDraw = true; }, { passive: true });
  if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', function () { needsDraw = true; });
  resize();
  document.documentElement.classList.add('liquid-ready');
  requestAnimationFrame(frame);
})();
