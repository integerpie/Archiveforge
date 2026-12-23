import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
} from 'lucide-react';
import { VfsNode } from '../types/filesystem';
import { formatBytes } from '../utils/vfs';

interface FolderTreeProps {
  nodes: VfsNode[];
  currentFolder: string;
  onSelectFolder: (path: string) => void;
  onCreateSubfolder: (parentPath: string) => void;
  onMovePath: (sourcePath: string, targetFolder: string) => void;
}

export function FolderTree({
  nodes,
  currentFolder,
  onSelectFolder,
  onCreateSubfolder,
  onMovePath,
}: FolderTreeProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['']));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);

  const folders = nodes.filter((n) => n.kind === 'folder');
  const totalFiles = nodes.filter((n) => n.kind === 'file').length;
  const totalBytes = nodes
    .filter((n) => n.kind === 'file')
    .reduce((acc, n) => acc + n.size, 0);

  const childrenMap = new Map<string, VfsNode[]>();
  for (const folder of folders) {
    const list = childrenMap.get(folder.parentPath) || [];
    list.push(folder);
    childrenMap.set(folder.parentPath, list);
  }
  for (const list of childrenMap.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }

  // Count direct & nested files per folder
  const fileCountIn = (folderPath: string): number => {
    const prefix = folderPath ? `${folderPath}/` : '';
    return nodes.filter(
      (n) => n.kind === 'file' && (prefix === '' || n.path.startsWith(prefix))
    ).length;
  };

  const toggleExpand = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const renderBranch = (parentPath: string, depth: number) => {
    const subFolders = childrenMap.get(parentPath) || [];
    return subFolders.map((folder) => {
      const hasChildren = (childrenMap.get(folder.path) || []).length > 0;
      const isExpanded = expanded.has(folder.path);
      const isActive = currentFolder === folder.path;
      const count = fileCountIn(folder.path);
      const isDragTarget = dragOverPath === folder.path;

      return (
        <div key={folder.path}>
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              onSelectFolder(folder.path);
              if (hasChildren && !isExpanded) {
                toggleExpand(folder.path);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectFolder(folder.path);
              }
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('application/x-vfs-path')) {
                e.preventDefault();
                setDragOverPath(folder.path);
              }
            }}
            onDragLeave={() => {
              if (dragOverPath === folder.path) setDragOverPath(null);
            }}
            onDrop={(e) => {
              const sourcePath = e.dataTransfer.getData('application/x-vfs-path');
              if (sourcePath) {
                e.preventDefault();
                e.stopPropagation();
                setDragOverPath(null);
                onMovePath(sourcePath, folder.path);
              }
            }}
            style={{ paddingLeft: `${10 + depth * 14}px` }}
            className={`group flex items-center justify-between pr-2 py-1.5 text-xs rounded-md cursor-pointer transition-colors ${
              isDragTarget
                ? 'bg-blue-100 text-blue-900'
                : isActive
                  ? 'bg-blue-50 text-blue-700 font-semibold'
                  : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                aria-label={isExpanded ? 'Collapse folder' : 'Expand folder'}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(folder.path);
                }}
                className={`w-4 h-4 flex items-center justify-center rounded hover:bg-slate-200/70 shrink-0 ${
                  hasChildren ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                {isExpanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
              </button>
              {isActive || isExpanded ? (
                <FolderOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{folder.name}</span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title="New subfolder"
                aria-label={`Create subfolder inside ${folder.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((prev) => new Set(prev).add(folder.path));
                  onCreateSubfolder(folder.path);
                }}
                className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-900 transition-opacity"
              >
                <FolderPlus className="w-3 h-3" />
              </button>
              <span className="text-[11px] font-mono tabular-nums text-slate-400 pl-1">
                {count}
              </span>
            </div>
          </div>
          {hasChildren && isExpanded && renderBranch(folder.path, depth + 1)}
        </div>
      );
    });
  };

  return (
    <aside className="w-full lg:w-64 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col shrink-0">
      <div className="px-4 py-2.5 lg:py-3 border-b border-slate-100 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 lg:pointer-events-none cursor-pointer"
        >
          <span className="lg:hidden text-slate-500">
            {mobileOpen ? (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </span>
          <span>Folders ({folders.length})</span>
          {currentFolder && (
            <span className="lg:hidden text-[11px] font-mono font-normal text-blue-600 truncate max-w-[140px]">
              · {currentFolder}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onCreateSubfolder('')}
          title="New top-level folder"
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer whitespace-nowrap shrink-0"
        >
          <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
          New
        </button>
      </div>

      <div
        className={`${
          mobileOpen ? 'block' : 'hidden'
        } lg:block flex-1 overflow-y-auto p-2 space-y-0.5 max-h-56 lg:max-h-none`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            onSelectFolder('');
            setMobileOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectFolder('');
            }
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-vfs-path')) {
              e.preventDefault();
              setDragOverPath('');
            }
          }}
          onDragLeave={() => {
            if (dragOverPath === '') setDragOverPath(null);
          }}
          onDrop={(e) => {
            const sourcePath = e.dataTransfer.getData('application/x-vfs-path');
            if (sourcePath) {
              e.preventDefault();
              e.stopPropagation();
              setDragOverPath(null);
              onMovePath(sourcePath, '');
            }
          }}
          className={`flex items-center justify-between px-2.5 py-2 text-xs rounded-md cursor-pointer transition-colors ${
            dragOverPath === ''
              ? 'bg-blue-100 text-blue-900'
              : currentFolder === ''
                ? 'bg-blue-50 text-blue-700 font-semibold'
                : 'text-slate-800 hover:bg-slate-100'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <HardDrive className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span className="truncate">All Files (Top)</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {totalFiles}
          </span>
        </div>

        {renderBranch('', 0)}
      </div>

      <div className="hidden lg:flex px-4 py-3 border-t border-slate-100 text-xs text-slate-500 items-center justify-between">
        <span className="tabular-nums">{folders.length} folders</span>
        <span className="font-mono tabular-nums text-slate-700">{formatBytes(totalBytes)}</span>
      </div>
    </aside>
  );
}
