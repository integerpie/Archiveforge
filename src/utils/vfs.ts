import JSZip from 'jszip';
import { VfsNode, ZipBuildOptions } from '../types/filesystem';

export function makeId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function normalizePath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
    .join('/');
}

export function getParentPath(path: string): string {
  const norm = normalizePath(path);
  const idx = norm.lastIndexOf('/');
  return idx === -1 ? '' : norm.slice(0, idx);
}

export function getBaseName(path: string): string {
  const norm = normalizePath(path);
  const idx = norm.lastIndexOf('/');
  return idx === -1 ? norm : norm.slice(idx + 1);
}

export function joinPath(parent: string, name: string): string {
  const cleanParent = normalizePath(parent);
  const cleanName = normalizePath(name);
  if (!cleanParent) return cleanName;
  if (!cleanName) return cleanParent;
  return `${cleanParent}/${cleanName}`;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const val = bytes / Math.pow(k, i);
  return `${val >= 10 || i === 0 ? Math.round(val) : val.toFixed(1)} ${sizes[i]}`;
}

export function getExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return '';
  return name.slice(dot + 1).toLowerCase();
}

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'jsonc', 'js', 'jsx', 'ts', 'tsx', 'mjs', 'cjs',
  'html', 'htm', 'css', 'scss', 'sass', 'less', 'xml', 'svg', 'yaml', 'yml', 'toml',
  'ini', 'cfg', 'conf', 'env', 'csv', 'tsv', 'sql', 'py', 'rb', 'go', 'rs', 'java',
  'c', 'cpp', 'h', 'hpp', 'cs', 'php', 'sh', 'bash', 'zsh', 'bat', 'ps1', 'dockerfile',
  'gitignore', 'gitattributes', 'editorconfig', 'prettierrc', 'eslintrc', 'log', 'rtf'
]);

const TEXT_FILENAMES = new Set([
  'readme', 'license', 'makefile', 'dockerfile', 'procfile', '.gitignore', '.env',
  '.env.example', '.env.local', '.prettierrc', '.eslintrc', '.npmrc', '.nvmrc'
]);

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico']);

export function isTextNode(node: VfsNode): boolean {
  if (node.kind === 'folder') return false;
  const ext = getExtension(node.name);
  const lower = node.name.toLowerCase();
  if (TEXT_EXTENSIONS.has(ext) || TEXT_FILENAMES.has(lower) || lower.startsWith('.env')) {
    return true;
  }
  if (!node.data || node.data.length === 0) return ext === '';
  // Quick UTF-8 / binary heuristic on first 2KB
  const sampleLen = Math.min(node.data.length, 2048);
  let nonPrintable = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = node.data[i];
    if (b === 0) return false;
    if (b < 7 || (b > 14 && b < 32)) nonPrintable++;
  }
  return nonPrintable / sampleLen < 0.05;
}

export function isImageNode(node: VfsNode): boolean {
  if (node.kind === 'folder') return false;
  return IMAGE_EXTENSIONS.has(getExtension(node.name));
}

export function mimeFromFilename(name: string): string {
  const ext = getExtension(name);
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    json: 'application/json',
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    ts: 'text/plain',
    tsx: 'text/plain',
    md: 'text/markdown',
    txt: 'text/plain',
    csv: 'text/csv',
    pdf: 'application/pdf',
    zip: 'application/zip',
  };
  return map[ext] || 'application/octet-stream';
}

export function decodeUtf8(data?: Uint8Array): string {
  if (!data) return '';
  return new TextDecoder('utf-8', { fatal: false }).decode(data);
}

export function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function isSystemJunkPath(path: string): boolean {
  const segments = normalizePath(path).split('/');
  return segments.some(
    (s) =>
      s === '__MACOSX' ||
      s === '.DS_Store' ||
      s === 'Thumbs.db' ||
      s === 'desktop.ini' ||
      s.startsWith('._')
  );
}

