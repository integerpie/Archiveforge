import { VfsNode } from '../types/filesystem';
import { getBaseName, getExtension, isImageNode, mimeFromFilename } from './vfs';

export type ConversionKind =
  | 'image-to-wav-melody'
  | 'image-to-wav-hidden'
  | 'image-to-video'
  | 'image-to-png'
  | 'image-to-jpg'
  | 'image-to-webp'
  | 'image-to-ascii'
  | 'audio-to-wave-png'
  | 'audio-to-spectrum-png'
  | 'file-to-wav-glitch'
  | 'file-to-secret-wav'
  | 'wav-to-file'
  | 'file-to-pixel-png'
  | 'pixel-png-to-file';

export interface ConversionOption {
  id: ConversionKind;
  label: string;
  targetExt: string;
  summary: string;
  category: 'weird' | 'format';
}

export interface ConversionResult {
  name: string;
  mime: string;
  data: Uint8Array;
  kind: 'image' | 'audio' | 'video' | 'text' | 'file';
  note?: string;
}

const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'webm']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v']);

export function isAudioNode(node: VfsNode): boolean {
  if (node.kind === 'folder') return false;
  return AUDIO_EXTENSIONS.has(getExtension(node.name));
}

export function isVideoNode(node: VfsNode): boolean {
  if (node.kind === 'folder') return false;
  return VIDEO_EXTENSIONS.has(getExtension(node.name));
}

