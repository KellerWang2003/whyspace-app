import {
  Code,
  FileText,
  Film,
  MonitorPlay,
  PenTool,
  Sheet as SheetIcon,
  Sparkles
} from 'lucide-react'
import type { ArtifactKind } from '@/lib/workspace'

// One Lucide icon per kind of artifact.
export const KIND_ICON: Record<ArtifactKind, typeof FileText> = {
  Prototype: MonitorPlay,
  Figma: PenTool,
  Repo: Code,
  Doc: FileText,
  'AI output': Sparkles,
  Sheet: SheetIcon,
  Video: Film
}
