import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FileImage,
  FolderOutput,
  Layers,
  Package,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CompressionLevel,
  InspectorTab,
  VfsNode,
  ZipBuildOptions,
  ZipScope,
} from '../types/filesystem';
import {
  computeFolderStats,
  decodeUtf8,
  encodeUtf8,
  formatBytes,
  getDescendantNodes,
  isHeavyDevPath,
  isImageNode,
  isSystemJunkPath,
  isTextNode,
  mimeFromFilename,
} from '../utils/vfs';
import { ConversionResult } from '../utils/converters';
import { ConvertPanel } from './ConvertPanel';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  allNodes: VfsNode[];
  currentFolder: string;
  selectedPaths: Set<string>;
  activeFile: VfsNode | null;
  onSaveFileContent: (path: string, newData: Uint8Array) => void;
  onDownloadSingleFile: (node: VfsNode) => void;
  onCopyFileText: (node: VfsNode) => void;
  onStripJunk: () => void;
  onStripHeavyFolders: () => void;
  onRemoveEmptyFolders: () => void;
  onFlattenWorkspace: (separator: string) => void;
  onAppendTxtToExtensions: (extensions: string[]) => void;
  onExportMergedBundle: (format: 'md' | 'txt', includeBinaryBase64?: boolean) => void;
  onCopyMergedBundle: (includeBinaryBase64?: boolean) => void;
  onExportBinaryBundle: (format: 'txt' | 'json', maxPartMB: number) => void;
  onExportContactSheet: () => void;
  onExportToDeviceFolder: () => void;
  onDownloadAllSeparately: () => void;
  onDeletePaths: (paths: string[]) => void;
  onAddConvertedFile: (result: ConversionResult) => void;
  onNotice: (tone: 'info' | 'success' | 'error', text: string) => void;
  onBuildZip: (options: ZipBuildOptions) => Promise<{ finalBytes: number; rawBytes: number } | null>;
}