export function getStem(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function getConversionOptions(node: VfsNode | null): ConversionOption[] {
  if (!node || node.kind === 'folder') return [];
  const options: ConversionOption[] = [];
  const img = isImageNode(node);
  const aud = isAudioNode(node);
  const ext = getExtension(node.name);

  if (img) {
    options.push(
      {
        id: 'image-to-video',
        label: 'Photo → Video (.mp4 / .webm)',
        targetExt: 'mp4',
        summary: 'Turns your photo into a moving video clip.',
        category: 'weird',
      },
      {
        id: 'image-to-wav-melody',
        label: 'Photo → Music (.wav)',
        targetExt: 'wav',
        summary: 'Plays your photo left-to-right as a musical tune.',
        category: 'weird',
      },
      {
        id: 'image-to-wav-hidden',
        label: 'Photo → Hidden Picture Sound (.wav)',
        targetExt: 'wav',
        summary: 'Hides your picture inside sound waves.',
        category: 'weird',
      },
      {
        id: 'image-to-ascii',
        label: 'Photo → Text Art (.txt)',
        targetExt: 'txt',
        summary: 'Draws your picture using keyboard characters.',
        category: 'weird',
      }
    );

    if (ext === 'png') {
      options.push({
        id: 'pixel-png-to-file',
        label: 'Secret Pixel Photo → Original File',
        targetExt: 'bin',
        summary: 'Unlocks a file that was hidden inside a pixel photo.',
        category: 'weird',
      });
    }

    if (ext !== 'png') {
      options.push({
        id: 'image-to-png',
        label: 'Change to PNG (.png)',
        targetExt: 'png',
        summary: 'Saves a crisp PNG copy with transparency support.',
        category: 'format',
      });
    }
    if (ext !== 'jpg' && ext !== 'jpeg') {
      options.push({
        id: 'image-to-jpg',
        label: 'Change to JPG (.jpg)',
        targetExt: 'jpg',
        summary: 'Saves a smaller JPG copy.',
        category: 'format',
      });
    }
    if (ext !== 'webp') {
      options.push({
        id: 'image-to-webp',
        label: 'Change to WebP (.webp)',
        targetExt: 'webp',
        summary: 'Saves a lightweight web-ready image.',
        category: 'format',
      });
    }
  }

  if (aud) {
    const canRestore = ext === 'wav' && hasRecoverableWavFile(node);
    if (canRestore) {
      options.push({
        id: 'wav-to-file',
        label: 'Restore Original Photo / File (.wav)',
        targetExt: 'bin',
        summary: 'Decodes the exact original image or file saved inside this sound.',
        category: 'weird',
      });
    }
    options.push(
      {
        id: 'audio-to-spectrum-png',
        label: 'Audio → Sound Picture (.png)',
        targetExt: 'png',
        summary: 'Reveals hidden pictures or pitches inside the sound.',
        category: 'weird',
      },
      {
        id: 'audio-to-wave-png',
        label: 'Audio → Wave Picture (.png)',
        targetExt: 'png',
        summary: 'Draws the loudness wave of your audio.',
        category: 'weird',
      }
    );
    if (ext === 'wav' && !canRestore) {
      options.push({
        id: 'wav-to-file',
        label: 'Secret Sound → Original File',
        targetExt: 'bin',
        summary: 'Tries to restore a file hidden inside this .wav audio.',
        category: 'weird',
      });
    }
  }

  options.push(
    {
      id: 'file-to-secret-wav',
      label: 'Any File → Secret Sound (.wav)',
      targetExt: 'wav',
      summary: 'Packs this exact file inside a .wav so you can restore it later.',
      category: 'weird',
    },
    {
      id: 'file-to-pixel-png',
      label: 'Any File → Secret Pixel Photo (.png)',
      targetExt: 'png',
      summary: 'Packs this file inside a picture so you can turn it back later.',
      category: 'weird',
    },
    {
      id: 'file-to-wav-glitch',
      label: 'Any File → Glitch Sound (.wav)',
      targetExt: 'wav',
      summary: 'Turns the raw bytes of any file into retro sound.',
      category: 'weird',
    }
  );

  return options;
}

function toArrayBuffer(data: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy.buffer;
}

async function loadImageFromNode(node: VfsNode): Promise<HTMLImageElement> {
  const raw = node.data ?? new Uint8Array(0);
  const blob = new Blob([toArrayBuffer(raw)], { type: mimeFromFilename(node.name) });
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not read this image file.'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

const MAX_EMBEDDED_WAV_BYTES = 12 * 1024 * 1024; // 12 MB optional chunk cap

interface WavExtraChunk {
  id: string; // 4 ASCII bytes
  data: Uint8Array;
}

interface ParsedWav {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  audioFormat: number;
  samples: Float32Array; // mono downmix [-1, 1]
  dataBytes: Uint8Array;
  afwdChunk: Uint8Array | null;
  afspMeta: { minFreq: number; maxFreq: number; cols: number } | null;
}

function readAscii(bytes: Uint8Array, offset: number, len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function buildAfwdPayload(fileName: string, raw: Uint8Array): Uint8Array {
  const nameBytes = new TextEncoder().encode(getBaseName(fileName)).slice(0, 255);
  const headerLen = 9 + nameBytes.length;
  const payload = new Uint8Array(headerLen + raw.length);
  payload[0] = 0x41; // A
  payload[1] = 0x46; // F
  payload[2] = 0x57; // W
  payload[3] = 0x44; // D
  const view = new DataView(payload.buffer);
  view.setUint32(4, raw.length, false);
  payload[8] = nameBytes.length;
  payload.set(nameBytes, 9);
  payload.set(raw, headerLen);
  return payload;
}

function maybeBuildAfwdChunk(node: VfsNode): WavExtraChunk[] {
  const raw = node.data ?? new Uint8Array(0);
  if (raw.byteLength > MAX_EMBEDDED_WAV_BYTES) return [];
  return [{ id: 'AFWD', data: buildAfwdPayload(node.name, raw) }];
}

function parseAfwdPayload(bytes: Uint8Array): { name: string; data: Uint8Array } | null {
  if (
    bytes.length < 9 ||
    bytes[0] !== 0x41 ||
    bytes[1] !== 0x46 ||
    bytes[2] !== 0x57 ||
    bytes[3] !== 0x44
  ) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fileLen = view.getUint32(4, false);
  const nameLen = bytes[8];
  const headerLen = 9 + nameLen;
  if (headerLen + fileLen > bytes.length) return null;
  const name = new TextDecoder().decode(bytes.subarray(9, headerLen)) || 'recovered-file';
  const data = bytes.slice(headerLen, headerLen + fileLen);
  return { name, data };
}

function buildAfspChunk(minFreq: number, maxFreq: number, cols: number): WavExtraChunk {
  const buf = new ArrayBuffer(12);
  const view = new DataView(buf);
  view.setFloat32(0, minFreq, true);
  view.setFloat32(4, maxFreq, true);
  view.setUint32(8, cols, true);
  return { id: 'AFSP', data: new Uint8Array(buf) };
}

function encodeMonoWav(
  samples: Float32Array,
  sampleRate: number,
  extraChunks: WavExtraChunk[] = []
): Uint8Array {
  const numSamples = samples.length;
  const pcmLen = numSamples * 2;
  const extraSize = extraChunks.reduce(
    (sum, c) => sum + 8 + c.data.byteLength + (c.data.byteLength % 2),
    0
  );
  const totalSize = 44 + pcmLen + extraSize;
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, totalSize - 8, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, pcmLen, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  for (const chunk of extraChunks) {
    writeAscii(view, offset, chunk.id.slice(0, 4).padEnd(4, ' '));
    view.setUint32(offset + 4, chunk.data.byteLength, true);
    out.set(chunk.data, offset + 8);
    offset += 8 + chunk.data.byteLength;
    if (chunk.data.byteLength % 2 === 1) {
      out[offset] = 0;
      offset += 1;
    }
  }

  return out;
}

function encodeRawPcmAsWav(pcmBytes: Uint8Array, sampleRate: number): Uint8Array {
  const paddedLen = pcmBytes.byteLength % 2 === 0 ? pcmBytes.byteLength : pcmBytes.byteLength + 1;
  const totalSize = 44 + paddedLen;
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, totalSize - 8, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, paddedLen, true);
  out.set(pcmBytes, 44);
  return out;
}

function parseWavFile(raw: Uint8Array): ParsedWav | null {
  if (raw.byteLength < 44) return null;
  if (readAscii(raw, 0, 4) !== 'RIFF' || readAscii(raw, 8, 4) !== 'WAVE') return null;

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let audioFormat = 1;
  let channels = 1;
  let sampleRate = 0;
  let bitsPerSample = 16;
  let dataBytes: Uint8Array | null = null;
  let afwdChunk: Uint8Array | null = null;
  let afspMeta: ParsedWav['afspMeta'] = null;

  let offset = 12;
  while (offset + 8 <= raw.byteLength) {
    const id = readAscii(raw, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = Math.min(raw.byteLength, start + size);

    if (id === 'fmt ' && end - start >= 16) {
      audioFormat = view.getUint16(start, true);
      channels = Math.max(1, view.getUint16(start + 2, true));
      sampleRate = view.getUint32(start + 4, true);
      bitsPerSample = view.getUint16(start + 14, true);
      // WAVE_FORMAT_EXTENSIBLE: check subformat GUID first 2 bytes
      if (audioFormat === 0xfffe && end - start >= 26) {
        audioFormat = view.getUint16(start + 24, true);
      }
    } else if (id === 'data') {
      dataBytes = raw.subarray(start, end);
    } else if (id === 'AFWD') {
      afwdChunk = raw.subarray(start, end);
    } else if (id === 'AFSP' && end - start >= 12) {
      const minFreq = view.getFloat32(start, true);
      const maxFreq = view.getFloat32(start + 4, true);
      const cols = view.getUint32(start + 8, true);
      if (minFreq >= 0 && maxFreq > minFreq && cols > 0) {
        afspMeta = { minFreq, maxFreq, cols };
      }
    }

    if (size === 0 && id !== 'data') break;
    offset = start + size + (size % 2);
  }

  if (!dataBytes || sampleRate <= 0) return null;

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const frameSize = bytesPerSample * channels;
  const frameCount = Math.floor(dataBytes.byteLength / frameSize);
  const samples = new Float32Array(frameCount);
  const dv = new DataView(dataBytes.buffer, dataBytes.byteOffset, dataBytes.byteLength);

  if (audioFormat === 1 || audioFormat === 3) {
    for (let i = 0; i < frameCount; i++) {
      let sum = 0;
      for (let ch = 0; ch < channels; ch++) {
        const pos = i * frameSize + ch * bytesPerSample;
        if (audioFormat === 3 && bitsPerSample === 32) {
          sum += dv.getFloat32(pos, true);
        } else if (bitsPerSample === 8) {
          sum += (dv.getUint8(pos) - 128) / 128;
        } else if (bitsPerSample === 16) {
          sum += dv.getInt16(pos, true) / 32768;
        } else if (bitsPerSample === 24) {
          const b0 = dataBytes[pos];
          const b1 = dataBytes[pos + 1];
          const b2 = dataBytes[pos + 2];
          let v = (b2 << 16) | (b1 << 8) | b0;
          if (v & 0x800000) v |= 0xff000000;
          sum += v / 8388608;
        } else if (bitsPerSample === 32) {
          sum += dv.getInt32(pos, true) / 2147483648;
        }
      }
      samples[i] = Math.max(-1, Math.min(1, sum / channels));
    }
  } else {
    return null;
  }

  return {
    sampleRate,
    channels,
    bitsPerSample,
    audioFormat,
    samples,
    dataBytes,
    afwdChunk,
    afspMeta,
  };
}

export function hasRecoverableWavFile(node: VfsNode | null): boolean {
  if (!node || !node.data || getExtension(node.name) !== 'wav') return false;
  const raw = node.data;
  if (raw.byteLength < 44) return false;
  if (readAscii(raw, 0, 4) !== 'RIFF' || readAscii(raw, 8, 4) !== 'WAVE') return false;

  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  let offset = 12;
  while (offset + 8 <= raw.byteLength) {
    const id = readAscii(raw, offset, 4);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = Math.min(raw.byteLength, start + size);

    if (id === 'data' || id === 'AFWD') {
      if (end - start >= 9 && readAscii(raw, start, 4) === 'AFWD') {
        const fileLen = view.getUint32(start + 4, false);
        const nameLen = raw[start + 8];
        if (9 + nameLen + fileLen <= end - start) {
          return true;
        }
      }
    }

    if (size === 0 && id !== 'data') break;
    offset = start + size + (size % 2);
  }
  return false;
}

function makeRecoveredResult(name: string, out: Uint8Array, sourceLabel: string): ConversionResult {
  const mime = mimeFromFilename(name);
  const fakeNode: VfsNode = {
    id: 'tmp',
    path: name,
    name,
    parentPath: '',
    kind: 'file',
    size: out.length,
    data: out,
    lastModified: Date.now(),
  };

  let kind: ConversionResult['kind'] = 'file';
  if (isImageNode(fakeNode)) kind = 'image';
  else if (isAudioNode(fakeNode)) kind = 'audio';
  else if (isVideoNode(fakeNode)) kind = 'video';

  return {
    name,
    mime,
    data: out,
    kind,
    note: `Restored the exact original file from ${sourceLabel}: ${name}.`,
  };
}

// 1. Photo -> Musical Melody (.wav)
export async function convertImageToWavMelody(
  node: VfsNode,
  durationSec = 6
): Promise<ConversionResult> {
  const img = await loadImageFromNode(node);
  const cols = 32;
  const rows = 16;
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare image canvas.');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, cols, rows);
  ctx.drawImage(img, 0, 0, cols, rows);
  const pixels = ctx.getImageData(0, 0, cols, rows).data;

  // Pleasant pentatonic notes (C3 up ~3 octaves)
  const scaleSemitones = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
  const baseFreq = 130.81; // C3
  const freqs = scaleSemitones.map((s) => baseFreq * Math.pow(2, s / 12));

  const sampleRate = 22050;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const samples = new Float32Array(totalSamples);
  const colSamples = totalSamples / cols;

  for (let x = 0; x < cols; x++) {
    const start = Math.floor(x * colSamples);
    const end = Math.min(totalSamples, Math.floor((x + 1) * colSamples));
    const colLen = Math.max(1, end - start);

    // Pick top 3 brightest notes per column so it sounds musical, not muddy
    const notes: Array<{ freq: number; amp: number }> = [];
    for (let y = 0; y < rows; y++) {
      const idx = (y * cols + x) * 4;
      const brightness = (pixels[idx] * 0.299 + pixels[idx + 1] * 0.587 + pixels[idx + 2] * 0.114) / 255;
      if (brightness > 0.12) {
        const pitchIdx = rows - 1 - y;
        notes.push({ freq: freqs[pitchIdx], amp: brightness });
      }
    }
    notes.sort((a, b) => b.amp - a.amp);
    const activeNotes = notes.slice(0, 3);
    const norm = activeNotes.length > 0 ? activeNotes.reduce((s, n) => s + n.amp, 0) : 1;

    for (let i = start; i < end; i++) {
      const local = (i - start) / colLen;
      // Soft attack and release envelope per step
      const env = Math.min(1, local * 12) * Math.min(1, (1 - local) * 6);
      const t = i / sampleRate;
      let val = 0;
      for (const note of activeNotes) {
        val += Math.sin(2 * Math.PI * note.freq * t) * (note.amp / norm);
      }
      samples[i] = val * env * 0.7;
    }
  }

  const extra = maybeBuildAfwdChunk(node);
  return {
    name: `${getStem(node.name)}-music.wav`,
    mime: 'audio/wav',
    data: encodeMonoWav(samples, sampleRate, extra),
    kind: 'audio',
    note:
      extra.length > 0
        ? `Created a ${durationSec}s musical tune from your photo. Pick "Restore Original Photo / File" on this .wav anytime to get the exact image back.`
        : `Created a ${durationSec}s musical tune from your photo.`,
  };
}

// 2. Photo -> Hidden Picture Inside Sound (.wav) (Spectrogram encoding)
export async function convertImageToWavHidden(
  node: VfsNode,
  durationSec = 6
): Promise<ConversionResult> {
  const img = await loadImageFromNode(node);
  const cols = 128;
  const rows = 48;
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare image canvas.');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, cols, rows);
  ctx.drawImage(img, 0, 0, cols, rows);
  const pixels = ctx.getImageData(0, 0, cols, rows).data;

  const sampleRate = 16000;
  const minFreq = 500;
  const maxFreq = 6500;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const samples = new Float32Array(totalSamples);
  const phases = new Float64Array(rows);
  const freqs = new Float64Array(rows);
  for (let y = 0; y < rows; y++) {
    const ratio = (rows - 1 - y) / Math.max(1, rows - 1);
    freqs[y] = minFreq + ratio * (maxFreq - minFreq);
    phases[y] = Math.random() * Math.PI * 2;
  }

  const colSamples = totalSamples / cols;
  let peak = 0;

  for (let x = 0; x < cols; x++) {
    const start = Math.floor(x * colSamples);
    const end = Math.min(totalSamples, Math.floor((x + 1) * colSamples));
    const amps = new Float32Array(rows);
    for (let y = 0; y < rows; y++) {
      const idx = (y * cols + x) * 4;
      const b = (pixels[idx] * 0.299 + pixels[idx + 1] * 0.587 + pixels[idx + 2] * 0.114) / 255;
      amps[y] = Math.pow(b, 1.35);
    }
    for (let i = start; i < end; i++) {
      let s = 0;
      for (let y = 0; y < rows; y++) {
        if (amps[y] < 0.02) continue;
        phases[y] += (2 * Math.PI * freqs[y]) / sampleRate;
        s += Math.sin(phases[y]) * amps[y];
      }
      samples[i] = s;
      const abs = Math.abs(s);
      if (abs > peak) peak = abs;
    }
  }

  if (peak > 0) {
    const gain = 0.85 / peak;
    for (let i = 0; i < totalSamples; i++) samples[i] *= gain;
  }

  const extra: WavExtraChunk[] = [
    buildAfspChunk(minFreq, maxFreq, cols),
    ...maybeBuildAfwdChunk(node),
  ];

  return {
    name: `${getStem(node.name)}-hidden-picture.wav`,
    mime: 'audio/wav',
    data: encodeMonoWav(samples, sampleRate, extra),
    kind: 'audio',
    note:
      extra.length > 1
        ? 'Use "Restore Original Photo / File" to get the exact image back, or "Audio → Sound Picture" to see the picture hidden in the sound.'
        : 'Use "Audio → Sound Picture" on this .wav to see the picture hidden in the sound.',
  };
}

// 3. Photo -> Video (.mp4 / .webm)
export type VideoMotion = 'zoom' | 'pan' | 'still';

function pickSupportedVideoMime(): { mime: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser cannot create videos directly.');
  }
  const candidates = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) {
      return c;
    }
  }
  return { mime: '', ext: 'webm' };
}

