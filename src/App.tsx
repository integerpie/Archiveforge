import { useCallback, useRef, useState } from 'react';
import { CheckCircle2, Info, Upload, X, AlertCircle } from 'lucide-react';
import {
  InspectorTab,
  NoticeMessage,
  SortDirection,
  SortField,
  VfsNode,
  ZipBuildOptions,
} from './types/filesystem';
import {
  buildBinaryAssetBundles,
  buildImageContactSheets,
  buildMergedTextBundle,
  buildZipArchive,
  createSampleWorkspace,
  decodeUtf8,
  deletePaths,
  encodeUtf8,
  exportTreeToDeviceDirectory,
  filesFromInputList,
  flattenNodes,
  formatBytes,
  getBaseName,
  getDescendantNodes,
  getExtension,
  getParentPath,
  isHeavyDevPath,
  isSystemJunkPath,
  joinPath,
  makeId,
  mergeNodesIntoWorkspace,
  mimeFromFilename,
  nodesFromDataTransfer,
  parseZipFile,
  renameOrMoveNode,
  triggerBlobDownload,
} from './utils/vfs';
import { TopBar } from './components/TopBar';
import { EmptyDropzone } from './components/EmptyDropzone';
import { FolderTree } from './components/FolderTree';
import { FileTable } from './components/FileTable';
import { InspectorPanel } from './components/InspectorPanel';
import { ConvertPanel } from './components/ConvertPanel';
import { PromptDialog } from './components/PromptDialog';
import { ConversionResult } from './utils/converters';

