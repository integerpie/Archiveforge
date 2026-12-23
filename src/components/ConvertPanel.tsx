import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FolderPlus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { VfsNode } from '../types/filesystem';
import {
  ConversionKind,
  ConversionResult,
  VideoMotion,
  convertAnyFileToPixelPng,
  convertAnyFileToSecretWav,
  convertAnyFileToWavGlitch,
  convertAudioToImage,
  convertImageFormat,
  convertImageToAscii,
  convertImageToVideo,
  convertImageToWavHidden,
  convertImageToWavMelody,
  getConversionOptions,
  recoverFileFromPixelPng,
  recoverFileFromSecretWav,
} from '../utils/converters';
import {
  decodeUtf8,
  formatBytes,
  getBaseName,
  makeId,
  triggerBlobDownload,
} from '../utils/vfs';

interface ConvertPanelProps {
  activeFile: VfsNode | null;
  onAddConvertedFile: (result: ConversionResult) => void;
  onNotice: (tone: 'info' | 'success' | 'error', text: string) => void;
  standalone?: boolean;
  onBackHome?: () => void;
}

export function ConvertPanel({
  activeFile,
  onAddConvertedFile,
  onNotice,
  standalone = false,
  onBackHome,
}: ConvertPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [localFile, setLocalFile] = useState<VfsNode | null>(null);
  const [selectedKind, setSelectedKind] = useState<ConversionKind | ''>('');
  const [durationSec, setDurationSec] = useState<number>(4);
  const [videoMotion, setVideoMotion] = useState<VideoMotion>('zoom');
  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const sourceFile = localFile ?? activeFile;

  const options = useMemo(() => getConversionOptions(sourceFile), [sourceFile]);
  const selectedOption = options.find((o) => o.id === selectedKind) ?? null;

  useEffect(() => {
    setResult(null);
    setErrorText(null);
    setProgress(0);
    if (options.length > 0) {
      setSelectedKind((prev) =>
        options.some((o) => o.id === prev) ? prev : options[0].id
      );
    } else {
      setSelectedKind('');
    }
  }, [sourceFile?.path, sourceFile?.id, options]);

  // Clear local override if user selects a different file in the workspace
  useEffect(() => {
    if (activeFile) {
      setLocalFile(null);
    }
  }, [activeFile?.path]);

  const previewUrl = useMemo(() => {
    if (!result || result.kind === 'text' || result.kind === 'file') return null;
    const copy = new Uint8Array(result.data.byteLength);
    copy.set(result.data);
    return URL.createObjectURL(new Blob([copy.buffer], { type: result.mime }));
  }, [result]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const asciiPreview = useMemo(() => {
    if (!result || result.kind !== 'text') return '';
    return decodeUtf8(result.data);
  }, [result]);

  const handlePickLocalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      setLocalFile({
        id: makeId(),
        path: file.name,
        name: getBaseName(file.name),
        parentPath: '',
        kind: 'file',
        size: data.byteLength,
        data,
        lastModified: file.lastModified || Date.now(),
        source: 'file',
      });
    } catch {
      onNotice('error', 'Could not read that file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConvert = async () => {
    if (!sourceFile || !selectedKind) return;
    setIsConverting(true);
    setErrorText(null);
    setResult(null);
    setProgress(0);

    try {
      let out: ConversionResult;
      switch (selectedKind) {
        case 'image-to-video':
          out = await convertImageToVideo(sourceFile, durationSec, videoMotion, setProgress);
          break;
        case 'image-to-wav-melody':
          out = await convertImageToWavMelody(sourceFile, durationSec);
          break;
        case 'image-to-wav-hidden':
          out = await convertImageToWavHidden(sourceFile, durationSec);
          break;
        case 'image-to-ascii':
          out = await convertImageToAscii(sourceFile);
          break;
        case 'image-to-png':
          out = await convertImageFormat(sourceFile, 'png');
          break;
        case 'image-to-jpg':
          out = await convertImageFormat(sourceFile, 'jpg');
          break;
        case 'image-to-webp':
          out = await convertImageFormat(sourceFile, 'webp');
          break;
        case 'audio-to-wave-png':
          out = await convertAudioToImage(sourceFile, 'wave');
          break;
        case 'audio-to-spectrum-png':
          out = await convertAudioToImage(sourceFile, 'spectrum');
          break;
        case 'file-to-wav-glitch':
          out = await convertAnyFileToWavGlitch(sourceFile, durationSec);
          break;
        case 'file-to-secret-wav':
          out = await convertAnyFileToSecretWav(sourceFile);
          break;
        case 'wav-to-file':
          out = await recoverFileFromSecretWav(sourceFile);
          break;
        case 'file-to-pixel-png':
          out = await convertAnyFileToPixelPng(sourceFile);
          break;
        case 'pixel-png-to-file':
          out = await recoverFileFromPixelPng(sourceFile);
          break;
      }
      setResult(out);
      onNotice('success', `Ready: ${out.name} (${formatBytes(out.data.byteLength)})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong while converting.';
      setErrorText(msg);
      onNotice('error', msg);
    } finally {
      setIsConverting(false);
      setProgress(0);
    }
  };

  const handleDownloadResult = () => {
    if (!result) return;
    const copy = new Uint8Array(result.data.byteLength);
    copy.set(result.data);
    triggerBlobDownload(new Blob([copy.buffer], { type: result.mime }), result.name);
    onNotice('info', `Downloaded ${result.name}`);
  };

  const needsDuration =
    selectedKind === 'image-to-video' ||
    selectedKind === 'image-to-wav-melody' ||
    selectedKind === 'image-to-wav-hidden' ||
    selectedKind === 'file-to-wav-glitch';

  const body = (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={handlePickLocalFile}
      />

      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 mb-1">
            Convert Weird Files
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Turn photos into music, videos, or secret sounds, turn audio back into pictures, or hide any file and restore it later.
          </p>
        </div>
        {standalone && onBackHome && (
          <button
            type="button"
            onClick={onBackHome}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Back
          </button>
        )}
      </div>

      {/* Source File Picker */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700">1. Pick a File</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            {sourceFile ? 'Pick different' : 'Choose file'}
          </button>
        </div>
        {sourceFile ? (
          <div className="text-xs text-slate-700 truncate">
            <span className="font-mono font-medium text-slate-900">{sourceFile.name}</span>
            <span className="text-slate-500"> · {formatBytes(sourceFile.size)}</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-5 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 hover:border-blue-500 hover:text-blue-700 transition-colors cursor-pointer"
          >
            Tap to pick a photo, audio clip, or any file from your device
          </button>
        )}
      </div>

      {/* Conversion Options */}
      {sourceFile && options.length > 0 && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="convert-target-select"
              className="block text-xs font-semibold text-slate-700"
            >
              2. Turn It Into
            </label>
            <select
              id="convert-target-select"
              value={selectedKind}
              onChange={(e) => {
                setSelectedKind(e.target.value as ConversionKind);
                setResult(null);
                setErrorText(null);
              }}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-blue-500"
            >
              {options.some((o) => o.category === 'weird') && (
                <optgroup label="Fun & Weird Conversions">
                  {options
                    .filter((o) => o.category === 'weird')
                    .map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                </optgroup>
              )}
              {options.some((o) => o.category === 'format') && (
                <optgroup label="Normal Format Switch">
                  {options
                    .filter((o) => o.category === 'format')
                    .map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>
            {selectedOption && (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {selectedOption.summary}
              </p>
            )}
          </div>

          {needsDuration && (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="convert-duration"
                  className="block text-[11px] font-medium text-slate-600"
                >
                  Length
                </label>
                <select
                  id="convert-duration"
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-500"
                >
                  <option value={3}>3 seconds</option>
                  <option value={4}>4 seconds</option>
                  <option value={6}>6 seconds</option>
                  <option value={10}>10 seconds</option>
                </select>
              </div>

              {selectedKind === 'image-to-video' && (
                <div className="space-y-1">
                  <label
                    htmlFor="convert-motion"
                    className="block text-[11px] font-medium text-slate-600"
                  >
                    Camera move
                  </label>
                  <select
                    id="convert-motion"
                    value={videoMotion}
                    onChange={(e) => setVideoMotion(e.target.value as VideoMotion)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-500"
                  >
                    <option value="zoom">Slow zoom in</option>
                    <option value="pan">Gentle slide</option>
                    <option value="still">Still photo</option>
                  </select>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={isConverting}
            onClick={handleConvert}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-600 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <RefreshCw
              className={`w-4 h-4 ${isConverting ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {isConverting
              ? progress > 0
                ? `Converting... ${progress}%`
                : 'Converting...'
              : 'Convert Now'}
          </button>

          {isConverting && progress > 0 && (
            <progress
              value={progress}
              max={100}
              className="w-full h-2 rounded-full overflow-hidden accent-blue-600"
            />
          )}
        </div>
      )}

      {errorText && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-700">
          {errorText}
        </div>
      )}

      {/* Result Preview */}
      {result && (
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
          <div className="text-xs">
            <div className="font-mono font-semibold text-slate-900 truncate">
              {result.name}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              Done · {formatBytes(result.data.byteLength)}
            </div>
          </div>

          {result.note && (
            <p className="text-[11px] text-slate-600 leading-relaxed">{result.note}</p>
          )}

          {result.kind === 'image' && previewUrl && (
            <img
              src={previewUrl}
              alt={result.name}
              className="w-full max-h-60 object-contain rounded border border-slate-100 bg-slate-50"
            />
          )}

          {result.kind === 'audio' && previewUrl && (
            <audio controls src={previewUrl} className="w-full h-10" />
          )}

          {result.kind === 'video' && previewUrl && (
            <video
              controls
              playsInline
              src={previewUrl}
              className="w-full max-h-60 rounded border border-slate-100 bg-black"
            />
          )}

          {result.kind === 'text' && (
            <pre className="w-full max-h-48 overflow-auto p-2.5 bg-slate-950 text-slate-100 text-[7px] leading-[7px] font-mono rounded">
              {asciiPreview}
            </pre>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDownloadResult}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download
            </button>
            <button
              type="button"
              onClick={() => onAddConvertedFile(result)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              Save to List
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (standalone) {
    return (
      <div className="flex-1 flex items-start justify-center p-4 sm:p-8 bg-slate-50 overflow-y-auto">
        <div className="w-full max-w-lg border border-slate-200 rounded-xl p-5 sm:p-6 bg-white">
          {body}
        </div>
      </div>
    );
  }

  return <div className="flex-1 lg:overflow-y-auto p-4">{body}</div>;
}
