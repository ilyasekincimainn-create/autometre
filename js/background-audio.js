// background-audio.js — Keeps mobile background thread alive by playing a looping silent audio track
class BackgroundAudio {
  constructor() {
    this.audio = null;
    this.audioContext = null;
    this.oscillator = null;
    this.isPlaying = false;
  }

  start() {
    if (this.isPlaying) return;
    this.isPlaying = true;

    // 1. Play looping silent WAV via HTML5 Audio element (highly robust for iOS/Android backgrounding)
    try {
      // 1 second of silence in WAV format
      const silentWavBase64 = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAAA";
      this.audio = new Audio(silentWavBase64);
      this.audio.loop = true;
      this.audio.volume = 0.01; // tiny volume to avoid mute detection while keeping it silent
      this.audio.play().catch(err => {
        console.warn("HTML5 audio playback failed, falling back to Web Audio API", err);
      });
    } catch (e) {
      console.error("Failed to start HTML5 silent audio", e);
    }

    // 2. Play Web Audio API Oscillator (keeps the AudioContext running)
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        this.audioContext = new AudioContextClass();
        this.oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();

        this.oscillator.type = 'sine';
        this.oscillator.frequency.value = 20; // 20Hz is sub-audible (virtually silent)
        gainNode.gain.value = 0.001; // extremely low volume

        this.oscillator.connect(gainNode);
        gainNode.connect(this.audioContext.destination);

        // Resume AudioContext if suspended (browser security)
        if (this.audioContext.state === 'suspended') {
          this.audioContext.resume();
        }

        this.oscillator.start(0);
      }
    } catch (e) {
      console.error("Failed to start Web Audio API oscillator", e);
    }
  }

  stop() {
    if (!this.isPlaying) return;
    this.isPlaying = false;

    // Stop HTML5 Audio
    try {
      if (this.audio) {
        this.audio.pause();
        this.audio = null;
      }
    } catch (e) {}

    // Stop Web Audio API Oscillator
    try {
      if (this.oscillator) {
        this.oscillator.stop();
        this.oscillator.disconnect();
        this.oscillator = null;
      }
      if (this.audioContext) {
        this.audioContext.close();
        this.audioContext = null;
      }
    } catch (e) {}
  }
}

export default BackgroundAudio;