export async function convertImageToVideo(
  node: VfsNode,
  durationSec = 4,
  motion: VideoMotion = 'zoom',
  onProgress?: (pct: number) => void
): Promise<ConversionResult> {
  const img = await loadImageFromNode(node);
  const maxSide = 1280;
  let width = img.naturalWidth || 720;
  let height = img.naturalHeight || 720;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  width = Math.max(2, Math.round((width * scale) / 2) * 2);
  height = Math.max(2, Math.round((height * scale) / 2) * 2);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare video canvas.');

  const { mime, ext } = pickSupportedVideoMime();
  const fps = 30;
  const stream = canvas.captureStream(fps);
  const recorder = mime
    ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 })
    : new MediaRecorder(stream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mime || 'video/webm' }));
    };
    recorder.onerror = () => reject(new Error('Video recording failed.'));
  });

  recorder.start();
  const startTime = performance.now();
  const totalMs = durationSec * 1000;

  await new Promise<void>((resolve) => {
    const drawFrame = (now: number) => {
      const elapsed = Math.min(totalMs, now - startTime);
      const t = elapsed / totalMs;

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      if (motion === 'zoom') {
        const z = 1 + t * 0.14;
        const dw = width * z;
        const dh = height * z;
        ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
      } else if (motion === 'pan') {
        const z = 1.16;
        const dw = width * z;
        const dh = height * z;
        const offsetX = (width - dw) * t;
        ctx.drawImage(img, offsetX, (height - dh) / 2, dw, dh);
      } else {
        ctx.drawImage(img, 0, 0, width, height);
      }

      if (onProgress) onProgress(Math.round(t * 100));

      if (elapsed < totalMs) {
        requestAnimationFrame(drawFrame);
      } else {
        setTimeout(() => {
          recorder.stop();
          resolve();
        }, 80);
      }
    };
    requestAnimationFrame(drawFrame);
  });

  const blob = await stopped;
  stream.getTracks().forEach((tr) => tr.stop());
  const data = new Uint8Array(await blob.arrayBuffer());

  const cleanMime = ext === 'mp4' ? 'video/mp4' : 'video/webm';
  return {
    name: `${getStem(node.name)}.${ext}`,
    mime: cleanMime,
    data,
    kind: 'video',
    note:
      ext === 'mp4'
        ? `Saved a ${durationSec}s MP4 video.`
        : `Your browser recorded a ${durationSec}s WebM video (works in most apps and browsers).`,
  };
}

