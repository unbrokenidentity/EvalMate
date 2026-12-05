import fs from 'node:fs/promises';
import path from 'node:path';
import { Chess } from 'chess.js';

function normFen(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

function parseUci(uci) {
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

async function main() {
  const notesPath = process.argv[2];
  if (!notesPath) {
    console.error('Usage: node scripts/merge-opening-notes.mjs <path-to-notes.json>');
    process.exit(1);
  }

  const notes = JSON.parse(await fs.readFile(notesPath, 'utf8'));
  const coursePath = path.join(process.cwd(), 'public', 'openings-db', `${notes.courseId}.json`);
  const course = JSON.parse(await fs.readFile(coursePath, 'utf8'));

  course.ideas = Array.isArray(notes.ideas) ? notes.ideas : undefined;
  course.introSlides = Array.isArray(notes.introSlides) ? notes.introSlides : undefined;

  for (const section of course.sections ?? []) {
    for (const line of section.lines ?? []) {
      line.idea = notes.lineIdeas?.[line.id] || undefined;
      line.checkpoint = notes.lineCheckpoints?.[line.id] || undefined;

      const chess = new Chess();
      for (const uci of line.setupMoves ?? []) {
        chess.move(parseUci(uci));
      }

      for (const step of line.steps ?? []) {
        const key = `${normFen(chess.fen())}|${step.uci}`;
        const note = notes.stepNotes?.[key];
        if (typeof note === 'string' && note.trim()) {
          step.note = note;
        } else {
          delete step.note;
        }

        const mistakes = notes.mistakeNotes?.[key];
        if (mistakes && typeof mistakes === 'object' && !Array.isArray(mistakes) && Object.keys(mistakes).length > 0) {
          step.mistakeNotes = mistakes;
        } else {
          delete step.mistakeNotes;
        }

        const shapes = notes.stepShapes?.[key];
        if (Array.isArray(shapes) && shapes.length > 0) {
          step.shapes = shapes;
        } else {
          delete step.shapes;
        }

        chess.move(parseUci(step.uci));
      }
    }
  }

  await fs.writeFile(coursePath, JSON.stringify(course, null, 2), 'utf8');
  console.log(`Merged notes into ${coursePath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});