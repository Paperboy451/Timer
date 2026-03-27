// ============================================
// Timer - Timer App mit akustischem Signal
// ============================================

(function () {
  'use strict';

  // --- Audio Engine (Web Audio API) ---
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this._alarmNodes = null;
      this._alarmInterval = null;
    }

    init() {
      if (this.ctx) return;
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }

    // Kurzer Tick-Ton (jede Sekunde)
    playTick() {
      if (!this.enabled || !this.ctx) return;
      this._resumeIfNeeded();

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now); // A5

      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.08);
    }

    // Warnton (letzte 10 Sekunden) - etwas hoeher und lauter
    playWarningTick() {
      if (!this.enabled || !this.ctx) return;
      this._resumeIfNeeded();

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1100, now);

      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.1);
    }

    // Dauerhafter Wecker-Alarm - spielt bis stopAlarm() aufgerufen wird
    startAlarm() {
      if (!this.ctx) return;
      this._resumeIfNeeded();
      this.stopAlarm(); // Vorherigen Alarm aufräumen

      const playChord = () => {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const nodes = [];

        // Aufsteigender Dreiklang C5-E5-G5, dann absteigend
        const pattern = [523.25, 659.25, 783.99, 659.25];
        const durations = [0, 0.2, 0.4, 0.6];

        pattern.forEach((freq, i) => {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + durations[i]);

          gain.gain.setValueAtTime(0, now);
          gain.gain.linearRampToValueAtTime(0.3, now + durations[i]);
          gain.gain.setValueAtTime(0.3, now + durations[i] + 0.15);
          gain.gain.exponentialRampToValueAtTime(0.001, now + durations[i] + 0.35);

          osc.connect(gain);
          gain.connect(this.ctx.destination);

          osc.start(now + durations[i]);
          osc.stop(now + durations[i] + 0.4);

          nodes.push({ osc, gain });
        });

        return nodes;
      };

      // Sofort abspielen
      playChord();
      // Dann alle 1.2 Sekunden wiederholen
      this._alarmInterval = setInterval(() => {
        playChord();
      }, 1200);
    }

    stopAlarm() {
      if (this._alarmInterval) {
        clearInterval(this._alarmInterval);
        this._alarmInterval = null;
      }
    }

    isAlarmPlaying() {
      return this._alarmInterval !== null;
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    _resumeIfNeeded() {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }
  }

  // --- Timer Logic ---
  class Timer {
    constructor() {
      this.totalSeconds = 300; // 5 Minuten default
      this.remainingSeconds = 300;
      this.isRunning = false;
      this.isPaused = false;
      this.intervalId = null;
      this.onTick = null;
      this.onWarningTick = null;
      this.onEnd = null;
      this.onUpdate = null;
      this._startTime = null;
      this._elapsed = 0;
    }

    setTime(seconds) {
      if (this.isRunning) return;
      this.totalSeconds = Math.max(1, seconds);
      this.remainingSeconds = this.totalSeconds;
      if (this.onUpdate) this.onUpdate();
    }

    start() {
      if (this.isRunning && !this.isPaused) return;

      this.isRunning = true;
      this.isPaused = false;

      if (!this._startTime) {
        this._elapsed = 0;
        this._startTime = performance.now();
      } else {
        this._startTime = performance.now() - this._elapsed;
      }

      this._runLoop();
    }

    pause() {
      if (!this.isRunning || this.isPaused) return;
      this.isPaused = true;
      this.isRunning = false;
      this._elapsed = performance.now() - this._startTime;
      clearInterval(this.intervalId);
      this.intervalId = null;
      if (this.onUpdate) this.onUpdate();
    }

    reset() {
      this.isRunning = false;
      this.isPaused = false;
      this._startTime = null;
      this._elapsed = 0;
      clearInterval(this.intervalId);
      this.intervalId = null;
      this.remainingSeconds = this.totalSeconds;
      if (this.onUpdate) this.onUpdate();
    }

    // Zum Vorspulen: verbleibende Sekunden direkt setzen
    seekTo(remainingSeconds) {
      remainingSeconds = Math.max(0, Math.min(this.totalSeconds, Math.round(remainingSeconds)));
      this.remainingSeconds = remainingSeconds;

      if (this.isRunning) {
        // Elapsed-Zeit anpassen, damit der Timer korrekt weiterlaeuft
        const newElapsed = (this.totalSeconds - remainingSeconds) * 1000;
        this._elapsed = newElapsed;
        this._startTime = performance.now() - newElapsed;
      } else if (this.isPaused) {
        this._elapsed = (this.totalSeconds - remainingSeconds) * 1000;
      }

      if (remainingSeconds <= 0) {
        this.isRunning = false;
        clearInterval(this.intervalId);
        this.intervalId = null;
        this._startTime = null;
        this._elapsed = 0;
        if (this.onEnd) this.onEnd();
      }

      if (this.onUpdate) this.onUpdate();
    }

    _runLoop() {
      if (this.intervalId) clearInterval(this.intervalId);

      let lastTickedSecond = this.remainingSeconds;

      this.intervalId = setInterval(() => {
        this._elapsed = performance.now() - this._startTime;
        const elapsedSeconds = Math.floor(this._elapsed / 1000);
        this.remainingSeconds = Math.max(0, this.totalSeconds - elapsedSeconds);

        if (this.remainingSeconds !== lastTickedSecond) {
          lastTickedSecond = this.remainingSeconds;

          if (this.remainingSeconds <= 0) {
            this.isRunning = false;
            clearInterval(this.intervalId);
            this.intervalId = null;
            this._startTime = null;
            this._elapsed = 0;
            if (this.onEnd) this.onEnd();
          } else if (this.remainingSeconds <= 10) {
            if (this.onWarningTick) this.onWarningTick();
          } else {
            if (this.onTick) this.onTick();
          }
        }

        if (this.onUpdate) this.onUpdate();
      }, 50);
    }

    getProgress() {
      if (this.totalSeconds === 0) return 0;
      return 1 - (this.remainingSeconds / this.totalSeconds);
    }

    getFormattedTime() {
      const mins = Math.floor(this.remainingSeconds / 60);
      const secs = this.remainingSeconds % 60;
      return {
        minutes: String(mins).padStart(2, '0'),
        seconds: String(secs).padStart(2, '0')
      };
    }
  }

  // --- App Controller ---
  class App {
    constructor() {
      this.audio = new AudioEngine();
      this.timer = new Timer();
      this._isUserDragging = false;

      this.els = {
        timerDisplay: document.getElementById('timerDisplay'),
        minutes: document.getElementById('minutes'),
        seconds: document.getElementById('seconds'),
        inputSection: document.getElementById('inputSection'),
        inputMinutes: document.getElementById('inputMinutes'),
        inputSeconds: document.getElementById('inputSeconds'),
        sliderContainer: document.getElementById('sliderContainer'),
        progressSlider: document.getElementById('progressSlider'),
        btnStart: document.getElementById('btnStart'),
        btnPause: document.getElementById('btnPause'),
        btnReset: document.getElementById('btnReset'),
        btnAlarm: document.getElementById('btnAlarm'),
        btnSound: document.getElementById('btnSound'),
        soundOn: document.getElementById('soundOn'),
        soundOff: document.getElementById('soundOff'),
        presetBtns: document.querySelectorAll('.preset-btn')
      };

      this._bindEvents();
      this._bindTimerCallbacks();
      this._updateDisplay();
    }

    _bindEvents() {
      // Start
      this.els.btnStart.addEventListener('click', () => {
        this.audio.init();
        this._startTimer();
      });

      // Pause
      this.els.btnPause.addEventListener('click', () => {
        this.timer.pause();
        this._showControls('paused');
      });

      // Reset
      this.els.btnReset.addEventListener('click', () => {
        this.audio.stopAlarm();
        this.timer.reset();
        this._showControls('idle');
      });

      // Alarm Aus
      this.els.btnAlarm.addEventListener('click', () => {
        this.audio.stopAlarm();
        this.timer.reset();
        this._showControls('idle');
      });

      // Sound Toggle
      this.els.btnSound.addEventListener('click', () => {
        const enabled = this.audio.toggle();
        this.els.soundOn.classList.toggle('hidden', !enabled);
        this.els.soundOff.classList.toggle('hidden', enabled);
      });

      // Preset Buttons
      this.els.presetBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const time = parseInt(btn.dataset.time);
          this._setPreset(time, btn);
        });
      });

      // Input-Felder
      this.els.inputMinutes.addEventListener('change', () => this._updateTimeFromInput());
      this.els.inputSeconds.addEventListener('change', () => this._updateTimeFromInput());
      this.els.inputMinutes.addEventListener('wheel', e => e.preventDefault());
      this.els.inputSeconds.addEventListener('wheel', e => e.preventDefault());

      // --- Slider Events ---
      // Der Slider zeigt den verbleibenden Anteil (100 = Start, 0 = Ende)
      this.els.progressSlider.addEventListener('input', () => {
        this._isUserDragging = true;
        const sliderVal = parseFloat(this.els.progressSlider.value);
        const remaining = Math.round((sliderVal / 100) * this.timer.totalSeconds);
        // Live-Vorschau der Zeit beim Ziehen
        const mins = Math.floor(remaining / 60);
        const secs = remaining % 60;
        this.els.minutes.textContent = String(mins).padStart(2, '0');
        this.els.seconds.textContent = String(secs).padStart(2, '0');
      });

      this.els.progressSlider.addEventListener('change', () => {
        const sliderVal = parseFloat(this.els.progressSlider.value);
        const remaining = Math.round((sliderVal / 100) * this.timer.totalSeconds);
        this.timer.seekTo(remaining);
        this._isUserDragging = false;
      });

      // Wake Lock
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.timer.isRunning) {
          this._requestWakeLock();
        }
      });
    }

    _bindTimerCallbacks() {
      this.timer.onTick = () => this.audio.playTick();
      this.timer.onWarningTick = () => this.audio.playWarningTick();
      this.timer.onEnd = () => {
        this.audio.startAlarm();
        this._showControls('finished');
        this._releaseWakeLock();
      };
      this.timer.onUpdate = () => this._updateDisplay();
    }

    _startTimer() {
      if (!this.timer.isRunning && !this.timer.isPaused) {
        this._updateTimeFromInput();
      }
      this.timer.start();
      this._showControls('running');
      this._requestWakeLock();
    }

    _setPreset(totalSeconds, activeBtn) {
      if (this.timer.isRunning) return;

      this.els.presetBtns.forEach(b => b.classList.remove('active'));
      activeBtn.classList.add('active');

      const mins = Math.floor(totalSeconds / 60);
      const secs = totalSeconds % 60;
      this.els.inputMinutes.value = mins;
      this.els.inputSeconds.value = secs;

      this.timer.setTime(totalSeconds);
    }

    _updateTimeFromInput() {
      const mins = Math.max(0, parseInt(this.els.inputMinutes.value) || 0);
      const secs = Math.max(0, Math.min(59, parseInt(this.els.inputSeconds.value) || 0));

      this.els.inputMinutes.value = mins;
      this.els.inputSeconds.value = secs;

      const total = mins * 60 + secs;
      if (total > 0) {
        this.timer.setTime(total);
      }

      this.els.presetBtns.forEach(btn => {
        btn.classList.toggle('active', parseInt(btn.dataset.time) === total);
      });
    }

    _updateDisplay() {
      // Slider nicht updaten waehrend der User ihn zieht
      if (!this._isUserDragging) {
        const time = this.timer.getFormattedTime();
        this.els.minutes.textContent = time.minutes;
        this.els.seconds.textContent = time.seconds;

        // Slider-Position aktualisieren (100 = volle Zeit, 0 = abgelaufen)
        const remaining = (this.timer.remainingSeconds / this.timer.totalSeconds) * 100;
        this.els.progressSlider.value = remaining;
      }

      // Slider-Styling
      const slider = this.els.progressSlider;
      slider.classList.remove('warning', 'finished');

      // Timer-Display-Styling
      this.els.timerDisplay.classList.remove('running', 'warning', 'finished');

      if (this.timer.isRunning) {
        if (this.timer.remainingSeconds <= 10) {
          this.els.timerDisplay.classList.add('warning');
          slider.classList.add('warning');
        } else {
          this.els.timerDisplay.classList.add('running');
        }
      } else if (this.timer.remainingSeconds === 0 && this.timer.totalSeconds > 0) {
        this.els.timerDisplay.classList.add('finished');
        slider.classList.add('finished');
      }

      // Slider-Hintergrund als Fortschrittsanzeige (CSS-Gradient)
      const pct = parseFloat(this.els.progressSlider.value);
      let color = 'var(--success)';
      if (this.timer.remainingSeconds <= 10 && (this.timer.isRunning || this.timer.remainingSeconds === 0)) {
        color = this.timer.remainingSeconds === 0 ? 'var(--accent)' : 'var(--warning)';
      }
      slider.style.background = `linear-gradient(to right, ${color} 0%, ${color} ${pct}%, var(--bg-secondary) ${pct}%, var(--bg-secondary) 100%)`;
    }

    _showControls(state) {
      const { btnStart, btnPause, btnReset, btnAlarm, inputSection, sliderContainer } = this.els;

      switch (state) {
        case 'idle':
          btnStart.classList.remove('hidden');
          btnStart.textContent = 'Start';
          btnPause.classList.add('hidden');
          btnReset.classList.add('hidden');
          btnAlarm.classList.add('hidden');
          inputSection.classList.remove('collapsed');
          sliderContainer.classList.remove('active');
          break;
        case 'running':
          btnStart.classList.add('hidden');
          btnPause.classList.remove('hidden');
          btnReset.classList.remove('hidden');
          btnAlarm.classList.add('hidden');
          inputSection.classList.add('collapsed');
          sliderContainer.classList.add('active');
          break;
        case 'paused':
          btnStart.classList.remove('hidden');
          btnStart.textContent = 'Weiter';
          btnPause.classList.add('hidden');
          btnReset.classList.remove('hidden');
          btnAlarm.classList.add('hidden');
          inputSection.classList.add('collapsed');
          sliderContainer.classList.add('active');
          break;
        case 'finished':
          btnStart.classList.add('hidden');
          btnPause.classList.add('hidden');
          btnReset.classList.add('hidden');
          btnAlarm.classList.remove('hidden');
          inputSection.classList.add('collapsed');
          sliderContainer.classList.add('active');
          break;
      }
    }

    async _requestWakeLock() {
      if ('wakeLock' in navigator) {
        try {
          this._wakeLock = await navigator.wakeLock.request('screen');
        } catch (err) {
          // Wake Lock fehlgeschlagen
        }
      }
    }

    _releaseWakeLock() {
      if (this._wakeLock) {
        this._wakeLock.release();
        this._wakeLock = null;
      }
    }
  }

  // --- PWA Install Prompt ---
  let deferredPrompt;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;

    const banner = document.createElement('div');
    banner.className = 'install-prompt';
    banner.innerHTML = `
      <span>Als App installieren?</span>
      <button class="install-yes">Ja</button>
      <button class="install-no">Nein</button>
    `;

    banner.querySelector('.install-yes').addEventListener('click', async () => {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      banner.remove();
    });

    banner.querySelector('.install-no').addEventListener('click', () => {
      banner.remove();
    });

    document.body.appendChild(banner);
  });

  // --- Service Worker Registration ---
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  // --- Init ---
  window.addEventListener('DOMContentLoaded', () => {
    new App();
  });
})();