// 4. Photo -> PNG / JPG / WebP
export async function convertImageFormat(
  node: VfsNode,
  target: 'png' | 'jpg' | 'webp'
): Promise<ConversionResult> {
  const img = await loadImageFromNode(node);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 512;
  canvas.height = img.naturalHeight || 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare image canvas.');

  if (target === 'jpg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);

  const mime = target === 'jpg' ? 'image/jpeg' : target === 'webp' ? 'image/webp' : 'image/png';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not save converted image.'))),
      mime,
      target === 'png' ? undefined : 0.92
    );
  });

  return {
    name: `${getStem(node.name)}.${target}`,
    mime,
    data: new Uint8Array(await blob.arrayBuffer()),
    kind: 'image',
  };
}

// 5. Photo -> Text Art (.txt)
export async function convertImageToAscii(node: VfsNode): Promise<ConversionResult> {
  const img = await loadImageFromNode(node);
  const width = 96;
  const aspect = img.naturalHeight / Math.max(1, img.naturalWidth);
  const height = Math.max(8, Math.round(width * aspect * 0.5));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare image canvas.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;

  const ramp = '@%#*+=-:. ';
  const lines: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const b = (pixels[idx] * 0.299 + pixels[idx + 1] * 0.587 + pixels[idx + 2] * 0.114) / 255;
      const charIdx = Math.min(ramp.length - 1, Math.floor(b * ramp.length));
      row += ramp[charIdx];
    }
    lines.push(row);
  }

  return {
    name: `${getStem(node.name)}-art.txt`,
    mime: 'text/plain;charset=utf-8',
    data: new TextEncoder().encode(lines.join('\n')),
    kind: 'text',
    note: 'Open it in a text viewer with even spacing to see the picture.',
  };
}

