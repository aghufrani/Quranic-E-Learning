// Reliable Cross-Browser & WebView Voice-Note Recorder
// Captures microphone audio via Web Audio API -> 16 kHz Mono 16-bit WAV
// with live VU level callback, device selection, auto-gain boost, and silence detection.

function downsampleFloat32(chunks, totalLength, inputRate, targetRate) {
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  if (inputRate <= targetRate) {
    return { samples: merged, sampleRate: inputRate };
  }

  const ratio = inputRate / targetRate;
  const newLength = Math.max(1, Math.round(merged.length / ratio));
  const result = new Float32Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(merged.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += merged[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : merged[start] || 0;
  }

  return { samples: result, sampleRate: targetRate };
}

function encodeWavBlob(floatSamples, sampleRate) {
  // Compute peak for silence detection & gentle voice normalization
  let peak = 0;
  for (let i = 0; i < floatSamples.length; i++) {
    const abs = Math.abs(floatSamples[i]);
    if (abs > peak) peak = abs;
  }

  const isSilent = peak < 0.0025;
  // Boost quiet laptop mics safely (up to 4.5x, targeting 0.8 peak)
  const gain = !isSilent && peak < 0.55 ? Math.min(4.5, 0.8 / peak) : 1.0;

  const numSamples = floatSamples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let writeOffset = 44;
  for (let i = 0; i < numSamples; i++) {
    const boosted = Math.max(-1, Math.min(1, floatSamples[i] * gain));
    const int16 = boosted < 0 ? boosted * 0x8000 : boosted * 0x7fff;
    view.setInt16(writeOffset, int16, true);
    writeOffset += 2;
  }

  return {
    blob: new Blob([buffer], { type: "audio/wav" }),
    peak,
    isSilent,
  };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function listAudioInputDevices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === "audioinput")
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Mikrofon ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}

export class VoiceRecorder {
  constructor() {
    this.stream = null;
    this.audioCtx = null;
    this.source = null;
    this.analyser = null;
    this.processor = null;
    this.zeroGain = null;
    this.pcmChunks = [];
    this.totalSamples = 0;
    this.sampleRate = 48000;
    this.isRecording = false;
    this.startedAt = 0;
    this.rafId = null;
  }

  async start({ deviceId = "", onLevel = null } = {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Browser tidak mendukung akses mikrofon.");
    }

    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    if (deviceId) {
      audioConstraints.deviceId = { exact: deviceId };
    }

    this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume();
    }
    this.sampleRate = this.audioCtx.sampleRate || 48000;

    this.source = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;

    // ScriptProcessor captures raw float PCM reliably across Chrome/Edge/WebView without echo
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
    this.zeroGain = this.audioCtx.createGain();
    this.zeroGain.gain.value = 0;

    this.pcmChunks = [];
    this.totalSamples = 0;

    this.processor.onaudioprocess = (ev) => {
      if (!this.isRecording) return;
      const input = ev.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);
      this.pcmChunks.push(copy);
      this.totalSamples += copy.length;
    };

    this.source.connect(this.analyser);
    this.analyser.connect(this.processor);
    this.processor.connect(this.zeroGain);
    this.zeroGain.connect(this.audioCtx.destination);

    this.startedAt = Date.now();
    this.isRecording = true;

    // Live mic VU level meter loop
    if (onLevel) {
      const buf = new Uint8Array(this.analyser.fftSize);
      const tick = () => {
        if (!this.isRecording || !this.analyser) return;
        this.analyser.getByteTimeDomainData(buf);
        let maxDev = 0;
        for (let i = 0; i < buf.length; i++) {
          const dev = Math.abs(buf[i] - 128) / 128;
          if (dev > maxDev) maxDev = dev;
        }
        // Amplify visual meter slightly so normal speech shows clearly (0..100%)
        onLevel(Math.min(100, Math.round(maxDev * 260)));
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
  }

  async stop({ targetSampleRate = 16000 } = {}) {
    if (!this.isRecording) return null;
    this.isRecording = false;
    const durationSec = Math.max(1, Math.round((Date.now() - this.startedAt) / 1000));
    const chunks = this.pcmChunks;
    const totalLen = this.totalSamples;
    const rate = this.sampleRate;

    this.cleanup();

    if (!chunks.length || totalLen === 0) {
      return { dataUrl: null, blobUrl: null, durationSec, sizeKb: 0, isSilent: true };
    }

    const { samples, sampleRate } = downsampleFloat32(chunks, totalLen, rate, targetSampleRate);
    const { blob, peak, isSilent } = encodeWavBlob(samples, sampleRate);
    const dataUrl = await blobToDataUrl(blob);
    const blobUrl = URL.createObjectURL(blob);

    return {
      dataUrl,
      blobUrl,
      durationSec: Math.max(1, Math.round(samples.length / sampleRate)),
      sizeKb: Math.max(1, Math.round(blob.size / 1024)),
      peak,
      isSilent,
    };
  }

  cleanup() {
    this.isRecording = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    try {
      this.processor?.disconnect();
      this.analyser?.disconnect();
      this.source?.disconnect();
      this.zeroGain?.disconnect();
    } catch {
      // ignore
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    this.source = null;
    this.analyser = null;
    this.processor = null;
    this.zeroGain = null;
  }
}

// Clear, audible synthesized WAV chime for testing playback on devices without a microphone
export function createDemoAudioSample() {
  const sampleRate = 16000;
  const duration = 1.8;
  const numSamples = Math.floor(sampleRate * duration);
  const samples = new Float32Array(numSamples);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const freq = t < 0.6 ? 523.25 : t < 1.2 ? 659.25 : 783.99; // C5 -> E5 -> G5 pleasant chime
    const env = Math.sin(Math.PI * Math.min(1, t / duration)) * 0.55;
    samples[i] = Math.sin(2 * Math.PI * freq * t) * env;
  }

  const { blob } = encodeWavBlob(samples, sampleRate);
  const blobUrl = URL.createObjectURL(blob);

  // Sync base64 build for immediate return
  const readerPromise = blobToDataUrl(blob);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }

  void readerPromise;
  return {
    dataUrl: `data:audio/wav;base64,${btoa(binary)}`,
    blobUrl,
    durationSec: 2,
    sizeKb: Math.round(bytes.length / 1024),
  };
}
