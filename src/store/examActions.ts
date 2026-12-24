import type { CustomExam, Semester } from '@/domain/model'
import { hideExam, restoreExam } from '@/domain/examMode'

export function addCustomExam(semester: Semester, exam: CustomExam): Semester {
  return { ...semester, customExams: [...semester.customExams, exam] }
}

export function updateCustomExam(
  semester: Semester,
  id: string,
  patch: Partial<Omit<CustomExam, 'id'>>,
): Semester {
  return {
    ...semester,
    customExams: semester.customExams.map((exam) =>
      exam.id === id ? { ...exam, ...patch } : exam,
    ),
  }
}

/** Removes a custom exam and restores any hidden-id that referenced it (legacy parity). */
export function removeCustomExam(semester: Semester, id: string): Semester {
  return {
    ...semester,
    customExams: semester.customExams.filter((exam) => exam.id !== id),
    hiddenExamIds: restoreExam(semester.hiddenExamIds, id),
  }
}

export function hideExamNode(semester: Semester, nodeId: string): Semester {
  return { ...semester, hiddenExamIds: hideExam(semester.hiddenExamIds, nodeId) }
}

export function restoreExamNode(semester: Semester, nodeId: string): Semester {
  return { ...semester, hiddenExamIds: restoreExam(semester.hiddenExamIds, nodeId) }
}

export function restoreExamNodes(semester: Semester, nodeIds: readonly string[]): Semester {
  return nodeIds.reduce(restoreExamNode, semester)
}