// 6. Audio -> Wave Picture or Sound Picture (Spectrogram) (.png)
function fftMagnitude(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wlenCos = Math.cos(angle);
    const wlenSin = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wCos = 1;
      let wSin = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uR = real[i + j];
        const uI = imag[i + j];
        const vR = real[i + j + half] * wCos - imag[i + j + half] * wSin;
        const vI = real[i + j + half] * wSin + imag[i + j + half] * wCos;
        real[i + j] = uR + vR;
        imag[i + j] = uI + vI;
        real[i + j + half] = uR - vR;
        imag[i + j + half] = uI - vI;
        const nextCos = wCos * wlenCos - wSin * wlenSin;
        wSin = wCos * wlenSin + wSin * wlenCos;
        wCos = nextCos;
      }
    }
  }
}

export async function convertAudioToImage(
  node: VfsNode,
  mode: 'wave' | 'spectrum'
): Promise<ConversionResult> {
  const raw = node.data ?? new Uint8Array(0);
  let channel: Float32Array;
  let sampleRate: number;
  let afspMeta: ParsedWav['afspMeta'] = null;

  // Parse WAV directly in JS so the browser never resamples or fails to decode it
  const parsedWav = getExtension(node.name) === 'wav' ? parseWavFile(raw) : null;
  if (parsedWav && parsedWav.samples.length > 0) {
    channel = parsedWav.samples;
    sampleRate = parsedWav.sampleRate;
    afspMeta = parsedWav.afspMeta;
  } else {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) throw new Error('Audio reading is not supported in this browser.');

    const ctxAudio = new AudioCtx();
    try {
      const audioBuffer = await ctxAudio.decodeAudioData(toArrayBuffer(raw));
      channel = audioBuffer.getChannelData(0);
      sampleRate = audioBuffer.sampleRate;
    } catch {
      throw new Error(
        'Could not decode this audio file. Try a standard .wav or .mp3 file.'
      );
    } finally {
      await ctxAudio.close().catch(() => undefined);
    }
  }

  const canvas = document.createElement('canvas');
  const width = 960;
  const height = 420;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare image canvas.');

  if (mode === 'wave') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    const step = Math.max(1, Math.floor(channel.length / width));
    ctx.fillStyle = '#38bdf8';
    for (let x = 0; x < width; x++) {
      let min = 1;
      let max = -1;
      const start = x * step;
      const end = Math.min(channel.length, start + step);
      for (let i = start; i < end; i++) {
        const v = channel[i];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const yTop = ((1 - max) / 2) * (height - 40) + 20;
      const yBot = ((1 - min) / 2) * (height - 40) + 20;
      ctx.fillRect(x, yTop, 1, Math.max(1.5, yBot - yTop));
    }
  } else {
    // Use a sharper FFT sized to the real sample rate so hidden pictures stay crisp
    const fftSize = sampleRate > 24000 ? 2048 : 1024;
    const nyquist = sampleRate / 2;
    const minFreq = afspMeta ? afspMeta.minFreq : 0;
    const maxFreq = afspMeta ? Math.min(nyquist, afspMeta.maxFreq) : nyquist;
    const minBin = Math.max(0, Math.floor((minFreq / nyquist) * (fftSize / 2)));
    const maxBin = Math.min(fftSize / 2 - 1, Math.ceil((maxFreq / nyquist) * (fftSize / 2)));
    const binCount = Math.max(16, maxBin - minBin + 1);
    const cols = afspMeta ? Math.min(480, Math.max(128, afspMeta.cols * 2)) : 480;

    const imgData = ctx.createImageData(cols, binCount);
    const magGrid = new Float32Array(cols * binCount);
    const real = new Float32Array(fftSize);
    const imag = new Float32Array(fftSize);
    const span = Math.max(0, channel.length - fftSize);
    const hop = span / Math.max(1, cols - 1);
    let maxMag = 0.0001;

    for (let x = 0; x < cols; x++) {
      const start = Math.min(span, Math.floor(x * hop));
      for (let i = 0; i < fftSize; i++) {
        const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
        real[i] = (channel[start + i] || 0) * w;
        imag[i] = 0;
      }
      fftMagnitude(real, imag);
      for (let b = 0; b < binCount; b++) {
        const bin = minBin + b;
        const mag = Math.sqrt(real[bin] * real[bin] + imag[bin] * imag[bin]);
        magGrid[x * binCount + b] = mag;
        if (mag > maxMag) maxMag = mag;
      }
    }

    const scaleBoost = afspMeta ? 4 : 12;
    const logDenom = Math.log1p(maxMag * scaleBoost);
    for (let x = 0; x < cols; x++) {
      for (let b = 0; b < binCount; b++) {
        const norm = Math.log1p(magGrid[x * binCount + b] * scaleBoost) / logDenom;
        const row = binCount - 1 - b;
        const px = (row * cols + x) * 4;
        if (afspMeta) {
          // Clean grayscale contrast so hidden pictures read clearly
          const v = Math.min(255, Math.round(Math.pow(norm, 1.1) * 255));
          imgData.data[px] = v;
          imgData.data[px + 1] = v;
          imgData.data[px + 2] = v;
          imgData.data[px + 3] = 255;
        } else {
          // High-contrast blue -> cyan -> white palette for general audio
          const r = Math.min(255, Math.round(Math.pow(norm, 2.2) * 255));
          const g = Math.min(255, Math.round(Math.pow(norm, 1.15) * 235));
          const bCol = Math.min(255, Math.round(Math.pow(norm, 0.7) * 255));
          imgData.data[px] = r;
          imgData.data[px + 1] = g;
          imgData.data[px + 2] = bCol;
          imgData.data[px + 3] = 255;
        }
      }
    }

    const off = document.createElement('canvas');
    off.width = cols;
    off.height = binCount;
    const offCtx = off.getContext('2d');
    if (offCtx) {
      offCtx.putImageData(imgData, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, 0, 0, width, height);
    }
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not save audio picture.'))),
      'image/png'
    );
  });

  return {
    name: `${getStem(node.name)}-${mode === 'wave' ? 'wave' : 'sound-picture'}.png`,
    mime: 'image/png',
    data: new Uint8Array(await blob.arrayBuffer()),
    kind: 'image',
    note:
      mode === 'spectrum'
        ? afspMeta
          ? 'Decoded the hidden picture directly from the sound waves! Tip: pick "Restore Original Photo / File" to get the exact original image back.'
          : 'Brighter areas show stronger sound pitches from bottom (low) to top (high).'
        : 'Shows how loud your audio is from start to finish.',
  };
}

