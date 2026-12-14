import type { CuratedStudyMeta, StudioCategoryId, StudyNode } from '../types/studio';

export interface AdhocSnap {
  fen: string;
  san: string;
  from: string;
  to: string;
}

export interface InteractiveAltBranch {
  node: StudyNode;
  isMistake: boolean;
}

export type MobileMoveToken =
  | { kind: 'open'; key: string }
  | { kind: 'close'; key: string }
  | { kind: 'move'; key: string; node: StudyNode; showNum: boolean; isVar: boolean };

export const CLIENT_STALE_MS = 1000 * 60 * 60 * 6;

export function getParentNodeId(nodeId: string): string | null {
  const lastDot = nodeId.lastIndexOf('.');
  if (lastDot < 0) return null;
  return nodeId.slice(0, lastDot);
}

export function flattenStudyMoveTokens(
  root: StudyNode,
  visibleNodeIds: Set<string> | null
): MobileMoveToken[] {
  const tokens: MobileMoveToken[] = [];

  const walk = (parent: StudyNode, forceNum: boolean, isVar: boolean) => {
    let cursor: StudyNode | undefined = parent;
    let needNum = forceNum;
    while (cursor && cursor.children.length > 0) {
      const main: StudyNode = cursor.children[0];
      if (visibleNodeIds && !visibleNodeIds.has(main.id)) break;
      const isWhite = main.ply % 2 === 1;
      tokens.push({
        kind: 'move',
        key: main.id,
        node: main,
        showNum: isWhite || needNum,
        isVar,
      });

      const alts = cursor.children
        .slice(1)
        .filter((v) => !visibleNodeIds || visibleNodeIds.has(v.id));

      for (const alt of alts) {
        tokens.push({ kind: 'open', key: `open-${alt.id}` });
        tokens.push({
          kind: 'move',
          key: alt.id,
          node: alt,
          showNum: true,
          isVar: true,
        });
        walk(alt, false, true);
        tokens.push({ kind: 'close', key: `close-${alt.id}` });
      }

      needNum = alts.length > 0;
      cursor = main;
    }
  };

  walk(root, true, false);
  return tokens;
}

export function filterLocalStudies(
  items: CuratedStudyMeta[],
  category: StudioCategoryId | 'all',
  q: string,
  sort: 'popular' | 'recent' | 'title'
): CuratedStudyMeta[] {
  const query = q.trim().toLowerCase();
  const filtered = items.filter((s) => {
    if (category !== 'all' && s.category !== category) return false;
    if (!query) return true;
    return (
      s.title.toLowerCase().includes(query) ||
      s.author.toLowerCase().includes(query) ||
      s.description.toLowerCase().includes(query) ||
      s.tags.some((t) => t.toLowerCase().includes(query))
    );
  });

  const copy = [...filtered];
  if (sort === 'title') {
    copy.sort((a, b) => a.title.localeCompare(b.title));
  } else if (sort === 'popular') {
    copy.sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
  }
  return copy;
}