export function isHeavyDevPath(path: string): boolean {
  const segments = normalizePath(path).split('/');
  return segments.some(
    (s) =>
      s === 'node_modules' ||
      s === '.git' ||
      s === 'dist' ||
      s === 'build' ||
      s === '.next' ||
      s === '__pycache__' ||
      s === '.cache'
  );
}

/**
 * Ensures all ancestor folders exist for a given node map and returns updated map.
 */
export function ensureParentFolders(
  map: Map<string, VfsNode>,
  targetPath: string,
  source: VfsNode['source'] = 'created'
): void {
  const parts = normalizePath(targetPath).split('/');
  for (let i = 0; i < parts.length - 1; i++) {
    const folderPath = parts.slice(0, i + 1).join('/');
    if (!map.has(folderPath)) {
      map.set(folderPath, {
        id: makeId(),
        path: folderPath,
        name: parts[i],
        parentPath: parts.slice(0, i).join('/'),
        kind: 'folder',
        size: 0,
        lastModified: Date.now(),
        source,
      });
    }
  }
}

export function mergeNodesIntoWorkspace(
  existing: VfsNode[],
  incoming: VfsNode[]
): VfsNode[] {
  const map = new Map<string, VfsNode>();
  for (const node of existing) {
    map.set(node.path, node);
  }
  for (const node of incoming) {
    const cleanPath = normalizePath(node.path);
    if (!cleanPath) continue;
    ensureParentFolders(map, cleanPath, node.source || 'created');
    map.set(cleanPath, {
      ...node,
      path: cleanPath,
      name: getBaseName(cleanPath),
      parentPath: getParentPath(cleanPath),
    });
  }
  return Array.from(map.values());
}

export async function parseZipFile(
  file: File,
  targetPrefix = ''
): Promise<VfsNode[]> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const nodes: VfsNode[] = [];
  const entries = Object.values(zip.files);

  for (const entry of entries) {
    const cleanRel = normalizePath(entry.name);
    if (!cleanRel) continue;
    const fullPath = joinPath(targetPrefix, cleanRel);

    if (entry.dir) {
      nodes.push({
        id: makeId(),
        path: fullPath,
        name: getBaseName(fullPath),
        parentPath: getParentPath(fullPath),
        kind: 'folder',
        size: 0,
        lastModified: entry.date ? entry.date.getTime() : Date.now(),
        source: 'zip',
      });
    } else {
      const data = await entry.async('uint8array');
      nodes.push({
        id: makeId(),
        path: fullPath,
        name: getBaseName(fullPath),
        parentPath: getParentPath(fullPath),
        kind: 'file',
        size: data.byteLength,
        data,
        lastModified: entry.date ? entry.date.getTime() : Date.now(),
        source: 'zip',
      });
    }
  }
  return nodes;
}

export async function filesFromInputList(
  fileList: FileList,
  targetPrefix = '',
  unpackZips = true
): Promise<{ nodes: VfsNode[]; unpackedZipCount: number }> {
  const result: VfsNode[] = [];
  let unpackedZipCount = 0;
  const files = Array.from(fileList);

  for (const file of files) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
    const isZip = file.name.toLowerCase().endsWith('.zip');

    if (unpackZips && isZip && !rel) {
      const zipNodes = await parseZipFile(file, targetPrefix);
      result.push(...zipNodes);
      unpackedZipCount++;
      continue;
    }

    const rawPath = rel && rel.length > 0 ? rel : file.name;
    const fullPath = joinPath(targetPrefix, rawPath);
    const data = new Uint8Array(await file.arrayBuffer());

    const lowerName = file.name.toLowerCase();
    if (!rel && (lowerName.endsWith('.json') || lowerName.endsWith('.txt'))) {
      const unpacked = parseArchiveForgeBundleText(decodeUtf8(data), targetPrefix);
      if (unpacked && unpacked.length > 0) {
        result.push(...unpacked);
        unpackedZipCount++;
        continue;
      }
    }

    result.push({
      id: makeId(),
      path: fullPath,
      name: getBaseName(fullPath),
      parentPath: getParentPath(fullPath),
      kind: 'file',
      size: data.byteLength,
      data,
      lastModified: file.lastModified || Date.now(),
      source: rel ? 'folder' : 'file',
    });
  }

  return { nodes: result, unpackedZipCount };
}