// 7. Any File -> Glitch Sound (.wav)
export async function convertAnyFileToWavGlitch(
  node: VfsNode,
  durationSec = 6
): Promise<ConversionResult> {
  const raw = node.data ?? new Uint8Array(0);
  const sampleRate = 16000;
  const maxSamples = Math.min(Math.max(sampleRate * 2, raw.length), sampleRate * durationSec);
  const samples = new Float32Array(maxSamples);
  if (raw.length > 0) {
    for (let i = 0; i < maxSamples; i++) {
      const b = raw[i % raw.length];
      samples[i] = (b / 127.5 - 1) * 0.65;
    }
  }
  const extra = maybeBuildAfwdChunk(node);
  return {
    name: `${getStem(node.name)}-sound.wav`,
    mime: 'audio/wav',
    data: encodeMonoWav(samples, sampleRate, extra),
    kind: 'audio',
    note:
      extra.length > 0
        ? `Turned ${node.name} into a retro glitch sound. Pick "Restore Original Photo / File" on this .wav anytime to get it back.`
        : `Turned ${node.name} into a retro glitch sound.`,
  };
}

// 7b. Any File -> Secret Sound (.wav) (lossless round-trip inside PCM samples!)
export async function convertAnyFileToSecretWav(node: VfsNode): Promise<ConversionResult> {
  const raw = node.data ?? new Uint8Array(0);
  const payload = buildAfwdPayload(node.name, raw);
  const sampleRate = 44100;
  const wav = encodeRawPcmAsWav(payload, sampleRate);
  const duration = Math.max(0.1, payload.byteLength / 2 / sampleRate);

  return {
    name: `${getStem(node.name)}-secret.wav`,
    mime: 'audio/wav',
    data: wav,
    kind: 'audio',
    note: `Exact copy hidden inside a ${duration.toFixed(1)}s lossless .wav file. Pick "Restore Original Photo / File" to get ${node.name} back anytime.`,
  };
}