export default function App() {
  const [nodes, setNodes] = useState<VfsNode[]>([]);
  const [currentFolder, setCurrentFolder] = useState('');
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('editor');
  const [mobileView, setMobileView] = useState<'files' | InspectorTab>('files');
  const [showStandaloneConverter, setShowStandaloneConverter] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'folder' | 'flat'>('folder');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const [dialogState, setDialogState] = useState<{
    mode: 'folder' | 'file' | null;
    targetFolder: string;
  }>({ mode: null, targetFolder: '' });

  const [isDraggingExternal, setIsDraggingExternal] = useState(false);
  const dragCounter = useRef(0);
  const touchStartRef = useRef<{ x: number; y: number; blocked: boolean } | null>(null);
  const [notice, setNotice] = useState<NoticeMessage | null>(null);

  const zipInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);

  const handleSelectTab = useCallback((tab: InspectorTab) => {
    setInspectorTab(tab);
    setMobileView(tab);
    if (tab === 'convert') {
      setShowStandaloneConverter(true);
    } else {
      setShowStandaloneConverter(false);
    }
  }, []);

  const handleMobileTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName;
    const insideEditable = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT';
    const scrollableTable = target?.closest('.overflow-x-auto') as HTMLElement | null;
    const tableCanScrollX =
      scrollableTable ? scrollableTable.scrollWidth > scrollableTable.clientWidth + 4 : false;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      blocked: insideEditable || tableCanScrollX,
    };
  };

  const handleMobileTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || touchStartRef.current.blocked || nodes.length === 0) {
      touchStartRef.current = null;
      return;
    }
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.4) return;

    const order: Array<'files' | InspectorTab> = ['files', 'editor', 'prep', 'zip', 'convert'];
    const idx = order.indexOf(mobileView);
    if (dx < 0 && idx < order.length - 1) {
      const next = order[idx + 1];
      setMobileView(next);
      if (next !== 'files') setInspectorTab(next);
    } else if (dx > 0 && idx > 0) {
      const prev = order[idx - 1];
      setMobileView(prev);
      if (prev !== 'files') setInspectorTab(prev);
    }
  };

  const showNotice = useCallback((tone: NoticeMessage['tone'], text: string) => {
    const id = makeId();
    setNotice({ id, tone, text });
    setTimeout(() => {
      setNotice((curr) => (curr?.id === id ? null : curr));
    }, 4500);
  }, []);

  const activeFile =
    activeFilePath ? nodes.find((n) => n.path === activeFilePath && n.kind === 'file') ?? null : null;

  // --- Imports ---
  const handleImportZipInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      let allIncoming: VfsNode[] = [];
      for (const file of Array.from(files)) {
        const prefix =
          nodes.length > 0 && files.length > 1
            ? joinPath(currentFolder, file.name.replace(/\.zip$/i, ''))
            : currentFolder;
        const parsed = await parseZipFile(file, prefix);
        allIncoming = allIncoming.concat(parsed);
      }
      const existingFileCount = nodes.filter((n) => n.kind === 'file').length;
      setNodes((prev) => mergeNodesIntoWorkspace(prev, allIncoming));
      const fileCount = allIncoming.filter((n) => n.kind === 'file').length;
      if (existingFileCount > 0) {
        showNotice(
          'info',
          `Added ${fileCount} files to your ${existingFileCount} existing files. Tap Start Over first to replace them.`
        );
      } else {
        showNotice('success', `Unpacked ${fileCount} files from ${files.length} archive(s).`);
      }
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? `Failed to read zip: ${err.message}` : 'Failed to read zip archive.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleImportFilesOrFolderInput = async (
    e: React.ChangeEvent<HTMLInputElement>,
    fromFolder: boolean
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    try {
      const { nodes: incoming, unpackedZipCount } = await filesFromInputList(
        fileList,
        currentFolder,
        !fromFolder
      );
      setNodes((prev) => mergeNodesIntoWorkspace(prev, incoming));
      const fileCount = incoming.filter((n) => n.kind === 'file').length;
      if (unpackedZipCount > 0) {
        showNotice('success', `Added ${fileCount} files (unpacked ${unpackedZipCount} zip archive).`);
      } else {
        showNotice('success', `Added ${fileCount} files to workspace.`);
      }
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Unable to read selected items.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleWindowDragEnter = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-vfs-path')) return;
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      dragCounter.current += 1;
      setIsDraggingExternal(true);
    }
  };

  const handleWindowDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-vfs-path')) return;
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
    }
  };

  const handleWindowDragLeave = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-vfs-path')) return;
    if (e.dataTransfer.types.includes('Files')) {
      dragCounter.current = Math.max(0, dragCounter.current - 1);
      if (dragCounter.current === 0) {
        setIsDraggingExternal(false);
      }
    }
  };

  const handleWindowDrop = async (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-vfs-path')) return;
    if (!e.dataTransfer.types.includes('Files')) return;

    e.preventDefault();
    dragCounter.current = 0;
    setIsDraggingExternal(false);

    try {
      const { nodes: incoming, unpackedZipCount } = await nodesFromDataTransfer(
        e.dataTransfer,
        currentFolder,
        true
      );
      if (incoming.length === 0) return;
      setNodes((prev) => mergeNodesIntoWorkspace(prev, incoming));
      const fileCount = incoming.filter((n) => n.kind === 'file').length;
      const folderCount = incoming.filter((n) => n.kind === 'folder').length;
      if (unpackedZipCount > 0) {
        showNotice(
          'success',
          `Imported ${fileCount} files across ${folderCount} folders (unpacked ${unpackedZipCount} zip).`
        );
      } else {
        showNotice('success', `Imported ${fileCount} files and ${folderCount} folders.`);
      }
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Failed to read dropped files or folders.'
      );
    }
  };

  // --- Workspace Mutations ---
  const handleCreateFolder = (folderName: string) => {
    const fullPath = joinPath(dialogState.targetFolder, folderName);
    const newFolder: VfsNode = {
      id: makeId(),
      path: fullPath,
      name: getBaseName(fullPath),
      parentPath: getParentPath(fullPath),
      kind: 'folder',
      size: 0,
      lastModified: Date.now(),
      source: 'created',
    };
    setNodes((prev) => mergeNodesIntoWorkspace(prev, [newFolder]));
    setCurrentFolder(fullPath);
    showNotice('success', `Created folder /${fullPath}`);
  };

  const handleCreateFile = (fileName: string, content: string) => {
    const fullPath = joinPath(dialogState.targetFolder, fileName);
    const data = encodeUtf8(content);
    const newFile: VfsNode = {
      id: makeId(),
      path: fullPath,
      name: getBaseName(fullPath),
      parentPath: getParentPath(fullPath),
      kind: 'file',
      size: data.byteLength,
      data,
      lastModified: Date.now(),
      modified: true,
      source: 'created',
    };
    setNodes((prev) => mergeNodesIntoWorkspace(prev, [newFile]));
    setActiveFilePath(fullPath);
    setInspectorTab('editor');
    showNotice('success', `Created file ${fileName}`);
  };

  const handleRenameNode = (oldPath: string, newName: string) => {
    const parent = getParentPath(oldPath);
    const newPath = joinPath(parent, newName);
    setNodes((prev) => renameOrMoveNode(prev, oldPath, newPath));
    if (activeFilePath === oldPath) {
      setActiveFilePath(newPath);
    } else if (activeFilePath && activeFilePath.startsWith(`${oldPath}/`)) {
      setActiveFilePath(`${newPath}/${activeFilePath.slice(oldPath.length + 1)}`);
    }
    if (currentFolder === oldPath) {
      setCurrentFolder(newPath);
    }
    setSelectedPaths((prev) => {
      if (!prev.has(oldPath)) return prev;
      const next = new Set(prev);
      next.delete(oldPath);
      next.add(newPath);
      return next;
    });
    showNotice('info', `Renamed to ${newName}`);
  };

  const handleMovePath = (sourcePath: string, targetFolder: string) => {
    const base = getBaseName(sourcePath);
    const newPath = joinPath(targetFolder, base);
    if (newPath === sourcePath || newPath.startsWith(`${sourcePath}/`)) return;
    setNodes((prev) => renameOrMoveNode(prev, sourcePath, newPath));
    if (activeFilePath === sourcePath) setActiveFilePath(newPath);
    if (currentFolder === sourcePath) setCurrentFolder(newPath);
    showNotice('info', `Moved ${base} to /${targetFolder || 'Root'}`);
  };

  const handleDeletePaths = (pathsToDelete: string[]) => {
    setNodes((prev) => deletePaths(prev, pathsToDelete));
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const p of pathsToDelete) next.delete(p);
      return next;
    });
    if (
      activeFilePath &&
      pathsToDelete.some(
        (p) => activeFilePath === p || activeFilePath.startsWith(`${p}/`)
      )
    ) {
      setActiveFilePath(null);
    }
    if (
      currentFolder &&
      pathsToDelete.some(
        (p) => currentFolder === p || currentFolder.startsWith(`${p}/`)
      )
    ) {
      setCurrentFolder('');
    }
    showNotice('info', `Removed ${pathsToDelete.length} item(s).`);
  };

  const handleSaveFileContent = (path: string, newData: Uint8Array) => {
    setNodes((prev) =>
      prev.map((node) =>
        node.path === path
          ? {
              ...node,
              data: newData,
              size: newData.byteLength,
              lastModified: Date.now(),
              modified: true,
            }
          : node
      )
    );
    showNotice('success', `Saved changes to ${getBaseName(path)}`);
  };

  // --- Prep Operations ---
  const handleStripJunk = () => {
    const before = nodes.length;
    const filtered = nodes.filter((n) => !isSystemJunkPath(n.path));
    setNodes(filtered);
    showNotice('success', `Removed ${before - filtered.length} system junk item(s).`);
  };

  const handleStripHeavyFolders = () => {
    const before = nodes.length;
    const filtered = nodes.filter((n) => !isHeavyDevPath(n.path));
    setNodes(filtered);
    if (currentFolder && isHeavyDevPath(currentFolder)) setCurrentFolder('');
    showNotice('success', `Stripped ${before - filtered.length} build/dependency item(s).`);
  };

  const handleRemoveEmptyFolders = () => {
    let working = [...nodes];
    let removed = 0;
    // Iteratively remove empty leaf folders until none remain
    while (true) {
      const emptyPaths = working
        .filter(
          (n) =>
            n.kind === 'folder' &&
            !working.some((other) => other.parentPath === n.path)
        )
        .map((n) => n.path);
      if (emptyPaths.length === 0) break;
      working = deletePaths(working, emptyPaths);
      removed += emptyPaths.length;
    }
    setNodes(working);
    if (currentFolder && !working.some((n) => n.path === currentFolder)) {
      setCurrentFolder('');
    }
    showNotice('success', `Removed ${removed} empty folder(s).`);
  };

  const handleFlattenWorkspace = (separator: string) => {
    const flattened = flattenNodes(nodes, separator);
    setNodes(flattened);
    setCurrentFolder('');
    setSelectedPaths(new Set());
    setActiveFilePath(null);
    showNotice('success', `Flattened ${flattened.length} files into Root.`);
  };

  const handleAppendTxtToExtensions = (extensions: string[]) => {
    const extSet = new Set(extensions.map((e) => e.toLowerCase()));
    let renamedCount = 0;
    const updated = nodes.map((node) => {
      if (node.kind !== 'file') return node;
      const ext = getExtension(node.name);
      const isHiddenConfig = node.name.startsWith('.') && ext === '' && extSet.has(node.name.slice(1).toLowerCase());
      if ((ext && extSet.has(ext)) || isHiddenConfig) {
        if (node.name.toLowerCase().endsWith('.txt')) return node;
        const newName = `${node.name}.txt`;
        const newPath = joinPath(node.parentPath, newName);
        renamedCount++;
        return {
          ...node,
          name: newName,
          path: newPath,
          modified: true,
        };
      }
      return node;
    });
    setNodes(updated);
    showNotice(
      renamedCount > 0 ? 'success' : 'info',
      renamedCount > 0
        ? `Renamed ${renamedCount} file(s) with .txt suffix.`
        : 'No matching extensions found.'
    );
  };

  // --- Downloads & Exports ---
  const handleDownloadSingleFile = (node: VfsNode) => {
    if (node.kind !== 'file') return;
    const raw = node.data ?? new Uint8Array(0);
    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    const blob = new Blob([copy.buffer], { type: mimeFromFilename(node.name) });
    triggerBlobDownload(blob, node.name);
    showNotice('info', `Downloaded ${node.name}`);
  };

  const handleCopyFileText = async (node: VfsNode) => {
    try {
      await navigator.clipboard.writeText(decodeUtf8(node.data));
      showNotice('success', `Copied ${node.name} to clipboard.`);
    } catch {
      showNotice('error', 'Clipboard access was denied by browser.');
    }
  };

  const handleExportMergedBundle = (format: 'md' | 'txt', includeBinaryBase64 = false) => {
    const sourceNodes =
      selectedPaths.size > 0 ? getDescendantNodes(nodes, selectedPaths) : nodes;
    const { text, textCount, binaryCount } = buildMergedTextBundle(
      sourceNodes,
      format,
      includeBinaryBase64
    );
    if (!text) {
      showNotice('error', 'No files found to combine.');
      return;
    }
    const filename = `merged-files.${format}`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, filename);
    const sizeLabel = formatBytes(blob.size);
    if (binaryCount > 0 && includeBinaryBase64) {
      showNotice(
        'success',
        `Saved ${filename} (${sizeLabel} · ${textCount} text + ${binaryCount} images/files packed inside).`
      );
    } else if (binaryCount > 0) {
      showNotice(
        'success',
        `Saved ${filename} (${sizeLabel} · ${textCount} text + list of ${binaryCount} images/files).`
      );
    } else {
      showNotice('success', `Saved ${filename} (${sizeLabel} · ${textCount} files).`);
    }
  };

  const handleCopyMergedBundle = async (includeBinaryBase64 = false) => {
    const sourceNodes =
      selectedPaths.size > 0 ? getDescendantNodes(nodes, selectedPaths) : nodes;
    const { text } = buildMergedTextBundle(sourceNodes, 'md', includeBinaryBase64);
    if (!text) {
      showNotice('error', 'No files found to copy.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showNotice('success', 'Copied everything to your clipboard.');
    } catch {
      showNotice('error', 'Your browser blocked clipboard access.');
    }
  };

  const handleExportBinaryBundle = async (format: 'txt' | 'json', maxPartMB: number) => {
    const sourceNodes =
      selectedPaths.size > 0 ? getDescendantNodes(nodes, selectedPaths) : nodes;
    const maxBytes = maxPartMB > 0 ? maxPartMB * 1024 * 1024 : 0;
    const parts = buildBinaryAssetBundles(sourceNodes, format, maxBytes);
    if (parts.length === 0) {
      showNotice('error', 'No images, stickers, or non-text files found here.');
      return;
    }

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      triggerBlobDownload(
        new Blob([part.content], {
          type: format === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8',
        }),
        part.filename
      );
      if (i < parts.length - 1) {
        await new Promise((r) => setTimeout(r, 180));
      }
    }

    const totalAssets = parts.reduce((sum, p) => sum + p.assetCount, 0);
    showNotice(
      'success',
      `Packed ${totalAssets} stickers/files into ${parts.length} .${format} file(s).`
    );
  };

  const handleExportContactSheet = async () => {
    const sourceNodes =
      selectedPaths.size > 0 ? getDescendantNodes(nodes, selectedPaths) : nodes;
    const sheets = await buildImageContactSheets(sourceNodes);
    if (sheets.length === 0) {
      showNotice('error', 'No images found to build a sticker grid.');
      return;
    }

    for (let i = 0; i < sheets.length; i++) {
      triggerBlobDownload(sheets[i].blob, sheets[i].filename);
      if (i < sheets.length - 1) {
        await new Promise((r) => setTimeout(r, 180));
      }
    }

    const totalImages = sheets.reduce((sum, s) => sum + s.count, 0);
    showNotice(
      'success',
      `Saved ${totalImages} images into ${sheets.length} grid picture(s).`
    );
  };

  const handleExportToDeviceFolder = async () => {
    try {
      const subset =
        selectedPaths.size > 0 ? getDescendantNodes(nodes, selectedPaths) : nodes;
      const count = await exportTreeToDeviceDirectory(subset);
      showNotice('success', `Saved ${count} files and folders straight to your device.`);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Could not save to your device folder.'
      );
    }
  };

  const handleDownloadSeparately = async () => {
    const subset =
      selectedPaths.size > 0
        ? getDescendantNodes(nodes, selectedPaths).filter((n) => n.kind === 'file')
        : nodes.filter((n) => n.kind === 'file');

    if (subset.length === 0) {
      showNotice('error', 'No files to download.');
      return;
    }

    showNotice('info', `Downloading all ${subset.length} files one by one...`);

    for (let i = 0; i < subset.length; i++) {
      const file = subset[i];
      const raw = file.data ?? new Uint8Array(0);
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      triggerBlobDownload(
        new Blob([copy.buffer], { type: mimeFromFilename(file.name) }),
        file.name
      );
      await new Promise((r) => setTimeout(r, 140));
    }

    showNotice('success', `Downloaded all ${subset.length} files.`);
  };

  const handleBuildZip = async (
    options: ZipBuildOptions
  ): Promise<{ finalBytes: number; rawBytes: number } | null> => {
    try {
      const { blob, fileCount, rawBytes } = await buildZipArchive(
        nodes,
        currentFolder,
        selectedPaths,
        options
      );
      const filename = options.archiveName.toLowerCase().endsWith('.zip')
        ? options.archiveName
        : `${options.archiveName}.zip`;
      triggerBlobDownload(blob, filename);
      showNotice(
        'success',
        `Packed ${fileCount} files into ${filename} (${formatBytes(blob.size)})`
      );
      return { finalBytes: blob.size, rawBytes };
    } catch (err) {
      showNotice(
        'error',
        err instanceof Error ? err.message : 'Failed to build zip archive.'
      );
      return null;
    }
  };

  const handleZipFolderNode = async (folderPath: string) => {
    const folderName = getBaseName(folderPath) || 'folder';
    const subset = getDescendantNodes(nodes, new Set([folderPath]));
    const { blob, fileCount } = await buildZipArchive(subset, '', new Set(), {
      archiveName: `${folderName}.zip`,
      scope: 'workspace',
      compression: 'balanced',
      preserveNestedFolders: true,
      includeEmptyFolders: true,
      stripSystemJunk: true,
    });
    triggerBlobDownload(blob, `${folderName}.zip`);
    showNotice('success', `Zipped ${fileCount} files in ${folderName}.zip`);
  };

  const handleQuickZipWorkspace = () => {
    handleBuildZip({
      archiveName: currentFolder ? `${getBaseName(currentFolder)}.zip` : 'archive-bundle.zip',
      scope: selectedPaths.size > 0 ? 'selected' : 'workspace',
      compression: 'balanced',
      preserveNestedFolders: true,
      includeEmptyFolders: true,
      stripSystemJunk: true,
    });
  };

  // Selection helpers
  const handleToggleCheck = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleToggleCheckAll = (visiblePaths: string[]) => {
    setSelectedPaths((prev) => {
      const allChecked =
        visiblePaths.length > 0 && visiblePaths.every((p) => prev.has(p));
      const next = new Set(prev);
      if (allChecked) {
        visiblePaths.forEach((p) => next.delete(p));
      } else {
        visiblePaths.forEach((p) => next.add(p));
      }
      return next;
    });
  };

  const handleToggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  return (
    <div
      className="min-h-dvh lg:h-screen flex flex-col bg-slate-50 text-slate-900 lg:overflow-hidden"
      onDragEnter={handleWindowDragEnter}
      onDragOver={handleWindowDragOver}
      onDragLeave={handleWindowDragLeave}
      onDrop={handleWindowDrop}
      onTouchStart={handleMobileTouchStart}
      onTouchEnd={handleMobileTouchEnd}
    >
      {/* Hidden native pickers */}
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        multiple
        className="hidden"
        onChange={handleImportZipInput}
      />
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        multiple
        className="hidden"
        onChange={(e) => handleImportFilesOrFolderInput(e, true)}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleImportFilesOrFolderInput(e, false)}
      />

      <TopBar
        activeTab={inspectorTab}
        onChangeTab={handleSelectTab}
        hasFiles={nodes.length > 0}
        onQuickZip={handleQuickZipWorkspace}
        onClearWorkspace={() => {
          setNodes([]);
          setCurrentFolder('');
          setSelectedPaths(new Set());
          setActiveFilePath(null);
          setSearchQuery('');
          setMobileView('files');
          setShowStandaloneConverter(false);
          showNotice('info', 'Workspace cleared.');
        }}
      />

      {/* Mobile View Switcher (sticky, horizontally scrollable & swipeable) */}
      {nodes.length > 0 && (
        <div className="lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              { id: 'files', label: 'Files' },
              { id: 'editor', label: 'View & Edit' },
              { id: 'prep', label: 'Ready to Upload' },
              { id: 'zip', label: 'Make a .zip' },
              { id: 'convert', label: 'Convert' },
            ] as const
          ).map((item) => {
            const active = mobileView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileView(item.id);
                  if (item.id !== 'files') setInspectorTab(item.id);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setNodes([]);
              setCurrentFolder('');
              setSelectedPaths(new Set());
              setActiveFilePath(null);
              setSearchQuery('');
              setMobileView('files');
              showNotice('info', 'Workspace cleared.');
            }}
            className="ml-auto px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Over
          </button>
        </div>
      )}

      {/* Non-blocking status notification */}
      {notice && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 z-50 sm:max-w-sm bg-white border border-slate-200 shadow-lg rounded-lg px-4 py-3 flex items-center gap-3 text-xs">
          {notice.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : notice.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
          )}
          <span className="text-slate-800 flex-1">{notice.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Fullscreen Drag-and-Drop Overlay */}
      {isDraggingExternal && (
        <div className="fixed inset-0 z-40 bg-blue-600/10 backdrop-blur-[2px] border-2 border-dashed border-blue-600 m-3 rounded-xl flex items-center justify-center pointer-events-none">
          <div className="bg-white border border-blue-200 rounded-xl px-8 py-6 text-center shadow-lg">
            <Upload className="w-8 h-8 text-blue-600 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900">
              Drop .zip archives, folders, or files
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Nested subfolders and .zip structures are preserved automatically
            </p>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      {nodes.length === 0 ? (
        showStandaloneConverter ? (
          <ConvertPanel
            standalone
            activeFile={null}
            onAddConvertedFile={(converted: ConversionResult) => {
              const fullPath = converted.name;
              const newFile: VfsNode = {
                id: makeId(),
                path: fullPath,
                name: converted.name,
                parentPath: '',
                kind: 'file',
                size: converted.data.byteLength,
                data: converted.data,
                lastModified: Date.now(),
                modified: true,
                source: 'created',
              };
              setNodes([newFile]);
              setActiveFilePath(fullPath);
              setShowStandaloneConverter(false);
              setInspectorTab('convert');
              setMobileView('files');
              showNotice('success', `Saved ${converted.name} to your file list.`);
            }}
            onNotice={showNotice}
            onBackHome={() => {
              setShowStandaloneConverter(false);
              setInspectorTab('editor');
            }}
          />
        ) : (
          <EmptyDropzone
            onPickZip={() => zipInputRef.current?.click()}
            onPickFolder={() => folderInputRef.current?.click()}
            onPickFiles={() => filesInputRef.current?.click()}
            onCreateFolder={() => setDialogState({ mode: 'folder', targetFolder: '' })}
            onOpenConverter={() => {
              setInspectorTab('convert');
              setShowStandaloneConverter(true);
            }}
            onLoadSample={() => {
              const sample = createSampleWorkspace();
              setNodes(sample);
              setCurrentFolder('starter-kit');
              setActiveFilePath('starter-kit/README.md');
              setMobileView('files');
              showNotice('success', 'Loaded sample project.');
            }}
          />
        )
      ) : (
        <main className="flex-1 lg:min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
          <div
            className={`${
              mobileView === 'files' ? 'flex' : 'hidden lg:flex'
            } flex-1 min-w-0 flex-col lg:flex-row lg:min-h-0`}
          >
            <FolderTree
              nodes={nodes}
              currentFolder={currentFolder}
              onSelectFolder={(path) => {
                setViewMode('folder');
                setCurrentFolder(path);
              }}
              onCreateSubfolder={(parentPath) =>
                setDialogState({ mode: 'folder', targetFolder: parentPath })
              }
              onMovePath={handleMovePath}
            />

            <FileTable
              allNodes={nodes}
              currentFolder={currentFolder}
              selectedPaths={selectedPaths}
              activeFilePath={activeFilePath}
              searchQuery={searchQuery}
              viewMode={viewMode}
              sortField={sortField}
              sortDirection={sortDirection}
              onChangeSearch={setSearchQuery}
              onChangeViewMode={setViewMode}
              onToggleSort={handleToggleSort}
              onNavigateFolder={setCurrentFolder}
              onSelectFile={(path) => {
                setActiveFilePath(path);
                setInspectorTab('editor');
                setMobileView('editor');
              }}
              onToggleCheck={handleToggleCheck}
              onToggleCheckAll={handleToggleCheckAll}
              onRenameNode={handleRenameNode}
              onMovePath={handleMovePath}
              onDeletePaths={handleDeletePaths}
              onDownloadSingleFile={handleDownloadSingleFile}
              onZipFolderNode={handleZipFolderNode}
              onCopyFileText={handleCopyFileText}
              onPickFiles={() => filesInputRef.current?.click()}
              onPickFolder={() => folderInputRef.current?.click()}
              onPickZip={() => zipInputRef.current?.click()}
              onCreateFolder={() =>
                setDialogState({ mode: 'folder', targetFolder: currentFolder })
              }
              onCreateFile={() =>
                setDialogState({ mode: 'file', targetFolder: currentFolder })
              }
              onZipSelected={() => {
                setInspectorTab('zip');
                setMobileView('zip');
                handleBuildZip({
                  archiveName: 'selected-items.zip',
                  scope: 'selected',
                  compression: 'balanced',
                  preserveNestedFolders: true,
                  includeEmptyFolders: true,
                  stripSystemJunk: true,
                });
              }}
              onDownloadSelectedIndividual={handleDownloadSeparately}
            />
          </div>

          <div
            className={`${
              mobileView !== 'files' ? 'flex' : 'hidden lg:flex'
            } flex-col lg:min-h-0`}
          >
            <InspectorPanel
              activeTab={inspectorTab}
              onChangeTab={handleSelectTab}
              allNodes={nodes}
              currentFolder={currentFolder}
              selectedPaths={selectedPaths}
              activeFile={activeFile}
              onSaveFileContent={handleSaveFileContent}
              onDownloadSingleFile={handleDownloadSingleFile}
              onCopyFileText={handleCopyFileText}
              onStripJunk={handleStripJunk}
              onStripHeavyFolders={handleStripHeavyFolders}
              onRemoveEmptyFolders={handleRemoveEmptyFolders}
              onFlattenWorkspace={handleFlattenWorkspace}
              onAppendTxtToExtensions={handleAppendTxtToExtensions}
              onExportMergedBundle={handleExportMergedBundle}
              onCopyMergedBundle={handleCopyMergedBundle}
              onExportBinaryBundle={handleExportBinaryBundle}
              onExportContactSheet={handleExportContactSheet}
              onExportToDeviceFolder={handleExportToDeviceFolder}
              onDownloadAllSeparately={handleDownloadSeparately}
              onDeletePaths={handleDeletePaths}
              onAddConvertedFile={(converted: ConversionResult) => {
                const fullPath = joinPath(currentFolder, converted.name);
                const newFile: VfsNode = {
                  id: makeId(),
                  path: fullPath,
                  name: getBaseName(fullPath),
                  parentPath: getParentPath(fullPath),
                  kind: 'file',
                  size: converted.data.byteLength,
                  data: converted.data,
                  lastModified: Date.now(),
                  modified: true,
                  source: 'created',
                };
                setNodes((prev) => mergeNodesIntoWorkspace(prev, [newFile]));
                setActiveFilePath(fullPath);
                showNotice('success', `Saved ${converted.name} to your file list.`);
              }}
              onNotice={showNotice}
              onBuildZip={handleBuildZip}
            />
          </div>
        </main>
      )}

      <PromptDialog
        mode={dialogState.mode}
        targetFolder={dialogState.targetFolder}
        onClose={() => setDialogState({ mode: null, targetFolder: '' })}
        onConfirmFolder={handleCreateFolder}
        onConfirmFile={handleCreateFile}
      />
    </div>
  );
}