async function readDirectoryEntriesAll(
  dirEntry: FileSystemDirectoryEntry
): Promise<FileSystemEntry[]> {
  const reader = dirEntry.createReader();
  const entries: FileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    entries.push(...batch);
  }
  return entries;
}

async function traverseEntry(
  entry: FileSystemEntry,
  parentPrefix: string,
  out: VfsNode[],
  unpackTopLevelZips: boolean,
  zipTracker: { count: number }
): Promise<void> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });

    if (unpackTopLevelZips && file.name.toLowerCase().endsWith('.zip')) {
      const folderStem = file.name.replace(/\.zip$/i, '');
      const prefix = parentPrefix ? joinPath(parentPrefix, folderStem) : '';
      const zipNodes = await parseZipFile(file, prefix);
      out.push(...zipNodes);
      zipTracker.count++;
      return;
    }

    const fullPath = joinPath(parentPrefix, entry.name);
    const data = new Uint8Array(await file.arrayBuffer());

    const lowerName = file.name.toLowerCase();
    if (unpackTopLevelZips && (lowerName.endsWith('.json') || lowerName.endsWith('.txt'))) {
      const unpacked = parseArchiveForgeBundleText(decodeUtf8(data), parentPrefix);
      if (unpacked && unpacked.length > 0) {
        out.push(...unpacked);
        zipTracker.count++;
        return;
      }
    }

    out.push({
      id: makeId(),
      path: fullPath,
      name: entry.name,
      parentPath: getParentPath(fullPath),
      kind: 'file',
      size: data.byteLength,
      data,
      lastModified: file.lastModified || Date.now(),
      source: parentPrefix ? 'folder' : 'file',
    });
  } else if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const folderPath = joinPath(parentPrefix, entry.name);
    out.push({
      id: makeId(),
      path: folderPath,
      name: entry.name,
      parentPath: getParentPath(folderPath),
      kind: 'folder',
      size: 0,
      lastModified: Date.now(),
      source: 'folder',
    });

    const children = await readDirectoryEntriesAll(dirEntry);
    for (const child of children) {
      await traverseEntry(child, folderPath, out, false, zipTracker);
    }
  }
}

