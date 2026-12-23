import { Download } from 'lucide-react';
import { InspectorTab } from '../types/filesystem';

interface TopBarProps {
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  hasFiles: boolean;
  onQuickZip: () => void;
  onClearWorkspace: () => void;
}

export function TopBar({
  activeTab,
  onChangeTab,
  hasFiles,
  onQuickZip,
  onClearWorkspace,
}: TopBarProps) {
  return (
    <header className="h-14 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8 shrink-0">
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onChangeTab('editor');
        }}
        className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
      >
        ArchiveForge
      </a>

      <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
        <button
          type="button"
          onClick={() => onChangeTab('editor')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'editor'
              ? 'border-blue-600 text-slate-900'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          View &amp; Edit
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('prep')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'prep'
              ? 'border-blue-600 text-slate-900'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Ready to Upload
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('zip')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'zip'
              ? 'border-blue-600 text-slate-900'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Make a .zip
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('convert')}
          className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'convert'
              ? 'border-blue-600 text-slate-900'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Convert
        </button>
        {hasFiles && (
          <button
            type="button"
            onClick={onClearWorkspace}
            className="py-1 border-b-2 border-transparent text-slate-500 hover:text-red-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Over
          </button>
        )}
      </nav>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          disabled={!hasFiles}
          onClick={onQuickZip}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Download Zip
        </button>
      </div>
    </header>
  );
}