// 7c. Secret Sound (.wav) -> Original File
export async function recoverFileFromSecretWav(node: VfsNode): Promise<ConversionResult> {
  const raw = node.data ?? new Uint8Array(0);
  const parsed = parseWavFile(raw);
  if (!parsed) {
    throw new Error('Could not read this .wav file. Make sure it is a standard uncompressed .wav.');
  }

  // First check raw PCM sample data (from "Any File -> Secret Sound (.wav)")
  const fromPcm = parseAfwdPayload(parsed.dataBytes);
  if (fromPcm) {
    return makeRecoveredResult(fromPcm.name, fromPcm.data, 'this secret .wav');
  }

  // Next check embedded AFWD chunk (from Hidden Picture Sound / Music / Glitch Sound)
  if (parsed.afwdChunk) {
    const fromChunk = parseAfwdPayload(parsed.afwdChunk);
    if (fromChunk) {
      return makeRecoveredResult(fromChunk.name, fromChunk.data, 'this .wav file');
    }
  }

  throw new Error(
    'This .wav does not contain a saved original file. Try "Audio → Sound Picture (.png)" to view the sound visually, or pack your file with "Any File → Secret Sound (.wav)" so it can be restored later.'
  );
}

// 8. Any File -> Secret Pixel Photo (.png) (lossless round-trip!)
// Format: 4-byte magic 'AFPX' + 4-byte payload length + 1-byte name length + name UTF-8 + file bytes
export async function convertAnyFileToPixelPng(node: VfsNode): Promise<ConversionResult> {
  const raw = node.data ?? new Uint8Array(0);
  const nameBytes = new TextEncoder().encode(getBaseName(node.name)).slice(0, 255);
  const headerLen = 9 + nameBytes.length;
  const totalBytes = headerLen + raw.length;
  const payload = new Uint8Array(totalBytes);
  payload[0] = 0x41; // A
  payload[1] = 0x46; // F
  payload[2] = 0x50; // P
  payload[3] = 0x58; // X
  const view = new DataView(payload.buffer);
  view.setUint32(4, raw.length, false);
  payload[8] = nameBytes.length;
  payload.set(nameBytes, 9);
  payload.set(raw, headerLen);

  const pixelCount = Math.ceil(totalBytes / 3);
  const side = Math.max(1, Math.ceil(Math.sqrt(pixelCount)));
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare pixel canvas.');

  const imgData = ctx.createImageData(side, side);
  for (let i = 0; i < side * side; i++) {
    const src = i * 3;
    const dst = i * 4;
    imgData.data[dst] = src < totalBytes ? payload[src] : 0;
    imgData.data[dst + 1] = src + 1 < totalBytes ? payload[src + 1] : 0;
    imgData.data[dst + 2] = src + 2 < totalBytes ? payload[src + 2] : 0;
    imgData.data[dst + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not save pixel photo.'))),
      'image/png'
    );
  });

  return {
    name: `${getStem(node.name)}-secret.png`,
    mime: 'image/png',
    data: new Uint8Array(await blob.arrayBuffer()),
    kind: 'image',
    note: `Exact copy hidden inside a ${side}×${side} PNG. Pick "Secret Pixel Photo → Original File" to get ${node.name} back anytime.`,
  };
}

