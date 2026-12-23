export type NodeKind = 'file' | 'folder';

export interface VfsNode {
  id: string;
  path: string;
  name: string;
  parentPath: string;
  kind: NodeKind;
  size: number;
  data?: Uint8Array;
  lastModified: number;
  modified?: boolean;
  source?: 'zip' | 'folder' | 'file' | 'created';
}

export type InspectorTab = 'editor' | 'prep' | 'zip' | 'convert';

export type SortField = 'name' | 'kind' | 'size' | 'lastModified';
export type SortDirection = 'asc' | 'desc';

export type CompressionLevel = 'store' | 'balanced' | 'maximum';

export type ZipScope = 'workspace' | 'currentFolder' | 'selected';

export interface ZipBuildOptions {
  archiveName: string;
  scope: ZipScope;
  compression: CompressionLevel;
  preserveNestedFolders: boolean;
  includeEmptyFolders: boolean;
  stripSystemJunk: boolean;
}

export interface NoticeMessage {
  id: string;
  tone: 'info' | 'success' | 'error';
  text: string;
}