export async function nodesFromDataTransfer(
  dataTransfer: DataTransfer,
  targetPrefix = '',
  unpackZips = true
): Promise<{ nodes: VfsNode[]; unpackedZipCount: number }> {
  const out: VfsNode[] = [];
  const zipTracker = { count: 0 };
  const items = Array.from(dataTransfer.items || []);

  const entries: FileSystemEntry[] = [];
  for (const item of items) {
    if (item.kind === 'file' && typeof item.webkitGetAsEntry === 'function') {
      const entry = item.webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
  }

  if (entries.length > 0) {
    for (const entry of entries) {
      await traverseEntry(entry, targetPrefix, out, unpackZips, zipTracker);
    }
    return { nodes: out, unpackedZipCount: zipTracker.count };
  }

  if (dataTransfer.files && dataTransfer.files.length > 0) {
    return filesFromInputList(dataTransfer.files, targetPrefix, unpackZips);
  }

  return { nodes: [], unpackedZipCount: 0 };
}

export function renameOrMoveNode(
  nodes: VfsNode[],
  oldPath: string,
  newPath: string
): VfsNode[] {
  const cleanOld = normalizePath(oldPath);
  const cleanNew = normalizePath(newPath);
  if (!cleanOld || !cleanNew || cleanOld === cleanNew) return nodes;

  // Prevent moving folder inside itself
  if (cleanNew.startsWith(`${cleanOld}/`)) {
    return nodes;
  }

  const map = new Map<string, VfsNode>();
  for (const node of nodes) {
    if (node.path === cleanOld) {
      ensureParentFolders(map, cleanNew, node.source);
      map.set(cleanNew, {
        ...node,
        path: cleanNew,
        name: getBaseName(cleanNew),
        parentPath: getParentPath(cleanNew),
        modified: true,
        lastModified: Date.now(),
      });
    } else if (node.path.startsWith(`${cleanOld}/`)) {
      const suffix = node.path.slice(cleanOld.length + 1);
      const updatedPath = `${cleanNew}/${suffix}`;
      ensureParentFolders(map, updatedPath, node.source);
      map.set(updatedPath, {
        ...node,
        path: updatedPath,
        name: getBaseName(updatedPath),
        parentPath: getParentPath(updatedPath),
        modified: true,
      });
    } else {
      map.set(node.path, node);
    }
  }

  return Array.from(map.values());
}

export function deletePaths(nodes: VfsNode[], targetPaths: string[]): VfsNode[] {
  const targets = targetPaths.map(normalizePath).filter(Boolean);
  return nodes.filter((node) => {
    return !targets.some(
      (t) => node.path === t || node.path.startsWith(`${t}/`)
    );
  });
}

export function getDescendantNodes(
  nodes: VfsNode[],
  selectedPaths: Set<string>
): VfsNode[] {
  const targets = Array.from(selectedPaths).map(normalizePath);
  return nodes.filter((node) =>
    targets.some((t) => node.path === t || node.path.startsWith(`${t}/`))
  );
}

export function flattenNodes(
  nodes: VfsNode[],
  separator = '__',
  targetFolder = ''
): VfsNode[] {
  const files = nodes.filter((n) => n.kind === 'file');
  const usedNames = new Set<string>();
  const result: VfsNode[] = [];

  for (const file of files) {
    let flatName =
      separator === ''
        ? file.name
        : file.path.split('/').join(separator);

    // Deduplicate if collision
    if (usedNames.has(flatName)) {
      const ext = getExtension(flatName);
      const stem = ext ? flatName.slice(0, -(ext.length + 1)) : flatName;
      let counter = 1;
      let candidate = ext ? `${stem}_${counter}.${ext}` : `${stem}_${counter}`;
      while (usedNames.has(candidate)) {
        counter++;
        candidate = ext ? `${stem}_${counter}.${ext}` : `${stem}_${counter}`;
      }
      flatName = candidate;
    }

    usedNames.add(flatName);
    const fullPath = joinPath(targetFolder, flatName);
    result.push({
      ...file,
      path: fullPath,
      name: flatName,
      parentPath: getParentPath(fullPath),
      modified: true,
    });
  }

  return mergeNodesIntoWorkspace([], result);
}

export function computeFolderStats(
  nodes: VfsNode[],
  folderPath: string
): { fileCount: number; folderCount: number; totalSize: number; maxDepth: number } {
  const prefix = normalizePath(folderPath);
  let fileCount = 0;
  let folderCount = 0;
  let totalSize = 0;
  let maxDepth = 0;

  for (const node of nodes) {
    const matches = prefix === '' || node.path.startsWith(`${prefix}/`);
    if (!matches) continue;

    const rel = prefix ? node.path.slice(prefix.length + 1) : node.path;
    const depth = rel.split('/').length;
    if (depth > maxDepth) maxDepth = depth;

    if (node.kind === 'file') {
      fileCount++;
      totalSize += node.size;
    } else {
      folderCount++;
    }
  }

  return { fileCount, folderCount, totalSize, maxDepth };
}

export async function buildZipArchive(
  allNodes: VfsNode[],
  currentFolder: string,
  selectedPaths: Set<string>,
  options: ZipBuildOptions
): Promise<{ blob: Blob; fileCount: number; folderCount: number; rawBytes: number }> {
  const zip = new JSZip();

  let targetNodes: VfsNode[] = [];
  if (options.scope === 'workspace') {
    targetNodes = allNodes;
  } else if (options.scope === 'currentFolder') {
    const prefix = normalizePath(currentFolder);
    targetNodes = prefix
      ? allNodes.filter((n) => n.path.startsWith(`${prefix}/`))
      : allNodes;
  } else {
    targetNodes = getDescendantNodes(allNodes, selectedPaths);
  }

  if (options.stripSystemJunk) {
    targetNodes = targetNodes.filter((n) => !isSystemJunkPath(n.path));
  }

  // Determine common prefix for relative paths inside zip when zipping currentFolder
  const currentPrefix =
    options.scope === 'currentFolder' && currentFolder
      ? `${normalizePath(currentFolder)}/`
      : '';

  let fileCount = 0;
  let folderCount = 0;
  let rawBytes = 0;
  const usedFlatNames = new Set<string>();

  for (const node of targetNodes) {
    let relPath = node.path;
    if (currentPrefix && relPath.startsWith(currentPrefix)) {
      relPath = relPath.slice(currentPrefix.length);
    }
    if (!relPath) continue;

    if (node.kind === 'folder') {
      if (options.preserveNestedFolders && options.includeEmptyFolders) {
        zip.folder(relPath);
        folderCount++;
      }
      continue;
    }

    let zipPath = relPath;
    if (!options.preserveNestedFolders) {
      let flat = node.name;
      if (usedFlatNames.has(flat)) {
        const ext = getExtension(flat);
        const stem = ext ? flat.slice(0, -(ext.length + 1)) : flat;
        let idx = 1;
        while (usedFlatNames.has(ext ? `${stem}_${idx}.${ext}` : `${stem}_${idx}`)) {
          idx++;
        }
        flat = ext ? `${stem}_${idx}.${ext}` : `${stem}_${idx}`;
      }
      usedFlatNames.add(flat);
      zipPath = flat;
    }

    zip.file(zipPath, node.data ?? new Uint8Array(0), {
      date: new Date(node.lastModified),
    });
    fileCount++;
    rawBytes += node.size;
  }

  const compression = options.compression === 'store' ? 'STORE' : 'DEFLATE';
  const level = options.compression === 'maximum' ? 9 : options.compression === 'balanced' ? 6 : 0;

  const blob = await zip.generateAsync({
    type: 'blob',
    compression,
    compressionOptions: compression === 'DEFLATE' ? { level } : undefined,
  });

  return { blob, fileCount, folderCount, rawBytes };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

export function base64ToUint8(base64: string): Uint8Array {
  const cleaned = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parseArchiveForgeBundleText(
  rawText: string,
  targetPrefix = ''
): VfsNode[] | null {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{') && trimmed.includes('"archiveforge-asset-bundle-v1"')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        format?: string;
        assets?: Array<{ path: string; base64: string }>;
      };
      if (parsed.format === 'archiveforge-asset-bundle-v1' && Array.isArray(parsed.assets)) {
        return parsed.assets
          .filter((item) => item.path && item.base64)
          .map((item) => {
            const fullPath = joinPath(targetPrefix, item.path);
            const data = base64ToUint8(item.base64);
            return {
              id: makeId(),
              path: fullPath,
              name: getBaseName(fullPath),
              parentPath: getParentPath(fullPath),
              kind: 'file',
              size: data.byteLength,
              data,
              lastModified: Date.now(),
              source: 'created',
            };
          });
      }
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith('=== ARCHIVEFORGE ASSET BUNDLE v1')) {
    const regex =
      /=== BINARY_FILE:\s*(.+?)\s*\|\s*([^|\n]+?)\s*\|\s*\d+\s*bytes\s*===\r?\n([\s\S]*?)\r?\n=== END_FILE ===/g;
    const nodes: VfsNode[] = [];
    let match: RegExpExecArray | null;
    while ((match = regex.exec(rawText)) !== null) {
      const relPath = match[1].trim();
      const payload = match[3].trim();
      if (!relPath || !payload) continue;
      const fullPath = joinPath(targetPrefix, relPath);
      const data = base64ToUint8(payload);
      nodes.push({
        id: makeId(),
        path: fullPath,
        name: getBaseName(fullPath),
        parentPath: getParentPath(fullPath),
        kind: 'file',
        size: data.byteLength,
        data,
        lastModified: Date.now(),
        source: 'created',
      });
    }
    return nodes.length > 0 ? nodes : null;
  }

  return null;
}

export interface BinaryBundlePart {
  filename: string;
  content: string;
  assetCount: number;
  byteSize: number;
}

export function buildBinaryAssetBundles(
  nodes: VfsNode[],
  format: 'txt' | 'json',
  maxPartBytes = 0
): BinaryBundlePart[] {
  const binaryFiles = nodes
    .filter((n) => n.kind === 'file' && !isTextNode(n))
    .sort((a, b) => a.path.localeCompare(b.path));

  if (binaryFiles.length === 0) return [];

  const encodedItems = binaryFiles.map((file) => {
    const raw = file.data ?? new Uint8Array(0);
    const base64 = uint8ToBase64(raw);
    const mime = mimeFromFilename(file.name);
    return {
      path: file.path,
      mime,
      bytes: raw.byteLength,
      base64,
    };
  });

  // Partition items if maxPartBytes > 0
  const groups: Array<typeof encodedItems> = [];
  if (maxPartBytes <= 0) {
    groups.push(encodedItems);
  } else {
    let currentGroup: typeof encodedItems = [];
    let currentEstimate = 256;
    for (const item of encodedItems) {
      const itemSize = item.base64.length + item.path.length + 140;
      if (currentGroup.length > 0 && currentEstimate + itemSize > maxPartBytes) {
        groups.push(currentGroup);
        currentGroup = [item];
        currentEstimate = 256 + itemSize;
      } else {
        currentGroup.push(item);
        currentEstimate += itemSize;
      }
    }
    if (currentGroup.length > 0) {
      groups.push(currentGroup);
    }
  }

  const totalParts = groups.length;
  return groups.map((group, idx) => {
    const partNum = idx + 1;
    const suffix = totalParts > 1 ? `-part${partNum}of${totalParts}` : '';
    const filename = `assets-bundle${suffix}.${format}`;

    let content: string;
    if (format === 'json') {
      content = JSON.stringify(
        {
          format: 'archiveforge-asset-bundle-v1',
          part: partNum,
          totalParts,
          assetCount: group.length,
          assets: group,
        },
        null,
        2
      );
    } else {
      const header = `=== ARCHIVEFORGE ASSET BUNDLE v1 (Part ${partNum}/${totalParts}, ${group.length} files) ===\nEach entry preserves exact nested file path, MIME type, byte length, and Base64 payload.\n`;
      const body = group
        .map(
          (item) =>
            `=== BINARY_FILE: ${item.path} | ${item.mime} | ${item.bytes} bytes ===\ndata:${item.mime};base64,${item.base64}\n=== END_FILE ===`
        )
        .join('\n\n');
      content = `${header}\n${body}\n`;
    }

    return {
      filename,
      content,
      assetCount: group.length,
      byteSize: new TextEncoder().encode(content).byteLength,
    };
  });
}

export async function buildImageContactSheets(
  nodes: VfsNode[],
  maxPerSheet = 64
): Promise<Array<{ filename: string; blob: Blob; count: number }>> {
  const imageFiles = nodes
    .filter((n) => n.kind === 'file' && isImageNode(n) && n.data && n.data.byteLength > 0)
    .sort((a, b) => a.path.localeCompare(b.path));

  if (imageFiles.length === 0) return [];

  const loadImage = (node: VfsNode): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const raw = node.data ?? new Uint8Array(0);
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      const blob = new Blob([copy.buffer], { type: mimeFromFilename(node.name) });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });

  const chunks: VfsNode[][] = [];
  for (let i = 0; i < imageFiles.length; i += maxPerSheet) {
    chunks.push(imageFiles.slice(i, i + maxPerSheet));
  }

  const results: Array<{ filename: string; blob: Blob; count: number }> = [];
  const cols = 8;
  const cellW = 176;
  const cellH = 184;
  const thumbSize = 128;
  const pad = 16;

  for (let s = 0; s < chunks.length; s++) {
    const chunk = chunks[s];
    const actualCols = Math.min(cols, chunk.length);
    const rows = Math.ceil(chunk.length / actualCols);
    const canvas = document.createElement('canvas');
    canvas.width = pad * 2 + actualCols * cellW;
    canvas.height = pad * 2 + 36 + rows * cellH;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `ArchiveForge Image Contact Sheet (${s + 1}/${chunks.length}) · ${chunk.length} images`,
      pad,
      pad + 18
    );

    const loaded = await Promise.all(chunk.map((node) => loadImage(node)));

    for (let i = 0; i < chunk.length; i++) {
      const node = chunk[i];
      const img = loaded[i];
      const col = i % actualCols;
      const row = Math.floor(i / actualCols);
      const x = pad + col * cellW;
      const y = pad + 36 + row * cellH;

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.fillRect(x + 4, y + 4, cellW - 8, cellH - 8);
      ctx.strokeRect(x + 4, y + 4, cellW - 8, cellH - 8);

      const boxX = x + (cellW - thumbSize) / 2;
      const boxY = y + 12;

      if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const scale = Math.min(thumbSize / img.naturalWidth, thumbSize / img.naturalHeight);
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        ctx.drawImage(
          img,
          boxX + (thumbSize - drawW) / 2,
          boxY + (thumbSize - drawH) / 2,
          drawW,
          drawH
        );
      }

      ctx.fillStyle = '#334155';
      ctx.font = '500 11px ui-monospace, monospace';
      const label = node.path.length > 22 ? `...${node.path.slice(-19)}` : node.path;
      ctx.fillText(label, x + 12, y + thumbSize + 30);

      ctx.fillStyle = '#64748b';
      ctx.font = '400 10px system-ui, -apple-system, sans-serif';
      ctx.fillText(formatBytes(node.size), x + 12, y + thumbSize + 45);
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (blob) {
      const suffix = chunks.length > 1 ? `-part${s + 1}` : '';
      results.push({
        filename: `image-contact-sheet${suffix}.png`,
        blob,
        count: chunk.length,
      });
    }
  }

  return results;
}

