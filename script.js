/**
 * Custom Audio Player — behavior
 * Handles playlist, transport, seek, volume, keyboard shortcuts, and ARIA updates.
 */

(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Playlist: demo MP3s from FileSamples.com + MDN (no SoundHelix).
  // Covers: Picsum placeholders. Swap src/cover for your own files in production.
  // ---------------------------------------------------------------------------
  const TRACKS = [
    {
      title: "Sample clip A",
      artist: "FileSamples demo",
      src: "https://filesamples.com/samples/audio/mp3/sample1.mp3",
      cover: "https://picsum.photos/seed/neonpulse/480/480",
    },
    {
      title: "Sample clip B",
      artist: "FileSamples demo",
      src: "https://filesamples.com/samples/audio/mp3/sample2.mp3",
      cover: "https://picsum.photos/seed/midckt/480/480",
    },
    {
      title: "Sample clip C",
      artist: "FileSamples demo",
      src: "https://filesamples.com/samples/audio/mp3/sample3.mp3",
      cover: "https://picsum.photos/seed/glasswv/480/480",
    },
    {
      title: "Sample clip D",
      artist: "FileSamples demo",
      src: "https://filesamples.com/samples/audio/mp3/sample4.mp3",
      cover: "https://picsum.photos/seed/urbanecho/480/480",
    },
    {
      title: "Viper (MDN demo)",
      artist: "MDN Learning Area",
      src: "https://mdn.github.io/learning-area/html/multimedia-and-embedding/video-and-audio-content/viper.mp3",
      cover: "https://picsum.photos/seed/softstat/480/480",
    },
  ];

  // ---------------------------------------------------------------------------
  // DOM references
  // ---------------------------------------------------------------------------
  const audio = document.getElementById("audio-el");
  const albumArt = document.getElementById("album-art");
  const trackTitleEl = document.getElementById("track-title");
  const trackArtistEl = document.getElementById("track-artist");
  const durationLabelEl = document.getElementById("duration-label");
  const trackMeta = document.getElementById("track-meta");
  const currentTimeEl = document.getElementById("current-time");
  const totalTimeEl = document.getElementById("total-time");
  const seekSlider = document.getElementById("seek-slider");
  const progressFill = document.getElementById("progress-fill");
  const btnPlay = document.getElementById("btn-play");
  const iconPlay = document.getElementById("icon-play");
  const iconPause = document.getElementById("icon-pause");
  const btnPrev = document.getElementById("btn-prev");
  const btnNext = document.getElementById("btn-next");
  const btnMute = document.getElementById("btn-mute");
  const iconVolHigh = document.getElementById("icon-vol-high");
  const iconVolMuted = document.getElementById("icon-vol-muted");
  const volumeSlider = document.getElementById("volume-slider");
  const volumeValueEl = document.getElementById("volume-value");
  const eqBars = document.getElementById("eq-bars");
  const playlistEl = document.getElementById("playlist");

  /** @type {number} Index in TRACKS for the loaded clip */
  let currentIndex = 0;

  /** @type {number|null} Volume before mute; used to restore */
  let volumeBeforeMute = parseFloat(volumeSlider.value, 10) || 0.85;

  /** @type {boolean} True while the user drags the seek slider */
  let isSeeking = false;

  // ---------------------------------------------------------------------------
  // Time helpers: format seconds as m:ss for display and assistive text
  // ---------------------------------------------------------------------------
  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
      return "0:00";
    }
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  }

  function updateSeekAria() {
    const cur = audio.currentTime || 0;
    const dur = audio.duration || 0;
    const pct = dur > 0 ? (cur / dur) * 100 : 0;
    seekSlider.setAttribute("aria-valuenow", String(Math.round(pct * 10) / 10));
    seekSlider.setAttribute(
      "aria-valuetext",
      `${formatTime(cur)} of ${formatTime(dur)}`
    );
  }

  // ---------------------------------------------------------------------------
  // UI: play / pause state and equalizer
  // ---------------------------------------------------------------------------
  function setPlayingUi(playing) {
    if (playing) {
      iconPlay.classList.add("icon--hidden");
      iconPause.classList.remove("icon--hidden");
      btnPlay.setAttribute("aria-label", "Pause");
      btnPlay.setAttribute("aria-pressed", "true");
      eqBars.classList.add("eq--playing");
    } else {
      iconPlay.classList.remove("icon--hidden");
      iconPause.classList.add("icon--hidden");
      btnPlay.setAttribute("aria-label", "Play");
      btnPlay.setAttribute("aria-pressed", "false");
      eqBars.classList.remove("eq--playing");
    }
  }

  function updateMuteUi() {
    const muted = audio.muted || parseFloat(volumeSlider.value, 10) === 0;
    btnMute.setAttribute("aria-pressed", muted ? "true" : "false");
    btnMute.setAttribute("aria-label", muted ? "Unmute" : "Mute");
    if (muted) {
      iconVolHigh.classList.add("icon--hidden");
      iconVolMuted.classList.remove("icon--hidden");
    } else {
      iconVolHigh.classList.remove("icon--hidden");
      iconVolMuted.classList.add("icon--hidden");
    }
  }

  function updateVolumeLabel() {
    const v = audio.muted ? 0 : parseFloat(volumeSlider.value, 10);
    const pct = Math.round(v * 100);
    volumeValueEl.textContent = `${pct}%`;
  }

  // ---------------------------------------------------------------------------
  // Progress bar: reflects currentTime; slider drives seeking
  // ---------------------------------------------------------------------------
  function syncProgressFromAudio() {
    const dur = audio.duration;
    if (!Number.isFinite(dur) || dur <= 0) {
      seekSlider.value = "0";
      progressFill.style.width = "0%";
      totalTimeEl.textContent = "0:00";
      durationLabelEl.textContent = "0:00";
      return;
    }
    if (!isSeeking) {
      const pct = (audio.currentTime / dur) * 100;
      seekSlider.value = String(pct);
      progressFill.style.width = `${pct}%`;
    }
    currentTimeEl.textContent = formatTime(audio.currentTime);
    totalTimeEl.textContent = formatTime(dur);
    durationLabelEl.textContent = formatTime(dur);
    updateSeekAria();
  }

  // ---------------------------------------------------------------------------
  // Track load: smooth metadata transition, then optional autoplay
  // ---------------------------------------------------------------------------
  function applyTrackDom(track) {
    trackTitleEl.textContent = track.title;
    trackArtistEl.textContent = track.artist;
    albumArt.src = track.cover;
    albumArt.alt = `Album art for ${track.title} by ${track.artist}`;
    audio.src = track.src;
  }

  /**
   * Loads a track by index. Optional fade on metadata when switching tracks.
   * @param {number} index — position in TRACKS
   * @param {object} [opts]
   * @param {boolean} [opts.autoplay] — start playback after load
   * @param {boolean} [opts.immediate] — skip fade (used for first paint)
   */
  function loadTrack(index, opts) {
    const options = opts || {};
    const autoplay = !!options.autoplay;
    const immediate = !!options.immediate;
    const len = TRACKS.length;
    const nextIndex = ((index % len) + len) % len;
    currentIndex = nextIndex;
    const track = TRACKS[currentIndex];

    function finishLoad() {
      applyTrackDom(track);
      highlightPlaylistRow(currentIndex);
      audio.load();
      trackMeta.classList.remove("is-updating");
      trackMeta.classList.remove("track-meta--enter");
      void trackMeta.offsetWidth;
      trackMeta.classList.add("track-meta--enter");
      if (autoplay) {
        const playAttempt = audio.play();
        if (playAttempt && typeof playAttempt.catch === "function") {
          playAttempt.catch(function () {
            setPlayingUi(false);
          });
        }
      } else {
        setPlayingUi(false);
      }
    }

    if (immediate) {
      finishLoad();
      return;
    }

    trackMeta.classList.add("is-updating");
    window.setTimeout(finishLoad, 220);
  }

  function highlightPlaylistRow(activeIndex) {
    const buttons = playlistEl.querySelectorAll(".playlist__btn");
    buttons.forEach(function (btn, i) {
      const isActive = i === activeIndex;
      btn.classList.toggle("playlist__btn--active", isActive);
      if (isActive) {
        btn.setAttribute("aria-current", "true");
      } else {
        btn.removeAttribute("aria-current");
      }
    });
  }

  /**
   * Fetches duration for each playlist row without playing audio.
   * Uses short-lived Audio elements with preload="metadata" so times appear on first paint.
   */
  function preloadPlaylistDurations() {
    TRACKS.forEach(function (track, i) {
      const durSpan = playlistEl.querySelector(
        `.playlist__duration[data-index="${i}"]`
      );
      if (!durSpan) {
        return;
      }

      const probe = new Audio();
      probe.preload = "metadata";
      let finished = false;

      function finish() {
        if (finished) {
          return;
        }
        finished = true;
        probe.removeEventListener("loadedmetadata", onMeta);
        probe.removeEventListener("durationchange", onDurationChange);
        probe.removeEventListener("error", onError);
        probe.removeAttribute("src");
        probe.load();
      }

      function applyIfReady() {
        const d = probe.duration;
        if (Number.isFinite(d) && d > 0 && !Number.isNaN(d)) {
          durSpan.textContent = formatTime(d);
          finish();
        }
      }

      function onMeta() {
        applyIfReady();
      }

      function onDurationChange() {
        applyIfReady();
      }

      function onError() {
        finish();
      }

      probe.addEventListener("loadedmetadata", onMeta);
      probe.addEventListener("durationchange", onDurationChange);
      probe.addEventListener("error", onError);

      probe.src = track.src;
      probe.load();
    });
  }

  // ---------------------------------------------------------------------------
  // Build playlist markup from TRACKS (keeps HTML lean and data in one place)
  // ---------------------------------------------------------------------------
  function buildPlaylist() {
    TRACKS.forEach(function (track, i) {
      const li = document.createElement("li");
      li.className = "playlist__item";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "playlist__btn";
      btn.setAttribute("aria-label", `Play ${track.title} by ${track.artist}`);

      const img = document.createElement("img");
      img.className = "playlist__thumb";
      img.src = track.cover;
      img.alt = "";
      img.width = 52;
      img.height = 52;
      img.loading = "lazy";

      const info = document.createElement("div");
      info.className = "playlist__info";
      const h3 = document.createElement("p");
      h3.className = "playlist__title";
      h3.textContent = track.title;
      const p = document.createElement("p");
      p.className = "playlist__artist";
      p.textContent = track.artist;
      info.appendChild(h3);
      info.appendChild(p);

      const durSpan = document.createElement("span");
      durSpan.className = "playlist__duration";
      durSpan.textContent = "—:—";
      durSpan.dataset.index = String(i);

      btn.appendChild(img);
      btn.appendChild(info);
      btn.appendChild(durSpan);

      btn.addEventListener("click", function () {
        loadTrack(i, { autoplay: true });
      });

      li.appendChild(btn);
      playlistEl.appendChild(li);
    });
  }

  // ---------------------------------------------------------------------------
  // Event wiring: audio element and controls
  // ---------------------------------------------------------------------------
  function onLoadedMetadata() {
    syncProgressFromAudio();
    const durSpan = playlistEl.querySelector(
      `.playlist__duration[data-index="${currentIndex}"]`
    );
    if (durSpan && Number.isFinite(audio.duration)) {
      durSpan.textContent = formatTime(audio.duration);
    }
  }

  function togglePlay() {
    if (audio.paused) {
      const p = audio.play();
      if (p && typeof p.catch === "function") {
        p.catch(function () {
          setPlayingUi(false);
        });
      }
    } else {
      audio.pause();
    }
  }

  btnPlay.addEventListener("click", togglePlay);

  btnPrev.addEventListener("click", function () {
    loadTrack(currentIndex - 1, { autoplay: true });
  });

  btnNext.addEventListener("click", function () {
    loadTrack(currentIndex + 1, { autoplay: true });
  });

  audio.addEventListener("play", function () {
    setPlayingUi(true);
  });

  audio.addEventListener("pause", function () {
    setPlayingUi(false);
  });

  audio.addEventListener("timeupdate", function () {
    syncProgressFromAudio();
  });

  audio.addEventListener("loadedmetadata", onLoadedMetadata);

  audio.addEventListener("ended", function () {
    loadTrack(currentIndex + 1, { autoplay: true });
  });

  // Seek: range input is percentage; avoid fighting the user while dragging
  seekSlider.addEventListener("input", function () {
    isSeeking = true;
    const pct = parseFloat(seekSlider.value, 10);
    progressFill.style.width = `${pct}%`;
    const dur = audio.duration;
    if (Number.isFinite(dur) && dur > 0) {
      const t = (pct / 100) * dur;
      currentTimeEl.textContent = formatTime(t);
      updateSeekAria();
    }
  });

  seekSlider.addEventListener("change", function () {
    const dur = audio.duration;
    if (Number.isFinite(dur) && dur > 0) {
      const pct = parseFloat(seekSlider.value, 10);
      audio.currentTime = (pct / 100) * dur;
    }
    isSeeking = false;
    syncProgressFromAudio();
  });

  // Volume
  volumeSlider.addEventListener("input", function () {
    const v = parseFloat(volumeSlider.value, 10);
    audio.volume = v;
    if (v > 0) {
      audio.muted = false;
    }
    volumeBeforeMute = v;
    updateMuteUi();
    updateVolumeLabel();
  });

  btnMute.addEventListener("click", function () {
    if (audio.muted) {
      audio.muted = false;
      volumeSlider.value = String(volumeBeforeMute > 0 ? volumeBeforeMute : 0.5);
      audio.volume = parseFloat(volumeSlider.value, 10);
    } else {
      volumeBeforeMute = parseFloat(volumeSlider.value, 10) || volumeBeforeMute;
      audio.muted = true;
    }
    updateMuteUi();
    updateVolumeLabel();
  });

  // ---------------------------------------------------------------------------
  // Keyboard: Space, arrows, M — scoped so we do not steal global focus
  // ---------------------------------------------------------------------------
  document.addEventListener("keydown", function (e) {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      togglePlay();
    } else if (e.code === "ArrowRight") {
      e.preventDefault();
      const dur = audio.duration;
      if (Number.isFinite(dur)) {
        audio.currentTime = Math.min(dur, audio.currentTime + 5);
      }
    } else if (e.code === "ArrowLeft") {
      e.preventDefault();
      audio.currentTime = Math.max(0, audio.currentTime - 5);
    } else if (e.code === "ArrowUp") {
      e.preventDefault();
      audio.volume = Math.min(1, audio.volume + 0.05);
      volumeSlider.value = String(audio.volume);
      audio.muted = false;
      updateMuteUi();
      updateVolumeLabel();
    } else if (e.code === "ArrowDown") {
      e.preventDefault();
      audio.volume = Math.max(0, audio.volume - 0.05);
      volumeSlider.value = String(audio.volume);
      updateMuteUi();
      updateVolumeLabel();
    } else if (e.key === "m" || e.key === "M") {
      e.preventDefault();
      btnMute.click();
    }
  });

  // ---------------------------------------------------------------------------
  // Initial state
  // ---------------------------------------------------------------------------
  audio.volume = parseFloat(volumeSlider.value, 10);
  buildPlaylist();
  preloadPlaylistDurations();
  loadTrack(0, { autoplay: false, immediate: true });
  updateMuteUi();
  updateVolumeLabel();
})();
