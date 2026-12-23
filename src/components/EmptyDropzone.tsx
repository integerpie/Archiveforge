import { FileArchive, FilePlus, FolderInput, FolderPlus, RefreshCw, Upload } from 'lucide-react';

interface EmptyDropzoneProps {
  onPickZip: () => void;
  onPickFolder: () => void;
  onPickFiles: () => void;
  onCreateFolder: () => void;
  onOpenConverter: () => void;
  onLoadSample: () => void;
}

export function EmptyDropzone({
  onPickZip,
  onPickFolder,
  onPickFiles,
  onCreateFolder,
  onOpenConverter,
  onLoadSample,
}: EmptyDropzoneProps) {
  return (
    <div className="flex-1 flex items-center justify-center p-4 sm:p-8 bg-slate-50">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 sm:p-10 text-center">
        <div className="mx-auto w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 mb-5 sm:mb-6">
          <Upload className="w-5 h-5" aria-hidden="true" />
        </div>

        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 mb-3 text-balance">
          Unpack zip files, organize folders, or prep 40+ files for upload
        </h1>
        <p className="text-sm text-slate-600 max-w-lg mx-auto mb-8 leading-relaxed">
          Drop a <span className="font-mono text-slate-800">.zip</span> file, a folder with subfolders inside it, or individual files anywhere here. Everything stays on your device.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 mb-8">
          <button
            type="button"
            onClick={onPickZip}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileArchive className="w-4 h-4" aria-hidden="true" />
            Open .zip File
          </button>
          <button
            type="button"
            onClick={onPickFolder}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderInput className="w-4 h-4 text-slate-600" aria-hidden="true" />
            Choose Folder
          </button>
          <button
            type="button"
            onClick={onPickFiles}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FilePlus className="w-4 h-4 text-slate-600" aria-hidden="true" />
            Choose Files
          </button>
          <button
            type="button"
            onClick={onCreateFolder}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-slate-600" aria-hidden="true" />
            New Folder
          </button>
          <button
            type="button"
            onClick={onOpenConverter}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-slate-600" aria-hidden="true" />
            Convert Files
          </button>
        </div>

        <div className="pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>Zip &amp; folders · Photo → music or video · Audio → picture · Make .zip</span>
          <button
            type="button"
            onClick={onLoadSample}
            className="font-medium text-blue-600 hover:text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Try a sample project
          </button>
        </div>
      </div>
    </div>
  );
}
