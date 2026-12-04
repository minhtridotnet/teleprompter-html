(function () {
  'use strict';

  // Storage Keys
  var STORAGE_SETTINGS_KEY = 'teleprompter_es5_settings_v1';
  var STORAGE_SCRIPT_KEY = 'teleprompter_es5_script_v1';

  // Default Script Text
  var DEFAULT_SCRIPT =
    'Welcome to your minimal Teleprompter.\n\n' +
    'Press the Play button in the top-left corner (or tap Spacebar) to start scrolling. When rolling, all controls automatically hide except the Play/Pause button so you can focus on your delivery.\n\n' +
    'Quick Controls:\n' +
    '- Tap the Pencil icon on the top-right to edit or paste your own script on the fly.\n' +
    '- Tap the Gear icon to adjust text size, line spacing, margins, alignment, colors, mirroring, or enable a 3-2-1 countdown.\n' +
    '- Enable Vertical Mirroring to flip the script and scroll smoothly from the bottom up.\n' +
    '- Keyboard Shortcuts: Spacebar = Play/Pause, Up/Down Arrows = Speed, R = Reset Position.\n\n' +
    'Tip for iPhone & iPad: Tap Share in Safari and select "Add to Home Screen" to run in true full-screen mode without browser bars.';

  // Default Settings Object
  var DEFAULT_SETTINGS = {
    mirrorH: false,
    mirrorV: false,
    speed: 3,
    fontSize: 56,
    lineHeight: 1.4,
    letterSpacing: 0,
    marginPercent: 5,
    textAlign: 'left',
    textColor: '#ffffff',
    bgColor: '#000000',
    countdown: false
  };

  // Application State
  var settings = {};
  var scriptText = DEFAULT_SCRIPT;
  var isPlaying = false;
  var isCountingDown = false;
  var countdownTimer = null;
  var rafId = null;
  var lastFrameTime = 0;
  var preciseScrollY = 0;

  // DOM Elements Cache
  var elViewport = document.getElementById('viewport');
  var elMirrorStage = document.getElementById('mirror-stage');
  var elScriptContent = document.getElementById('script-content');
  var elEyeline = document.getElementById('eyeline-guide');
  var elCountdown = document.getElementById('countdown-overlay');

  var btnPlay = document.getElementById('btn-play');
  var iconPlay = document.getElementById('icon-play');
  var iconPause = document.getElementById('icon-pause');
  var btnReset = document.getElementById('btn-reset');
  var btnMirrorH = document.getElementById('btn-mirror-h');
  var btnMirrorV = document.getElementById('btn-mirror-v');
  var btnSpeedDown = document.getElementById('btn-speed-down');
  var btnSpeedUp = document.getElementById('btn-speed-up');
  var navSpeedVal = document.getElementById('nav-speed-val');

  var btnSizeDown = document.getElementById('btn-size-down');
  var btnSizeUp = document.getElementById('btn-size-up');
  var navSizeVal = document.getElementById('nav-size-val');
  var btnMarginDown = document.getElementById('btn-margin-down');
  var btnMarginUp = document.getElementById('btn-margin-up');
  var navMarginVal = document.getElementById('nav-margin-val');
  var btnAlignCycle = document.getElementById('btn-align-cycle');
  var iconAlignLeft = document.getElementById('icon-align-left');
  var iconAlignCenter = document.getElementById('icon-align-center');
  var iconAlignRight = document.getElementById('icon-align-right');

  var btnEdit = document.getElementById('btn-edit');
  var modalEdit = document.getElementById('modal-edit');
  var scriptTextarea = document.getElementById('script-textarea');
  var btnEditCancel = document.getElementById('btn-edit-cancel');
  var btnEditSave = document.getElementById('btn-edit-save');

  var btnSettings = document.getElementById('btn-settings');
  var modalSettings = document.getElementById('modal-settings');
  var btnSettingsDone = document.getElementById('btn-settings-done');

  // RequestAnimationFrame Polyfill for Legacy Browsers (iOS 6, IE)
  var requestAnimFrame = (function () {
    return window.requestAnimationFrame ||
      window.webkitRequestAnimationFrame ||
      window.mozRequestAnimationFrame ||
      function (callback) {
        return window.setTimeout(function () {
          callback(new Date().getTime());
        }, 1000 / 60);
      };
  })();

  var cancelAnimFrame = (function () {
    return window.cancelAnimationFrame ||
      window.webkitCancelAnimationFrame ||
      window.mozCancelAnimationFrame ||
      function (id) {
        window.clearTimeout(id);
      };
  })();

  // Clone helper for ES5
  function cloneDefaults() {
    var copy = {};
    var key;
    for (key in DEFAULT_SETTINGS) {
      if (DEFAULT_SETTINGS.hasOwnProperty(key)) {
        copy[key] = DEFAULT_SETTINGS[key];
      }
    }
    return copy;
  }

  // Safe localStorage Load (Handles Safari Private Browsing QuotaExceededError)
  function loadState() {
    settings = cloneDefaults();
    try {
      var savedSettings = window.localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (savedSettings) {
        var parsed = JSON.parse(savedSettings);
        var key;
        for (key in DEFAULT_SETTINGS) {
          if (DEFAULT_SETTINGS.hasOwnProperty(key) && parsed.hasOwnProperty(key)) {
            settings[key] = parsed[key];
          }
        }
      }
      var savedScript = window.localStorage.getItem(STORAGE_SCRIPT_KEY);
      if (savedScript !== null && savedScript !== undefined) {
        scriptText = savedScript;
      }
    } catch (e) {
      // Ignore storage errors in restricted environments
    }
  }

  // Safe localStorage Save
  function saveSettings() {
    try {
      window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function saveScript() {
    try {
      window.localStorage.setItem(STORAGE_SCRIPT_KEY, scriptText);
    } catch (e) {
      // Ignore storage errors
    }
  }

  // Apply Settings to DOM & Sync Controls
  function applySettings() {
    // Script text
    elScriptContent.textContent = scriptText;

    // Typography & Spacing
    elScriptContent.style.fontSize = settings.fontSize + 'px';
    elScriptContent.style.lineHeight = String(settings.lineHeight);
    elScriptContent.style.letterSpacing = settings.letterSpacing + 'px';
    elScriptContent.style.paddingLeft = settings.marginPercent + '%';
    elScriptContent.style.paddingRight = settings.marginPercent + '%';
    elScriptContent.style.textAlign = settings.textAlign;

    // Colors
    document.body.style.backgroundColor = settings.bgColor;
    elViewport.style.backgroundColor = settings.bgColor;
    elScriptContent.style.color = settings.textColor;

    // Mirror Transforms (Vendor Prefixed for Legacy iOS/IE)
    var sx = settings.mirrorH ? -1 : 1;
    var sy = settings.mirrorV ? -1 : 1;
    var transformVal = 'scale(' + sx + ', ' + sy + ')';
    elMirrorStage.style.webkitTransform = transformVal;
    elMirrorStage.style.msTransform = transformVal;
    elMirrorStage.style.transform = transformVal;

    // Adjust Eyeline position when vertically mirrored
    if (settings.mirrorV) {
      elEyeline.style.top = '62%';
    } else {
      elEyeline.style.top = '38%';
    }

    // Update Top Bar Active States & Readouts
    toggleClass(btnMirrorH, 'active', settings.mirrorH);
    toggleClass(btnMirrorV, 'active', settings.mirrorV);
    navSpeedVal.textContent = String(settings.speed);
    navSizeVal.textContent = String(settings.fontSize);
    navMarginVal.textContent = settings.marginPercent + '%';

    // Update Top Bar Alignment Icon
    iconAlignLeft.style.display = settings.textAlign === 'left' ? 'block' : 'none';
    iconAlignCenter.style.display = settings.textAlign === 'center' ? 'block' : 'none';
    iconAlignRight.style.display = settings.textAlign === 'right' ? 'block' : 'none';

    // Update Settings Modal UI
    updateToggleBtn('set-mirror-h', settings.mirrorH);
    updateToggleBtn('set-mirror-v', settings.mirrorV);
    updateToggleBtn('set-countdown', settings.countdown);

    document.getElementById('set-speed-val').textContent = String(settings.speed);
    document.getElementById('set-size-val').textContent = settings.fontSize + 'px';
    document.getElementById('set-line-val').textContent = settings.lineHeight.toFixed(1);
    document.getElementById('set-letter-val').textContent = settings.letterSpacing + 'px';
    document.getElementById('set-margin-val').textContent = settings.marginPercent + '%';

    toggleClass(document.getElementById('set-align-left'), 'active', settings.textAlign === 'left');
    toggleClass(document.getElementById('set-align-center'), 'active', settings.textAlign === 'center');
    toggleClass(document.getElementById('set-align-right'), 'active', settings.textAlign === 'right');

    document.getElementById('set-text-color').value = settings.textColor;
    document.getElementById('set-bg-color').value = settings.bgColor;
  }

  // Utility to add/remove class safely on legacy browsers
  function toggleClass(el, className, state) {
    if (!el) return;
    var classes = el.className ? el.className.split(/\s+/) : [];
    var idx = classes.indexOf(className);
    if (state && idx === -1) {
      classes.push(className);
    } else if (!state && idx !== -1) {
      classes.splice(idx, 1);
    }
    el.className = classes.join(' ');
  }

  function updateToggleBtn(id, state) {
    var btn = document.getElementById(id);
    if (!btn) return;
    btn.textContent = state ? 'ON' : 'OFF';
    toggleClass(btn, 'active', state);
  }

  // Reset Scroll Position (Handles both Normal Top-Down and Mirrored Bottom-Up)
  function resetPosition() {
    stopRolling();
    if (settings.mirrorV) {
      // When vertically mirrored, start of text is at the bottom of the scroll container
      var maxScroll = elViewport.scrollHeight - elViewport.clientHeight;
      if (maxScroll < 0) maxScroll = 0;
      elViewport.scrollTop = maxScroll;
      preciseScrollY = maxScroll;
    } else {
      elViewport.scrollTop = 0;
      preciseScrollY = 0;
    }
  }

  // Start Rolling (with optional 3-2-1 countdown)
  function startRolling() {
    if (isPlaying || isCountingDown) return;

    if (settings.countdown) {
      startCountdown();
    } else {
      beginScrollLoop();
    }
  }

  function startCountdown() {
    isCountingDown = true;
    var count = 3;
    elCountdown.textContent = String(count);
    toggleClass(elCountdown, 'visible', true);

    countdownTimer = window.setInterval(function () {
      count -= 1;
      if (count > 0) {
        elCountdown.textContent = String(count);
      } else {
        cancelCountdown();
        beginScrollLoop();
      }
    }, 1000);
  }

  function cancelCountdown() {
    if (countdownTimer) {
      window.clearInterval(countdownTimer);
      countdownTimer = null;
    }
    isCountingDown = false;
    toggleClass(elCountdown, 'visible', false);
  }

  function beginScrollLoop() {
    isPlaying = true;
    toggleClass(document.body, 'is-rolling', true);
    iconPlay.style.display = 'none';
    iconPause.style.display = 'block';
    btnPlay.title = 'Pause (Space)';

    preciseScrollY = elViewport.scrollTop;
    lastFrameTime = new Date().getTime();
    rafId = requestAnimFrame(scrollStep);
  }

  function stopRolling() {
    cancelCountdown();
    isPlaying = false;
    toggleClass(document.body, 'is-rolling', false);
    iconPlay.style.display = 'block';
    iconPause.style.display = 'none';
    btnPlay.title = 'Play (Space)';

    if (rafId) {
      cancelAnimFrame(rafId);
      rafId = null;
    }
  }

  function togglePlayPause() {
    if (isPlaying || isCountingDown) {
      stopRolling();
    } else {
      startRolling();
    }
  }

  // Main Animation Frame Loop
  function scrollStep() {
    if (!isPlaying) return;

    var now = new Date().getTime();
    var deltaMs = now - lastFrameTime;
    lastFrameTime = now;

    // Guard against huge jumps after tab switch
    if (deltaMs > 100) deltaMs = 16.67;

    // Pixels per second calculation (scaled smoothly with speed 1..20)
    var pxPerSecond = settings.speed * 18;
    var deltaPx = (pxPerSecond * deltaMs) / 1000;

    var maxScroll = elViewport.scrollHeight - elViewport.clientHeight;
    if (maxScroll < 0) maxScroll = 0;

    if (settings.mirrorV) {
      // Scroll from bottom up (scrollTop decreases toward 0)
      preciseScrollY -= deltaPx;
      if (preciseScrollY <= 0) {
        preciseScrollY = 0;
        elViewport.scrollTop = 0;
        stopRolling();
        return;
      }
      elViewport.scrollTop = preciseScrollY;
    } else {
      // Normal top-down scroll (scrollTop increases toward maxScroll)
      preciseScrollY += deltaPx;
      if (preciseScrollY >= maxScroll) {
        preciseScrollY = maxScroll;
        elViewport.scrollTop = maxScroll;
        stopRolling();
        return;
      }
      elViewport.scrollTop = preciseScrollY;
    }

    rafId = requestAnimFrame(scrollStep);
  }

  // Sync manual touch/wheel scroll while paused or rolling
  elViewport.addEventListener('scroll', function () {
    if (!isPlaying) {
      preciseScrollY = elViewport.scrollTop;
    }
  }, false);

  // Value Steppers with Clamping
  function changeSpeed(delta) {
    var next = settings.speed + delta;
    if (next < 1) next = 1;
    if (next > 20) next = 20;
    settings.speed = next;
    applySettings();
    saveSettings();
  }

  function changeFontSize(delta) {
    var next = settings.fontSize + delta;
    if (next < 20) next = 20;
    if (next > 140) next = 140;
    settings.fontSize = next;
    applySettings();
    saveSettings();
  }

  function changeLineHeight(delta) {
    var next = Math.round((settings.lineHeight + delta) * 10) / 10;
    if (next < 1.0) next = 1.0;
    if (next > 2.5) next = 2.5;
    settings.lineHeight = next;
    applySettings();
    saveSettings();
  }

  function changeLetterSpacing(delta) {
    var next = settings.letterSpacing + delta;
    if (next < -2) next = -2;
    if (next > 12) next = 12;
    settings.letterSpacing = next;
    applySettings();
    saveSettings();
  }

  function changeMargin(delta) {
    var next = settings.marginPercent + delta;
    if (next < 0) next = 0;
    if (next > 35) next = 35;
    settings.marginPercent = next;
    applySettings();
    saveSettings();
  }

  function toggleMirrorH() {
    settings.mirrorH = !settings.mirrorH;
    applySettings();
    saveSettings();
  }

  function toggleMirrorV() {
    var wasPlaying = isPlaying;
    if (wasPlaying) stopRolling();
    settings.mirrorV = !settings.mirrorV;
    applySettings();
    saveSettings();
    // Reposition to appropriate starting edge when toggling vertical mirror
    resetPosition();
  }

  function setAlignment(align) {
    settings.textAlign = align;
    applySettings();
    saveSettings();
  }

  function cycleAlignment() {
    if (settings.textAlign === 'left') {
      setAlignment('center');
    } else if (settings.textAlign === 'center') {
      setAlignment('right');
    } else {
      setAlignment('left');
    }
  }

  // Bind Navigation Bar Events
  btnPlay.addEventListener('click', togglePlayPause, false);
  btnReset.addEventListener('click', resetPosition, false);
  btnMirrorH.addEventListener('click', toggleMirrorH, false);
  btnMirrorV.addEventListener('click', toggleMirrorV, false);
  btnSpeedDown.addEventListener('click', function () { changeSpeed(-1); }, false);
  btnSpeedUp.addEventListener('click', function () { changeSpeed(1); }, false);

  btnSizeDown.addEventListener('click', function () { changeFontSize(-4); }, false);
  btnSizeUp.addEventListener('click', function () { changeFontSize(4); }, false);
  btnMarginDown.addEventListener('click', function () { changeMargin(-2); }, false);
  btnMarginUp.addEventListener('click', function () { changeMargin(2); }, false);
  btnAlignCycle.addEventListener('click', cycleAlignment, false);

  // Allow tapping countdown overlay to cancel
  elCountdown.addEventListener('click', function () {
    stopRolling();
  }, false);

  // Edit Modal Handlers
  btnEdit.addEventListener('click', function () {
    stopRolling();
    scriptTextarea.value = scriptText;
    toggleClass(modalEdit, 'visible', true);
    window.setTimeout(function () {
      scriptTextarea.focus();
    }, 50);
  }, false);

  btnEditCancel.addEventListener('click', function () {
    toggleClass(modalEdit, 'visible', false);
  }, false);

  btnEditSave.addEventListener('click', function () {
    scriptText = scriptTextarea.value;
    saveScript();
    applySettings();
    toggleClass(modalEdit, 'visible', false);
    resetPosition();
  }, false);

  // Settings Modal Handlers
  btnSettings.addEventListener('click', function () {
    stopRolling();
    toggleClass(modalSettings, 'visible', true);
  }, false);

  btnSettingsDone.addEventListener('click', function () {
    toggleClass(modalSettings, 'visible', false);
  }, false);

  document.getElementById('set-mirror-h').addEventListener('click', toggleMirrorH, false);
  document.getElementById('set-mirror-v').addEventListener('click', toggleMirrorV, false);

  document.getElementById('set-speed-down').addEventListener('click', function () { changeSpeed(-1); }, false);
  document.getElementById('set-speed-up').addEventListener('click', function () { changeSpeed(1); }, false);

  document.getElementById('set-size-down').addEventListener('click', function () { changeFontSize(-4); }, false);
  document.getElementById('set-size-up').addEventListener('click', function () { changeFontSize(4); }, false);

  document.getElementById('set-line-down').addEventListener('click', function () { changeLineHeight(-0.1); }, false);
  document.getElementById('set-line-up').addEventListener('click', function () { changeLineHeight(0.1); }, false);

  document.getElementById('set-letter-down').addEventListener('click', function () { changeLetterSpacing(-1); }, false);
  document.getElementById('set-letter-up').addEventListener('click', function () { changeLetterSpacing(1); }, false);

  document.getElementById('set-margin-down').addEventListener('click', function () { changeMargin(-2); }, false);
  document.getElementById('set-margin-up').addEventListener('click', function () { changeMargin(2); }, false);

  document.getElementById('set-align-left').addEventListener('click', function () { setAlignment('left'); }, false);
  document.getElementById('set-align-center').addEventListener('click', function () { setAlignment('center'); }, false);
  document.getElementById('set-align-right').addEventListener('click', function () { setAlignment('right'); }, false);

  document.getElementById('set-countdown').addEventListener('click', function () {
    settings.countdown = !settings.countdown;
    applySettings();
    saveSettings();
  }, false);

  // Color Swatches & Pickers
  var swatches = document.querySelectorAll('.color-swatch');
  var i;
  for (i = 0; i < swatches.length; i++) {
    (function (swatch) {
      swatch.addEventListener('click', function () {
        var target = swatch.getAttribute('data-target');
        var color = swatch.getAttribute('data-color');
        settings[target] = color;
        applySettings();
        saveSettings();
      }, false);
    })(swatches[i]);
  }

  document.getElementById('set-text-color').addEventListener('change', function (e) {
    settings.textColor = e.target.value;
    applySettings();
    saveSettings();
  }, false);

  document.getElementById('set-bg-color').addEventListener('change', function (e) {
    settings.bgColor = e.target.value;
    applySettings();
    saveSettings();
  }, false);

  // Reset All Settings
  document.getElementById('btn-reset-all').addEventListener('click', function () {
    settings = cloneDefaults();
    applySettings();
    saveSettings();
    resetPosition();
  }, false);

  // Keyboard Shortcuts (Ignored when typing inside Edit Textarea)
  document.addEventListener('keydown', function (e) {
    var editOpen = modalEdit.className.indexOf('visible') !== -1;
    var settingsOpen = modalSettings.className.indexOf('visible') !== -1;

    if (editOpen) {
      if (e.keyCode === 27) { // Escape closes Edit modal
        toggleClass(modalEdit, 'visible', false);
      }
      return;
    }

    if (settingsOpen) {
      if (e.keyCode === 27) { // Escape closes Settings modal
        toggleClass(modalSettings, 'visible', false);
      }
      return;
    }

    // Spacebar (32): Play / Pause
    if (e.keyCode === 32) {
      e.preventDefault();
      togglePlayPause();
    }
    // Up Arrow (38): Speed Up
    else if (e.keyCode === 38) {
      e.preventDefault();
      changeSpeed(1);
    }
    // Down Arrow (40): Speed Down
    else if (e.keyCode === 40) {
      e.preventDefault();
      changeSpeed(-1);
    }
    // R key (82): Reset Position
    else if (e.keyCode === 82) {
      e.preventDefault();
      resetPosition();
    }
  }, false);

  // Initialize Application on Load
  window.onload = function () {
    loadState();
    applySettings();
    resetPosition();
  };
})();