export function InspectorPanel({
  activeTab,
  onChangeTab,
  allNodes,
  currentFolder,
  selectedPaths,
  activeFile,
  onSaveFileContent,
  onDownloadSingleFile,
  onCopyFileText,
  onStripJunk,
  onStripHeavyFolders,
  onRemoveEmptyFolders,
  onFlattenWorkspace,
  onAppendTxtToExtensions,
  onExportMergedBundle,
  onCopyMergedBundle,
  onExportBinaryBundle,
  onExportContactSheet,
  onExportToDeviceFolder,
  onDownloadAllSeparately,
  onDeletePaths,
  onAddConvertedFile,
  onNotice,
  onBuildZip,
}: InspectorPanelProps) {
  // Editor state
  const [editorDraft, setEditorDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Prep state
  const [flattenSeparator, setFlattenSeparator] = useState('__');
  const [extInput, setExtInput] = useState('.env, .sh, .bat, .ts, .tsx');
  const [bundleSplitMB, setBundleSplitMB] = useState<number>(4);
  const [includeBinaryInMerge, setIncludeBinaryInMerge] = useState(false);

  // Zip Builder state
  const [zipName, setZipName] = useState('modified-bundle.zip');
  const [zipScope, setZipScope] = useState<ZipScope>('workspace');
  const [compression, setCompression] = useState<CompressionLevel>('balanced');
  const [preserveNestedFolders, setPreserveNestedFolders] = useState(true);
  const [includeEmptyFolders, setIncludeEmptyFolders] = useState(true);
  const [stripSystemJunk, setStripSystemJunk] = useState(true);
  const [isZipping, setIsZipping] = useState(false);
  const [lastZipStats, setLastZipStats] = useState<{
    finalBytes: number;
    rawBytes: number;
  } | null>(null);

  const activeIsText = activeFile ? isTextNode(activeFile) : false;
  const activeIsImage = activeFile ? isImageNode(activeFile) : false;

  const originalText = useMemo(() => {
    if (!activeFile || !activeIsText) return '';
    return decodeUtf8(activeFile.data);
  }, [activeFile, activeIsText]);

  useEffect(() => {
    setEditorDraft(originalText);
  }, [activeFile?.path, originalText]);

  const imageUrl = useMemo(() => {
    if (!activeFile || !activeIsImage || !activeFile.data) return null;
    const copy = new Uint8Array(activeFile.data.byteLength);
    copy.set(activeFile.data);
    const blob = new Blob([copy.buffer], { type: mimeFromFilename(activeFile.name) });
    return URL.createObjectURL(blob);
  }, [activeFile, activeIsImage]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  // Automatically switch zip scope to selected if user has items checked
  useEffect(() => {
    if (selectedPaths.size > 0 && zipScope === 'workspace') {
      setZipScope('selected');
    } else if (selectedPaths.size === 0 && zipScope === 'selected') {
      setZipScope('workspace');
    }
  }, [selectedPaths.size, zipScope]);

  const isDirty = activeIsText && editorDraft !== originalText;

  // Workspace diagnostics for Upload Prep
  const junkCount = useMemo(
    () => allNodes.filter((n) => isSystemJunkPath(n.path)).length,
    [allNodes]
  );
  const heavyCount = useMemo(
    () => allNodes.filter((n) => isHeavyDevPath(n.path)).length,
    [allNodes]
  );
  const emptyFolderCount = useMemo(() => {
    const folders = allNodes.filter((n) => n.kind === 'folder');
    return folders.filter(
      (folder) => !allNodes.some((other) => other.parentPath === folder.path)
    ).length;
  }, [allNodes]);

  const scopedFiles = useMemo(() => {
    const base =
      selectedPaths.size > 0 ? getDescendantNodes(allNodes, selectedPaths) : allNodes;
    return base.filter((n) => n.kind === 'file');
  }, [allNodes, selectedPaths]);

  const textFiles = useMemo(
    () => scopedFiles.filter((n) => isTextNode(n)),
    [scopedFiles]
  );

  const binaryFiles = useMemo(
    () => scopedFiles.filter((n) => !isTextNode(n)),
    [scopedFiles]
  );

  const imageFiles = useMemo(
    () => scopedFiles.filter((n) => isImageNode(n)),
    [scopedFiles]
  );

  const textTotalSize = useMemo(
    () => textFiles.reduce((sum, f) => sum + f.size, 0),
    [textFiles]
  );

  const binaryTotalSize = useMemo(
    () => binaryFiles.reduce((sum, f) => sum + f.size, 0),
    [binaryFiles]
  );

  const estimatedMergedBytes = useMemo(() => {
    const textPart =
      textTotalSize + textFiles.reduce((sum, f) => sum + f.path.length + 24, 0);
    if (binaryFiles.length === 0) return textPart;
    if (!includeBinaryInMerge) {
      const manifestPart = binaryFiles.reduce((sum, f) => sum + f.path.length + 48, 80);
      return textPart + manifestPart;
    }
    const base64Part = binaryFiles.reduce(
      (sum, f) => sum + Math.ceil(f.size / 3) * 4 + f.path.length + 88,
      96
    );
    return textPart + base64Part;
  }, [textFiles, textTotalSize, binaryFiles, includeBinaryInMerge]);

  const biggestFiles = useMemo(
    () =>
      [...scopedFiles]
        .sort((a, b) => b.size - a.size)
        .slice(0, 3),
    [scopedFiles]
  );

  const zipPreviewStats = useMemo(() => {
    if (zipScope === 'workspace') {
      return computeFolderStats(allNodes, '');
    }
    if (zipScope === 'currentFolder') {
      return computeFolderStats(allNodes, currentFolder);
    }
    const subset = getDescendantNodes(allNodes, selectedPaths);
    return computeFolderStats(subset, '');
  }, [allNodes, currentFolder, selectedPaths, zipScope]);

  const supportsDirectoryPicker =
    typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const handleSave = () => {
    if (!activeFile) return;
    onSaveFileContent(activeFile.path, encodeUtf8(editorDraft));
  };

  const handleBuildZipClick = async () => {
    setIsZipping(true);
    try {
      const res = await onBuildZip({
        archiveName: zipName.trim() || 'archive.zip',
        scope: zipScope,
        compression,
        preserveNestedFolders,
        includeEmptyFolders,
        stripSystemJunk,
      });
      if (res) setLastZipStats(res);
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <aside className="w-full lg:w-[390px] border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50/70 flex flex-col flex-1 lg:flex-initial shrink-0">
      {/* Segmented Inspector Tabs (Desktop; mobile uses top switcher bar) */}
      <div className="hidden lg:block p-3 border-b border-slate-200 bg-white">
        <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeTab('editor')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'editor'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('prep')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'prep'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Upload
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('zip')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'zip'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Make .zip
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('convert')}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'convert'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Convert
          </button>
        </div>
      </div>

      {/* Tab 1: File Editor & Preview */}
      {activeTab === 'editor' && (
        <div className="flex-1 flex flex-col min-h-0 p-4 gap-3 lg:overflow-y-auto">
          {!activeFile ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-12">
              <FileCode2 className="w-8 h-8 text-slate-300 mb-3" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-800 mb-1">No file selected</p>
              <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
                Click any file in the table to inspect, edit its text directly, copy its content, or download it individually.
              </p>
            </div>
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <h2 className="text-sm font-semibold text-slate-900 truncate">
                    {activeFile.name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => onDownloadSingleFile(activeFile)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download
                  </button>
                </div>
                <p className="text-[11px] font-mono text-slate-500 break-all">
                  {activeFile.path} · {formatBytes(activeFile.size)}
                  {isDirty ? ' · Unsaved edits' : ''}
                </p>
              </div>

              {activeIsText ? (
                <div className="flex-1 flex flex-col min-h-[280px] bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
                    <span className="text-[11px] font-medium text-slate-500">
                      Text Editor
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onCopyFileText(activeFile);
                          setCopiedId(activeFile.id);
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 rounded hover:bg-slate-200/60 cursor-pointer"
                      >
                        {copiedId === activeFile.id ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedId === activeFile.id ? 'Copied' : 'Copy'}
                      </button>
                      {isDirty && (
                        <button
                          type="button"
                          onClick={() => setEditorDraft(originalText)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 rounded hover:bg-slate-200/60 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Revert
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!isDirty}
                        onClick={handleSave}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Save className="w-3 h-3" />
                        Save
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={editorDraft}
                    onChange={(e) => setEditorDraft(e.target.value)}
                    spellCheck={false}
                    className="flex-1 w-full p-3 text-xs font-mono leading-relaxed text-slate-800 bg-white resize-none focus:outline-none"
                  />
                </div>
              ) : activeIsImage && imageUrl ? (
                <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col items-center justify-center gap-3">
                  <img
                    src={imageUrl}
                    alt={activeFile.name}
                    className="max-h-72 max-w-full object-contain rounded border border-slate-100 bg-slate-50"
                  />
                  <span className="text-xs text-slate-500">
                    Image preview · {formatBytes(activeFile.size)}
                  </span>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg p-6 text-center">
                  <p className="text-xs font-medium text-slate-700 mb-1">Preview Not Available</p>
                  <p className="text-xs text-slate-500 mb-4">
                    This file cannot be edited as text, but you can rename it, move it, put it in a .zip, or download it.
                  </p>
                  <button
                    type="button"
                    onClick={() => onDownloadSingleFile(activeFile)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download File
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab 2: Platform Upload Prep */}
      {activeTab === 'prep' && (
        <div className="flex-1 lg:overflow-y-auto p-4 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-1">
              Make Files Ready to Upload
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Turn zipped folders or 40+ stickers into simple files you can upload anywhere.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">1. Clean Up Extra Junk</div>
            <button
              type="button"
              disabled={junkCount === 0}
              onClick={onStripJunk}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs bg-white border border-slate-200 rounded-lg hover:border-slate-300 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                <Trash2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Remove hidden Mac/Windows junk
              </span>
              <span className="font-mono tabular-nums text-slate-500">{junkCount} found</span>
            </button>

            <button
              type="button"
              disabled={heavyCount === 0}
              onClick={onStripHeavyFolders}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs bg-white border border-slate-200 rounded-lg hover:border-slate-300 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                <Trash2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Remove huge build folders (node_modules, .git)
              </span>
              <span className="font-mono tabular-nums text-slate-500">{heavyCount} found</span>
            </button>

            <button
              type="button"
              disabled={emptyFolderCount === 0}
              onClick={onRemoveEmptyFolders}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs bg-white border border-slate-200 rounded-lg hover:border-slate-300 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                <Trash2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Remove empty folders
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {emptyFolderCount} found
              </span>
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              2. Take Files Out of All Folders
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Some websites block folders. Move every file to the top level so you can upload them easily.
            </p>
            <div className="flex items-center gap-2">
              <select
                aria-label="How to name files after removing folders"
                value={flattenSeparator}
                onChange={(e) => setFlattenSeparator(e.target.value)}
                className="flex-1 px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-500"
              >
                <option value="__">Keep folder name (src__app.ts)</option>
                <option value="-">Short folder name (src-app.ts)</option>
                <option value="">File name only (app.ts)</option>
              </select>
              <button
                type="button"
                disabled={allNodes.length === 0}
                onClick={() => onFlattenWorkspace(flattenSeparator)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                Remove Folders
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              3. Rename Blocked File Types
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Add <span className="font-mono text-slate-700">.txt</span> to the end of file names if a website refuses to accept them.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={extInput}
                onChange={(e) => setExtInput(e.target.value)}
                placeholder=".env, .ts, .tsx, .sh"
                className="flex-1 px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                disabled={allNodes.length === 0}
                onClick={() => {
                  const list = extInput
                    .split(',')
                    .map((s) => s.trim().replace(/^\./, '').toLowerCase())
                    .filter(Boolean);
                  if (list.length > 0) onAppendTxtToExtensions(list);
                }}
                className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Add .txt
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-700">
                4. Pack 40+ Moving Stickers &amp; Images
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                {binaryFiles.length} files · {formatBytes(binaryTotalSize)}
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Use <span className="font-semibold text-slate-700">Pack into .txt</span> to keep every moving GIF &amp; WebP animation and folder name 100% intact in 1 uploadable file (or a few small parts).
            </p>
            <div className="flex items-center gap-2">
              <label
                htmlFor="bundle-split-select"
                className="text-[11px] text-slate-600 whitespace-nowrap"
              >
                Max file size
              </label>
              <select
                id="bundle-split-select"
                value={bundleSplitMB}
                onChange={(e) => setBundleSplitMB(Number(e.target.value))}
                className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-500"
              >
                <option value={0}>Keep everything in 1 file</option>
                <option value={4}>Split if over 4 MB (recommended)</option>
                <option value={8}>Split if over 8 MB</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={binaryFiles.length === 0}
                onClick={() => onExportBinaryBundle('txt', bundleSplitMB)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Package className="w-3.5 h-3.5" aria-hidden="true" />
                Pack into .txt
              </button>
              <button
                type="button"
                disabled={binaryFiles.length === 0}
                onClick={() => onExportBinaryBundle('json', bundleSplitMB)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Package className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Pack into .json
              </button>
            </div>
            <button
              type="button"
              disabled={imageFiles.length === 0}
              onClick={onExportContactSheet}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <FileImage className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              Save Still Preview Grid (.png · {imageFiles.length})
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              5. Save or Combine All Files
            </div>
            {supportsDirectoryPicker && (
              <button
                type="button"
                disabled={allNodes.length === 0}
                onClick={onExportToDeviceFolder}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors cursor-pointer"
              >
                <FolderOutput className="w-4 h-4" aria-hidden="true" />
                Save Real Folders to Your Device
              </button>
            )}
            <button
              type="button"
              disabled={scopedFiles.length === 0}
              onClick={onDownloadAllSeparately}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download Every File One by One ({scopedFiles.length})
            </button>
            <label className="flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBinaryInMerge}
                onChange={(e) => setIncludeBinaryInMerge(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Also pack images &amp; stickers inside the combined file
            </label>
            {scopedFiles.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Text files ({textFiles.length})</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {formatBytes(textTotalSize)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Images &amp; other ({binaryFiles.length})</span>
                  <span className="font-mono tabular-nums text-slate-800">
                    {includeBinaryInMerge
                      ? `${formatBytes(Math.ceil((binaryTotalSize / 3) * 4))} packed`
                      : 'list only'}
                  </span>
                </div>
                <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between font-medium text-slate-900">
                  <span>Estimated .md size</span>
                  <span className="font-mono tabular-nums">
                    {formatBytes(estimatedMergedBytes)}
                  </span>
                </div>
                {biggestFiles.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1">
                    <div className="text-[11px] font-medium text-slate-500">
                      Biggest files
                    </div>
                    {biggestFiles.map((file) => (
                      <div
                        key={file.path}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="font-mono text-slate-700 truncate" title={file.path}>
                          {file.name}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono tabular-nums text-slate-500">
                            {formatBytes(file.size)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onDeletePaths([file.path])}
                            title={`Remove ${file.name}`}
                            aria-label={`Remove ${file.name}`}
                            className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={scopedFiles.length === 0}
                onClick={() => onExportMergedBundle('md', includeBinaryInMerge)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Combine to .md
              </button>
              <button
                type="button"
                disabled={scopedFiles.length === 0}
                onClick={() => onExportMergedBundle('txt', includeBinaryInMerge)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Combine to .txt
              </button>
            </div>
            <button
              type="button"
              disabled={scopedFiles.length === 0}
              onClick={() => onCopyMergedBundle(includeBinaryInMerge)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy Everything to Clipboard
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: Zip Builder */}
      {activeTab === 'zip' && (
        <div className="flex-1 lg:overflow-y-auto p-4 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-1">
              Make a .zip File
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pack any file, selected items, or folders inside folders into a clean <span className="font-mono">.zip</span> file.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Zip File Name
            </label>
            <input
              type="text"
              value={zipName}
              onChange={(e) => setZipName(e.target.value)}
              placeholder="archive.zip"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              What to Include
            </label>
            <div className="space-y-1.5">
              <label className="flex items-center justify-between px-3 py-2 text-xs bg-white border border-slate-200 rounded-md cursor-pointer hover:border-slate-300">
                <span className="flex items-center gap-2 text-slate-800">
                  <input
                    type="radio"
                    name="zipScope"
                    checked={zipScope === 'workspace'}
                    onChange={() => setZipScope('workspace')}
                    className="text-blue-600"
                  />
                  Everything
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {computeFolderStats(allNodes, '').fileCount} files
                </span>
              </label>

              <label className="flex items-center justify-between px-3 py-2 text-xs bg-white border border-slate-200 rounded-md cursor-pointer hover:border-slate-300">
                <span className="flex items-center gap-2 text-slate-800 truncate">
                  <input
                    type="radio"
                    name="zipScope"
                    checked={zipScope === 'currentFolder'}
                    onChange={() => setZipScope('currentFolder')}
                    className="text-blue-600"
                  />
                  <span className="truncate">
                    Current Folder ({currentFolder || 'Top'})
                  </span>
                </span>
                <span className="font-mono tabular-nums text-slate-500 shrink-0">
                  {computeFolderStats(allNodes, currentFolder).fileCount} files
                </span>
              </label>

              <label
                className={`flex items-center justify-between px-3 py-2 text-xs bg-white border border-slate-200 rounded-md ${
                  selectedPaths.size === 0
                    ? 'opacity-50 cursor-not-allowed'
                    : 'cursor-pointer hover:border-slate-300'
                }`}
              >
                <span className="flex items-center gap-2 text-slate-800">
                  <input
                    type="radio"
                    name="zipScope"
                    disabled={selectedPaths.size === 0}
                    checked={zipScope === 'selected'}
                    onChange={() => setZipScope('selected')}
                    className="text-blue-600"
                  />
                  Only Checked Items
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {selectedPaths.size} checked
                </span>
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              File Size vs Speed
            </label>
            <select
              value={compression}
              onChange={(e) => setCompression(e.target.value as CompressionLevel)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-blue-500"
            >
              <option value="store">Fastest (No shrinking)</option>
              <option value="balanced">Normal (Recommended)</option>
              <option value="maximum">Smallest File Size (Slower)</option>
            </select>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200">
            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveNestedFolders}
                onChange={(e) => setPreserveNestedFolders(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Keep folders inside folders
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeEmptyFolders}
                disabled={!preserveNestedFolders}
                onChange={(e) => setIncludeEmptyFolders(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 disabled:opacity-40"
              />
              Keep empty folders
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={stripSystemJunk}
                onChange={(e) => setStripSystemJunk(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Skip hidden Mac/Windows junk
            </label>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-600">
              <span>Total files</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {zipPreviewStats.fileCount}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Folder levels deep</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {zipPreviewStats.maxDepth} levels
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <span>Original size</span>
              <span className="font-mono tabular-nums font-medium text-slate-900">
                {formatBytes(zipPreviewStats.totalSize)}
              </span>
            </div>
            {lastZipStats && (
              <div className="pt-2 mt-2 border-t border-slate-100 flex items-center justify-between text-emerald-700">
                <span>Zip file size</span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatBytes(lastZipStats.finalBytes)}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={isZipping || (zipPreviewStats.fileCount === 0 && zipPreviewStats.folderCount === 0)}
            onClick={handleBuildZipClick}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <FileArchive className="w-4 h-4" aria-hidden="true" />
            {isZipping ? 'Creating .zip...' : 'Download .zip'}
          </button>
        </div>
      )}

      {/* Tab 4: Weird File Converter */}
      {activeTab === 'convert' && (
        <ConvertPanel
          activeFile={activeFile}
          onAddConvertedFile={onAddConvertedFile}
          onNotice={onNotice}
        />
      )}
    </aside>
  );
}
