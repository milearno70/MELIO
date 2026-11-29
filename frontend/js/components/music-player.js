import { readStoredData, writeStoredData } from "../core/storage.js";

const CATEGORIES = [
  { id: "lofi", label: "Lo-fi" },
  { id: "piano", label: "Piano" },
  { id: "classical", label: "Classical" },
  { id: "rain", label: "Rain" },
  { id: "cafe", label: "Café" },
  { id: "fireplace", label: "Fireplace" },
  { id: "forest", label: "Forest" },
  { id: "whiteNoise", label: "White Noise" }
];
const AUDIO_DIRECTORY_URL = new URL("../../assets/audio/", import.meta.url);
const MANIFEST_URL = new URL("music-library.json", AUDIO_DIRECTORY_URL);
const DEFAULT_VOLUME = 35;
const WHITE_NOISE_TRACK = {
  id: "soft-white-noise",
  title: "Soft white noise",
  kind: "noise"
};
const AUDIO_EXTENSIONS = /\.(mp3|ogg|wav|m4a|aac|webm)$/i;

function boundedVolume(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(100, Math.max(0, Math.round(parsed))) : DEFAULT_VOLUME;
}

function normalizeLibrary(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("The music manifest must contain a category object.");
  }

  const library = {};
  for (const { id } of CATEGORIES.filter((category) => category.id !== "whiteNoise")) {
    const entries = payload[id];
    if (!Array.isArray(entries)) throw new Error(`The "${id}" playlist must be an array.`);

    const seenIds = new Set();
    library[id] = entries.map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        throw new Error(`A track in the "${id}" playlist is invalid.`);
      }

      const trackId = typeof entry.id === "string" ? entry.id.trim() : "";
      const title = typeof entry.title === "string" ? entry.title.trim() : "";
      const source = typeof entry.src === "string" ? entry.src.trim() : "";
      if (!/^[a-z0-9][a-z0-9_-]*$/i.test(trackId) || !title || !source || seenIds.has(trackId)) {
        throw new Error(`A track in the "${id}" playlist needs a unique id, title, and local file.`);
      }

      const url = new URL(source, AUDIO_DIRECTORY_URL);
      if (
        url.origin !== window.location.origin
        || !url.pathname.startsWith(AUDIO_DIRECTORY_URL.pathname)
        || !AUDIO_EXTENSIONS.test(url.pathname)
      ) {
        throw new Error(`Track "${title}" must point to a supported local audio file inside assets/audio.`);
      }

      seenIds.add(trackId);
      return { id: trackId, title, url: url.href, kind: "file" };
    });
  }
  return library;
}

