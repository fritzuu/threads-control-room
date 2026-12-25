export type ThreadStatus = 'queued' | 'running' | 'waiting' | 'done' | 'blocked';
export type VerifyStatus = 'unverified' | 'passed' | 'failed';
export type ArtifactType =
  | 'prd'
  | 'plan'
  | 'design'
  | 'code'
  | 'diagram'
  | 'report'
  | 'other';

export interface ThreadItem {
  id: string;
  project: string;
  title: string;
  brief: string;
  status: ThreadStatus;
  verifyStatus: VerifyStatus;
  parentId?: string;
  branch?: string;
  conversationId?: string;
  summary?: string;
  tags: string[];
  artifactIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ArtifactItem {
  id: string;
  project: string;
  title: string;
  type: ArtifactType;
  summary: string;
  path?: string;
  uri?: string;
  threadId?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ControlRoomState {
  version: 1;
  activeProject: string;
  projects: string[];
  threads: ThreadItem[];
  artifacts: ArtifactItem[];
  updatedAt: string;
}

export interface ThreadUpsertInput {
  id?: string;
  project?: string;
  title: string;
  brief: string;
  status?: ThreadStatus;
  verifyStatus?: VerifyStatus;
  parentId?: string;
  branch?: string;
  conversationId?: string;
  summary?: string;
  tags?: string[];
  artifactIds?: string[];
}

export interface ArtifactRegisterInput {
  id?: string;
  project?: string;
  title: string;
  type: ArtifactType;
  summary: string;
  path?: string;
  uri?: string;
  threadId?: string;
  tags?: string[];
}