export function buildMergedTextBundle(
  nodes: VfsNode[],
  format: 'md' | 'txt',
  includeBinaryBase64 = false
): { text: string; textCount: number; binaryCount: number } {
  const allFiles = nodes
    .filter((n) => n.kind === 'file')
    .sort((a, b) => a.path.localeCompare(b.path));

  const textFiles = allFiles.filter((n) => isTextNode(n));
  const binaryFiles = allFiles.filter((n) => !isTextNode(n));

  const sections: string[] = [];

  if (format === 'md') {
    for (const file of textFiles) {
      const ext = getExtension(file.name) || 'text';
      const content = decodeUtf8(file.data);
      sections.push(`## ${file.path}\n\n\`\`\`${ext}\n${content}\n\`\`\``);
    }

    if (binaryFiles.length > 0) {
      if (includeBinaryBase64) {
        sections.push(
          `## Binary & Image Assets (${binaryFiles.length} files, Base64 encoded)\n\n` +
            binaryFiles
              .map((file) => {
                const raw = file.data ?? new Uint8Array(0);
                const mime = mimeFromFilename(file.name);
                const b64 = uint8ToBase64(raw);
                return `### ${file.path} (${mime}, ${raw.byteLength} bytes)\n\n\`\`\`text\ndata:${mime};base64,${b64}\n\`\`\``;
              })
              .join('\n\n')
        );
      } else {
        sections.push(
          `## Binary & Image Files Manifest (${binaryFiles.length} non-text files omitted from text merge)\n\n` +
            binaryFiles
              .map(
                (file) =>
                  `- \`${file.path}\` (${mimeFromFilename(file.name)}, ${formatBytes(file.size)})`
              )
              .join('\n')
        );
      }
    }
  } else {
    for (const file of textFiles) {
      const content = decodeUtf8(file.data);
      sections.push(`=== FILE: ${file.path} ===\n${content}`);
    }

    if (binaryFiles.length > 0) {
      if (includeBinaryBase64) {
        sections.push(
          `=== ARCHIVEFORGE ASSET BUNDLE v1 (${binaryFiles.length} binary files) ===\n\n` +
            binaryFiles
              .map((file) => {
                const raw = file.data ?? new Uint8Array(0);
                const mime = mimeFromFilename(file.name);
                const b64 = uint8ToBase64(raw);
                return `=== BINARY_FILE: ${file.path} | ${mime} | ${raw.byteLength} bytes ===\ndata:${mime};base64,${b64}\n=== END_FILE ===`;
              })
              .join('\n\n')
        );
      } else {
        sections.push(
          `=== BINARY & IMAGE FILES MANIFEST (${binaryFiles.length} non-text files) ===\n` +
            binaryFiles
              .map(
                (file) =>
                  `${file.path} | ${mimeFromFilename(file.name)} | ${formatBytes(file.size)}`
              )
              .join('\n')
        );
      }
    }
  }

  return {
    text: sections.join('\n\n'),
    textCount: textFiles.length,
    binaryCount: binaryFiles.length,
  };
}

