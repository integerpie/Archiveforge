import { useState } from 'react';
import {
  ArrowUpDown,
  ChevronRight,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FileImage,
  FilePlus,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { SortDirection, SortField, VfsNode } from '../types/filesystem';
import {
  computeFolderStats,
  formatBytes,
  getExtension,
  isImageNode,
  isSystemJunkPath,
  isTextNode,
  joinPath,
} from '../utils/vfs';

interface FileTableProps {
  allNodes: VfsNode[];
  currentFolder: string;
  selectedPaths: Set<string>;
  activeFilePath: string | null;
  searchQuery: string;
  viewMode: 'folder' | 'flat';
  sortField: SortField;
  sortDirection: SortDirection;
  onChangeSearch: (q: string) => void;
  onChangeViewMode: (mode: 'folder' | 'flat') => void;
  onToggleSort: (field: SortField) => void;
  onNavigateFolder: (path: string) => void;
  onSelectFile: (path: string) => void;
  onToggleCheck: (path: string) => void;
  onToggleCheckAll: (paths: string[]) => void;
  onRenameNode: (oldPath: string, newName: string) => void;
  onMovePath: (sourcePath: string, targetFolder: string) => void;
  onDeletePaths: (paths: string[]) => void;
  onDownloadSingleFile: (node: VfsNode) => void;
  onZipFolderNode: (folderPath: string) => void;
  onCopyFileText: (node: VfsNode) => void;
  onPickFiles: () => void;
  onPickFolder: () => void;
  onPickZip: () => void;
  onCreateFolder: () => void;
  onCreateFile: () => void;
  onZipSelected: () => void;
  onDownloadSelectedIndividual: () => void;
}

export function FileTable({
  allNodes,
  currentFolder,
  selectedPaths,
  activeFilePath,
  searchQuery,
  viewMode,
  sortField,
  sortDirection,
  onChangeSearch,
  onChangeViewMode,
  onToggleSort,
  onNavigateFolder,
  onSelectFile,
  onToggleCheck,
  onToggleCheckAll,
  onRenameNode,
  onMovePath,
  onDeletePaths,
  onDownloadSingleFile,
  onZipFolderNode,
  onCopyFileText,
  onPickFiles,
  onPickFolder,
  onPickZip,
  onCreateFolder,
  onCreateFile,
  onZipSelected,
  onDownloadSelectedIndividual,
}: FileTableProps) {
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);

  const breadcrumbs = currentFolder ? currentFolder.split('/') : [];

  const visibleNodes = allNodes
    .filter((node) => {
      if (searchQuery.trim()) {
        return node.path.toLowerCase().includes(searchQuery.trim().toLowerCase());
      }
      if (viewMode === 'flat') {
        return node.kind === 'file';
      }
      return node.parentPath === currentFolder;
    })
    .sort((a, b) => {
      // Folders always first when sorting in folder mode unless sorting by size
      if (sortField !== 'size' && a.kind !== b.kind) {
        return a.kind === 'folder' ? -1 : 1;
      }
      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else if (sortField === 'kind') {
        cmp = getExtension(a.name).localeCompare(getExtension(b.name));
      } else if (sortField === 'size') {
        cmp = a.size - b.size;
      } else {
        cmp = a.lastModified - b.lastModified;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

  const visiblePaths = visibleNodes.map((n) => n.path);
  const allVisibleSelected =
    visiblePaths.length > 0 && visiblePaths.every((p) => selectedPaths.has(p));

  const startRename = (node: VfsNode) => {
    setRenamingPath(node.path);
    setRenameDraft(node.name);
  };

  const commitRename = (node: VfsNode) => {
    const trimmed = renameDraft.trim().replace(/[\\/]/g, '');
    if (trimmed && trimmed !== node.name) {
      onRenameNode(node.path, trimmed);
    }
    setRenamingPath(null);
  };

  const renderIcon = (node: VfsNode) => {
    if (node.kind === 'folder') {
      return <Folder className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />;
    }
    if (isImageNode(node)) {
      return <FileImage className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />;
    }
    const ext = getExtension(node.name);
    if (['ts', 'tsx', 'js', 'jsx', 'json', 'html', 'css', 'py'].includes(ext)) {
      return <FileCode2 className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />;
    }
    if (ext === 'zip') {
      return <FileArchive className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />;
    }
    return <FileText className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />;
  };

  return (
    <section className="flex-1 min-w-0 flex flex-col bg-white touch-pan-y">
      {/* Toolbar Row 1: Breadcrumb + Add Actions */}
      <div className="px-3 sm:px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm min-w-0">
          <button
            type="button"
            onClick={() => {
              onChangeViewMode('folder');
              onNavigateFolder('');
            }}
            className={`px-1.5 py-0.5 rounded hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer ${
              currentFolder === '' && viewMode === 'folder'
                ? 'font-semibold text-slate-900'
                : 'text-slate-600'
            }`}
          >
            Root
          </button>
          {breadcrumbs.map((segment, index) => {
            const path = breadcrumbs.slice(0, index + 1).join('/');
            const isLast = index === breadcrumbs.length - 1;
            return (
              <div key={path} className="flex items-center gap-1 min-w-0">
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => {
                    onChangeViewMode('folder');
                    onNavigateFolder(path);
                  }}
                  className={`px-1.5 py-0.5 rounded hover:bg-slate-100 truncate max-w-[160px] cursor-pointer ${
                    isLast ? 'font-semibold text-slate-900' : 'text-slate-600'
                  }`}
                >
                  {segment}
                </button>
              </div>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPickZip}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileArchive className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            Import .zip
          </button>
          <button
            type="button"
            onClick={onPickFolder}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderInput className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            Add Folder
          </button>
          <button
            type="button"
            onClick={onPickFiles}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            Add Files
          </button>
          <button
            type="button"
            onClick={onCreateFolder}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            New Folder
          </button>
          <button
            type="button"
            onClick={onCreateFile}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            New File
          </button>
        </div>
      </div>

      {/* Toolbar Row 2: Search + View Mode Toggle */}
      <div className="px-3 sm:px-5 py-2.5 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Search files or folders..."
            className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onChangeSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-md">
          <button
            type="button"
            onClick={() => onChangeViewMode('folder')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'folder'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Folder
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('flat')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              viewMode === 'flat'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Files
          </button>
        </div>
      </div>

      {/* Contextual Selection Action Bar */}
      {selectedPaths.size > 0 && (
        <div className="px-5 py-2 border-b border-blue-200 bg-blue-50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-blue-900 tabular-nums">
            {selectedPaths.size} {selectedPaths.size === 1 ? 'item' : 'items'} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onZipSelected}
              className="inline-flex items-center gap-1.5 px-3 py-1 font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileArchive className="w-3.5 h-3.5" aria-hidden="true" />
              Zip Selected
            </button>
            <button
              type="button"
              onClick={onDownloadSelectedIndividual}
              className="inline-flex items-center gap-1.5 px-3 py-1 font-medium text-slate-800 bg-white border border-slate-300 rounded hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Download Files Separately
            </button>
            <button
              type="button"
              onClick={() => onDeletePaths(Array.from(selectedPaths))}
              className="inline-flex items-center gap-1.5 px-3 py-1 font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Main Data Grid */}
      <div className="flex-1 overflow-x-auto lg:overflow-auto touch-pan-y">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
            <tr>
              <th className="w-9 sm:w-10 px-2.5 sm:px-4 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Select all visible items"
                  checked={allVisibleSelected}
                  onChange={() => onToggleCheckAll(visiblePaths)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
              </th>
              <th className="px-2 sm:px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onToggleSort('name')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                >
                  Name
                  <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="px-3 py-2.5 hidden sm:table-cell">Details</th>
              <th className="px-2 sm:px-3 py-2.5 text-right w-16 sm:w-24">
                <button
                  type="button"
                  onClick={() => onToggleSort('size')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer ml-auto"
                >
                  Size
                  <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="px-2.5 sm:px-4 py-2.5 text-right w-24 sm:w-36">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {currentFolder !== '' && viewMode === 'folder' && !searchQuery && (
              <tr
                onClick={() => {
                  const parts = currentFolder.split('/');
                  parts.pop();
                  onNavigateFolder(parts.join('/'));
                }}
                className="h-10 hover:bg-slate-50 cursor-pointer text-slate-600"
              >
                <td className="px-4" />
                <td className="px-3 font-medium" colSpan={4}>
                  .. / Parent Folder
                </td>
              </tr>
            )}

            {visibleNodes.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-16 text-center text-slate-500">
                  {searchQuery
                    ? `No files or folders match "${searchQuery}".`
                    : 'This folder is empty. Drop files here or use New File / New Folder above.'}
                </td>
              </tr>
            ) : (
              visibleNodes.map((node) => {
                const isSelected = selectedPaths.has(node.path);
                const isActiveFile = activeFilePath === node.path;
                const isJunk = isSystemJunkPath(node.path);
                const folderStats =
                  node.kind === 'folder' ? computeFolderStats(allNodes, node.path) : null;
                const isDragTarget = dragOverFolder === node.path;

                return (
                  <tr
                    key={node.path}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-vfs-path', node.path);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      if (
                        node.kind === 'folder' &&
                        e.dataTransfer.types.includes('application/x-vfs-path')
                      ) {
                        e.preventDefault();
                        setDragOverFolder(node.path);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverFolder === node.path) setDragOverFolder(null);
                    }}
                    onDrop={(e) => {
                      if (node.kind === 'folder') {
                        const sourcePath = e.dataTransfer.getData('application/x-vfs-path');
                        if (sourcePath && sourcePath !== node.path) {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragOverFolder(null);
                          onMovePath(sourcePath, node.path);
                        }
                      }
                    }}
                    onClick={() => {
                      if (renamingPath === node.path) return;
                      if (node.kind === 'folder') {
                        onChangeViewMode('folder');
                        onNavigateFolder(node.path);
                      } else {
                        onSelectFile(node.path);
                      }
                    }}
                    className={`h-10 transition-colors cursor-pointer group ${
                      isDragTarget
                        ? 'bg-blue-100'
                        : isActiveFile
                          ? 'bg-blue-50/70'
                          : isSelected
                            ? 'bg-slate-50'
                            : 'hover:bg-slate-50'
                    }`}
                  >
                    <td
                      className="px-2.5 sm:px-4"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${node.name}`}
                        checked={isSelected}
                        onChange={() => onToggleCheck(node.path)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </td>

                    <td className="px-2 sm:px-3 max-w-[180px] sm:max-w-[300px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {renderIcon(node)}
                        {renamingPath === node.path ? (
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => commitRename(node)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(node);
                              if (e.key === 'Escape') setRenamingPath(null);
                            }}
                            className="w-full px-2 py-0.5 text-xs font-mono bg-white border border-blue-500 rounded focus:outline-none"
                          />
                        ) : (
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {node.name}
                            </div>
                            {(viewMode === 'flat' || searchQuery) && node.parentPath && (
                              <div className="text-[11px] font-mono text-slate-400 truncate">
                                {node.parentPath}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="px-3 hidden sm:table-cell text-slate-500 whitespace-nowrap">
                      {node.kind === 'folder' && folderStats ? (
                        <span className="tabular-nums">
                          Folder · {folderStats.fileCount} files
                          {folderStats.folderCount > 0
                            ? ` · ${folderStats.folderCount} subfolders`
                            : ''}
                        </span>
                      ) : (
                        <span>
                          {getExtension(node.name).toUpperCase() || 'FILE'}
                          {node.modified ? ' · Changed' : ''}
                          {isJunk ? ' · Hidden junk' : ''}
                        </span>
                      )}
                    </td>

                    <td className="px-2 sm:px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {node.kind === 'folder' && folderStats
                        ? formatBytes(folderStats.totalSize)
                        : formatBytes(node.size)}
                    </td>

                    <td
                      className="px-2.5 sm:px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-0.5 sm:gap-1">
                        {node.kind === 'file' && isTextNode(node) && (
                          <button
                            type="button"
                            title="Copy text content"
                            aria-label={`Copy text of ${node.name}`}
                            onClick={() => onCopyFileText(node)}
                            className="hidden sm:inline-flex p-1.5 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title={
                            node.kind === 'folder' ? 'Download folder as .zip' : 'Download file'
                          }
                          aria-label={
                            node.kind === 'folder'
                              ? `Zip and download ${node.name}`
                              : `Download ${node.name}`
                          }
                          onClick={() =>
                            node.kind === 'folder'
                              ? onZipFolderNode(joinPath('', node.path))
                              : onDownloadSingleFile(node)
                          }
                          className="p-1.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Rename"
                          aria-label={`Rename ${node.name}`}
                          onClick={() => startRename(node)}
                          className="p-1.5 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          aria-label={`Delete ${node.name}`}
                          onClick={() => onDeletePaths([node.path])}
                          className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
