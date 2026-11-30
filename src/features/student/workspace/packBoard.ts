/*
  packBoard.ts: the teacher's own worked board, written in the pack (schemas: PackBoard).

  When a pack carries a board for the open exercise (assignment) or for one of its notions
  (revision), the workspace starts with it: the tutor draws the figure, then the student
  presses Next line for each line. Nothing here calls a model, so the drawing always shows,
  online or not. In an assignment the lines stop before the answer (the pack is checked by
  the same leak rules in demo.test.ts).
*/
import type { CoursePackDoc, Exercise, PackDoc, TutorReply } from '../../../domain/schemas';

export function packBoardFor(pack: PackDoc, exercise: Exercise | undefined, mode: 'assignment' | 'revision'): { message: string; reply: TutorReply } | null {
  const board = mode === 'assignment' ? exercise?.board : (pack as CoursePackDoc).content.notions?.find((n) => n.board)?.board;
  if (!board) return null;
  const source = mode === 'assignment' ? exercise?.id : (pack as CoursePackDoc).content.notions.find((n) => n.board)?.id;
  return {
    message: board.message,
    reply: {
      kind: mode === 'assignment' ? 'hint' : 'explanation',
      message: board.message,
      sources: source ? [source] : [],
      confidence: 1,
      sheet: { title: board.title, figure: board.figure, lines: board.lines.map((text) => ({ text, kind: 'write' as const })) },
    },
  };
}
