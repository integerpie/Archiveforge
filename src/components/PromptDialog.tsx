import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface PromptDialogProps {
  mode: 'folder' | 'file' | null;
  targetFolder: string;
  onClose: () => void;
  onConfirmFolder: (folderName: string) => void;
  onConfirmFile: (fileName: string, content: string) => void;
}

export function PromptDialog({
  mode,
  targetFolder,
  onClose,
  onConfirmFolder,
  onConfirmFile,
}: PromptDialogProps) {
  const [name, setName] = useState('');
  const [content, setContent] = useState('');

  useEffect(() => {
    if (mode === 'folder') {
      setName('new-folder');
      setContent('');
    } else if (mode === 'file') {
      setName('notes.txt');
      setContent('');
    }
  }, [mode]);

  if (!mode) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim().replace(/[\\/]/g, '');
    if (!cleaned) return;
    if (mode === 'folder') {
      onConfirmFolder(cleaned);
    } else {
      onConfirmFile(cleaned, content);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {mode === 'folder' ? 'Create New Folder' : 'Create New File'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="text-xs text-slate-500">
            Location:{' '}
            <span className="font-mono text-slate-800">
              /{targetFolder || 'Root'}
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {mode === 'folder' ? 'Folder Name' : 'File Name'}
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={mode === 'folder' ? 'assets' : 'README.md'}
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-500"
            />
          </div>

          {mode === 'file' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Initial Content (optional)
              </label>
              <textarea
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Paste or type text here..."
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer"
            >
              {mode === 'folder' ? 'Create Folder' : 'Create File'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