export function initializeMusicPlayer(root, currentUser) {
  const player = root?.querySelector("[data-music-player]");
  if (!player) return;

  const categorySelect = player.querySelector("[data-music-category]");
  const playlist = player.querySelector("[data-music-playlist]");
  const trackTitle = player.querySelector("[data-music-track-title]");
  const previousButton = player.querySelector("[data-music-previous]");
  const toggleButton = player.querySelector("[data-music-toggle]");
  const nextButton = player.querySelector("[data-music-next]");
  const volumeInput = player.querySelector("[data-music-volume]");
  const volumeOutput = player.querySelector("[data-music-volume-value]");
  const status = player.querySelector("[data-music-status]");
  const userId = typeof currentUser?.id === "string" ? currentUser.id.trim() : "";

  if (!userId) {
    status.textContent = "Sign in to use the music player.";
    toggleButton.disabled = true;
    volumeInput.disabled = true;
    categorySelect.disabled = true;
    return;
  }

  const storageName = `music-player-state:${encodeURIComponent(userId)}`;
  const storedState = readStoredData(storageName, {});
  const selectedCategory = CATEGORIES.some((category) => category.id === storedState?.category)
    ? storedState.category
    : "lofi";
  let category = selectedCategory;
  let selectedTrackId = typeof storedState?.trackId === "string" ? storedState.trackId : null;
  let volume = boundedVolume(storedState?.volume);
  let library = {};
  let audioElement = null;
  let audioTrackId = null;
  let audioContext = null;
  let noiseGain = null;
  let noiseSource = null;
  let playing = false;

  categorySelect.value = category;
  volumeInput.value = String(volume);

  function currentTracks() {
    return category === "whiteNoise" ? [WHITE_NOISE_TRACK] : library[category] || [];
  }

  function selectedTrack() {
    return currentTracks().find((track) => track.id === selectedTrackId) || null;
  }

  function persistState() {
    const saved = writeStoredData(storageName, { category, trackId: selectedTrackId, volume });
    if (!saved) status.textContent = "Your music preferences could not be saved on this device.";
    return saved;
  }

  function updatePlaybackButton() {
    toggleButton.textContent = playing ? "Pause" : "Play";
    toggleButton.setAttribute("aria-pressed", String(playing));
  }

  function renderPlaylist() {
    const tracks = currentTracks();
    if (!tracks.some((track) => track.id === selectedTrackId)) {
      selectedTrackId = tracks[0]?.id || null;
    }

    playlist.replaceChildren();
    trackTitle.textContent = selectedTrack()?.title || "No track selected";
    previousButton.disabled = tracks.length === 0;
    nextButton.disabled = tracks.length === 0;

    if (tracks.length === 0) {
      const emptyItem = document.createElement("li");
      emptyItem.className = "music-player__playlist-empty";
      emptyItem.textContent = `No ${CATEGORIES.find((item) => item.id === category)?.label || "music"} tracks yet. Add licensed audio under assets/audio and list it in music-library.json.`;
      playlist.append(emptyItem);
      return;
    }

    for (const track of tracks) {
      const item = document.createElement("li");
      item.className = "music-player__playlist-item";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "music-player__playlist-track";
      button.textContent = track.title;
      button.setAttribute("aria-pressed", String(track.id === selectedTrackId));
      button.addEventListener("click", () => {
        void chooseTrack(track.id);
      });
      item.append(button);
      playlist.append(item);
    }
  }

  function showFileError(element) {
    if (audioElement !== element) return;
    element.pause();
    audioElement = null;
    audioTrackId = null;
    playing = false;
    updatePlaybackButton();
    status.textContent = "This local track could not be found or played. Check its file path and audio format.";
  }

  function discardAudio() {
    if (!audioElement) return;
    audioElement.pause();
    audioElement.removeAttribute("src");
    audioElement.load();
    audioElement = null;
    audioTrackId = null;
  }

  async function stopPlayback() {
    discardAudio();
    if (noiseSource) {
      const source = noiseSource;
      noiseSource = null;
      try {
        source.stop();
        source.disconnect();
      } catch (error) {
        console.error("MELIO could not stop the white-noise source cleanly.", error);
        status.textContent = "The sound could not be stopped cleanly. Try pausing it again.";
      }
    }
    if (audioContext?.state === "running") {
      try {
        await audioContext.suspend();
      } catch (error) {
        console.error("MELIO could not suspend white-noise playback.", error);
        status.textContent = "The sound could not be paused cleanly in this browser.";
      }
    }
    playing = false;
    updatePlaybackButton();
  }

  async function pausePlayback() {
    try {
      if (category === "whiteNoise" && audioContext?.state === "running") {
        await audioContext.suspend();
      } else if (audioElement) {
        audioElement.pause();
      }
      playing = false;
      updatePlaybackButton();
      status.textContent = "Playback paused.";
    } catch (error) {
      console.error("MELIO could not pause music playback.", error);
      status.textContent = "Playback could not be paused in this browser.";
    }
  }

  function makeNoiseSource() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) throw new Error("AudioContextUnavailable");

    if (!audioContext) {
      audioContext = new AudioContextConstructor();
      noiseGain = audioContext.createGain();
      noiseGain.gain.value = volume / 100;
      noiseGain.connect(audioContext.destination);
    }

    if (!noiseSource) {
      const buffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = Math.random() * 2 - 1;
      }
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(noiseGain);
      source.start();
      noiseSource = source;
    }
  }

  async function startPlayback() {
    const track = selectedTrack();
    if (!track) {
      const label = CATEGORIES.find((item) => item.id === category)?.label || "This";
      status.textContent = `${label} has no tracks yet. Add a locally licensed audio file to its playlist first.`;
      return;
    }

    try {
      if (track.kind === "noise") {
        makeNoiseSource();
        if (audioContext.state === "suspended") await audioContext.resume();
        if (audioContext.state !== "running") throw new Error("PlaybackBlocked");
        playing = true;
        status.textContent = "Soft white noise is playing. It is generated locally in your browser.";
      } else {
        if (!audioElement || audioTrackId !== track.id) {
          discardAudio();
          audioElement = new Audio(track.url);
          audioElement.preload = "none";
          audioElement.volume = volume / 100;
          audioTrackId = track.id;
          const element = audioElement;
          element.addEventListener("error", () => showFileError(element));
          audioElement.addEventListener("ended", () => {
            if (audioElement === element) void moveTrack(1, true);
          }, { once: true });
        }
        await audioElement.play();
        playing = true;
        status.textContent = `Playing ${track.title}.`;
      }
      updatePlaybackButton();
    } catch (error) {
      console.error("MELIO music playback could not start.", error);
      playing = false;
      updatePlaybackButton();
      if (error?.name === "NotAllowedError" || error?.message === "PlaybackBlocked") {
        status.textContent = "Playback was blocked by the browser. Press Play again or allow audio for this page.";
      } else if (error?.message === "AudioContextUnavailable") {
        status.textContent = "White noise is not supported by this browser. You can add a local audio track instead.";
      } else {
        status.textContent = "This track could not be played. Check that its local file exists and uses a supported format.";
      }
    }
  }

  async function chooseTrack(trackId) {
    const wasPlaying = playing;
    await stopPlayback();
    selectedTrackId = trackId;
    renderPlaylist();
    persistState();
    const track = selectedTrack();
    status.textContent = track ? `${track.title} selected.` : "Track selected.";
    if (wasPlaying) await startPlayback();
  }

  async function moveTrack(direction, autoplay = playing) {
    const tracks = currentTracks();
    if (tracks.length === 0) return;
    const currentIndex = tracks.findIndex((track) => track.id === selectedTrackId);
    const nextIndex = (currentIndex + direction + tracks.length) % tracks.length;
    await stopPlayback();
    selectedTrackId = tracks[nextIndex].id;
    renderPlaylist();
    persistState();
    status.textContent = `${selectedTrack()?.title || "Track"} selected.`;
    if (autoplay) await startPlayback();
  }

  categorySelect.addEventListener("change", async () => {
    await stopPlayback();
    category = categorySelect.value;
    selectedTrackId = null;
    renderPlaylist();
    persistState();
    if (category === "whiteNoise") {
      status.textContent = "White noise is generated locally; no audio file is needed.";
    } else if (currentTracks().length === 0) {
      const label = CATEGORIES.find((item) => item.id === category)?.label || "This";
      status.textContent = `${label} is ready for your local, licensed tracks.`;
    } else {
      status.textContent = "Choose a track from the playlist.";
    }
  });

  previousButton.addEventListener("click", () => {
    void moveTrack(-1);
  });
  nextButton.addEventListener("click", () => {
    void moveTrack(1);
  });
  toggleButton.addEventListener("click", () => {
    if (playing) void pausePlayback();
    else void startPlayback();
  });

  volumeInput.addEventListener("input", () => {
    volume = boundedVolume(volumeInput.value);
    volumeOutput.value = `${volume}%`;
    volumeOutput.textContent = `${volume}%`;
    if (audioElement) audioElement.volume = volume / 100;
    if (noiseGain && audioContext) {
      noiseGain.gain.setTargetAtTime(volume / 100, audioContext.currentTime, 0.02);
    }
    persistState();
  });

  volumeOutput.value = `${volume}%`;
  volumeOutput.textContent = `${volume}%`;
  renderPlaylist();
  updatePlaybackButton();

  fetch(MANIFEST_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`Music manifest request failed with status ${response.status}.`);
      return response.json();
    })
    .then((manifest) => {
      library = normalizeLibrary(manifest);
      renderPlaylist();
      if (category === "whiteNoise") {
        status.textContent = "White noise is generated locally; no audio file is needed.";
      } else if (currentTracks().length === 0) {
        const label = CATEGORIES.find((item) => item.id === category)?.label || "This";
        status.textContent = `${label} is ready for your local, licensed tracks.`;
      } else {
        status.textContent = "Choose a track from the playlist.";
      }
    })
    .catch((error) => {
      console.error("MELIO could not load the local music library.", error);
      status.textContent = "Your music list could not be loaded. White noise is still available.";
      renderPlaylist();
    });
}
