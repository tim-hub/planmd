export type Status = 'todo' | 'in-progress' | 'done' | 'archive'
export type UrgencyLevel = 1 | 2 | 3 | 4
export type ImportanceLevel = 1 | 2 | 3 | 4

export interface Task {
  id: string
  title: string
  description: string
  dod: string
  status: Status
  urgency?: UrgencyLevel
  importance?: ImportanceLevel
  dep: string[]
  blocks: string[]
  commit?: string
  phaseId: number
}

export interface Phase {
  id: number
  title: string
  created?: string
  color: string
  tasks: Task[]
}

export interface PlanDocument {
  version?: string
  title?: string
  phases: Phase[]
}

export interface ValidationIssue {
  level: 'error' | 'warning'
  taskId?: string
  message: string
}

export interface ValidationResult {
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}