export async function exportTreeToDeviceDirectory(nodes: VfsNode[]): Promise<number> {
  const picker = (window as Window & {
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;

  if (!picker) {
    throw new Error('Directory saving is not supported in this browser.');
  }

  const rootHandle = await picker({ mode: 'readwrite' });
  let written = 0;

  // Create folders first
  const folderNodes = nodes
    .filter((n) => n.kind === 'folder')
    .sort((a, b) => a.path.split('/').length - b.path.split('/').length);

  const ensureDir = async (relFolderPath: string): Promise<FileSystemDirectoryHandle> => {
    let current = rootHandle;
    if (!relFolderPath) return current;
    for (const part of normalizePath(relFolderPath).split('/')) {
      current = await current.getDirectoryHandle(part, { create: true });
    }
    return current;
  };

  for (const folder of folderNodes) {
    await ensureDir(folder.path);
  }

  for (const file of nodes.filter((n) => n.kind === 'file')) {
    const dirHandle = await ensureDir(file.parentPath);
    const fileHandle = await dirHandle.getFileHandle(file.name, { create: true });
    const writable = await fileHandle.createWritable();
    const rawBytes = file.data ?? new Uint8Array(0);
    const copy = new Uint8Array(rawBytes.byteLength);
    copy.set(rawBytes);
    await writable.write(copy.buffer);
    await writable.close();
    written++;
  }

  return written;
}

export function createSampleWorkspace(): VfsNode[] {
  const files: Array<{ path: string; content: string }> = [
    {
      path: 'starter-kit/README.md',
      content: `# Starter Kit Project\n\nThis sample workspace demonstrates nested folders inside folders.\nYou can edit files, remove junk files, flatten paths, export individual files for platform upload, or zip any selection.\n`,
    },
    {
      path: 'starter-kit/package.json',
      content: JSON.stringify(
        {
          name: 'starter-kit',
          version: '1.0.0',
          scripts: {
            dev: 'vite',
            build: 'vite build',
          },
        },
        null,
        2
      ),
    },
    {
      path: 'starter-kit/src/main.ts',
      content: `import { greet } from './utils/helpers';\n\nconsole.log(greet('ArchiveForge'));\n`,
    },
    {
      path: 'starter-kit/src/utils/helpers.ts',
      content: `export function greet(name: string): string {\n  return \`Hello, \${name}! Ready for upload.\`;\n}\n`,
    },
    {
      path: 'starter-kit/src/components/ui/Badge.tsx',
      content: `export function Badge({ label }: { label: string }) {\n  return <span>{label}</span>;\n}\n`,
    },
    {
      path: 'starter-kit/assets/icons/mark.svg',
      content: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18M3 9h18"/></svg>`,
    },
    {
      path: 'starter-kit/.DS_Store',
      content: 'macOS finder metadata placeholder',
    },
  ];

  const rawNodes: VfsNode[] = files.map((f) => {
    const data = encodeUtf8(f.content);
    return {
      id: makeId(),
      path: f.path,
      name: getBaseName(f.path),
      parentPath: getParentPath(f.path),
      kind: 'file',
      size: data.byteLength,
      data,
      lastModified: Date.now(),
      source: 'created',
    };
  });

  return mergeNodesIntoWorkspace([], rawNodes);
}