// 9. Secret Pixel Photo (.png) -> Original File
export async function recoverFileFromPixelPng(node: VfsNode): Promise<ConversionResult> {
  const img = await loadImageFromNode(node);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not read pixel photo.');
  ctx.drawImage(img, 0, 0);

  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const totalBytes = canvas.width * canvas.height * 3;
  const bytes = new Uint8Array(totalBytes);
  for (let i = 0; i < canvas.width * canvas.height; i++) {
    const src = i * 4;
    const dst = i * 3;
    bytes[dst] = pixels[src];
    bytes[dst + 1] = pixels[src + 1];
    bytes[dst + 2] = pixels[src + 2];
  }

  if (
    bytes.length < 9 ||
    bytes[0] !== 0x41 ||
    bytes[1] !== 0x46 ||
    bytes[2] !== 0x50 ||
    bytes[3] !== 0x58
  ) {
    throw new Error('This photo was not created with "Any File → Secret Pixel Photo".');
  }

  const view = new DataView(bytes.buffer);
  const fileLen = view.getUint32(4, false);
  const nameLen = bytes[8];
  const headerLen = 9 + nameLen;
  if (headerLen + fileLen > bytes.length) {
    throw new Error('The hidden data inside this photo looks damaged.');
  }

  const name = new TextDecoder().decode(bytes.subarray(9, headerLen)) || 'recovered-file';
  const out = bytes.slice(headerLen, headerLen + fileLen);
  return makeRecoveredResult(name, out, 'this pixel photo');
}
