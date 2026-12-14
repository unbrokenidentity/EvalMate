import { Fragment, useEffect, useRef } from 'react';
import type { StudyNode } from '../types/studio';
import { formatNagSymbol } from '../utils/studioPgn';
import { useI18n } from '../i18n/locales';

interface StudyMoveTreeProps {
  root: StudyNode;
  activeNodeId: string;
  onSelectNode: (nodeId: string) => void;
  /** In interactive mode, only show nodes already reached by the player */
  visibleNodeIds?: Set<string> | null;
}

function getMainlinePath(root: StudyNode, visibleNodeIds?: Set<string> | null): StudyNode[] {
  const path: StudyNode[] = [];
  let cursor: StudyNode | undefined = root.children[0];
  while (cursor) {
    if (visibleNodeIds && !visibleNodeIds.has(cursor.id)) break;
    path.push(cursor);
    cursor = cursor.children[0];
  }
  return path;
}

function VariationBranch({
  startNode,
  activeNodeId,
  activeRef,
  onSelectNode,
  visibleNodeIds,
}: {
  startNode: StudyNode;
  activeNodeId: string;
  activeRef: React.RefObject<HTMLButtonElement | null>;
  onSelectNode: (nodeId: string) => void;
  visibleNodeIds?: Set<string> | null;
}) {
  const chain: StudyNode[] = [];
  let cursor: StudyNode | undefined = startNode;
  while (cursor) {
    if (visibleNodeIds && !visibleNodeIds.has(cursor.id)) break;
    chain.push(cursor);
    cursor = cursor.children[0];
  }

  if (chain.length === 0) return null;

  return (
    <div className="lm-variation lm-studio-var">
      {chain.map((node, idx) => {
        const isWhite = node.ply % 2 === 1;
        const moveNum = Math.ceil(node.ply / 2);
        const prevHadSubVars =
          idx > 0 &&
          chain[idx - 1].children
            .slice(1)
            .some((v) => !visibleNodeIds || visibleNodeIds.has(v.id));
        const showNum = isWhite || idx === 0 || prevHadSubVars;
        const active = node.id === activeNodeId;
        const nag = node.nags.map(formatNagSymbol).find(Boolean) ?? null;
        const subVars = node.children.slice(1).filter((v) => !visibleNodeIds || visibleNodeIds.has(v.id));

        return (
          <Fragment key={node.id}>
            <span className="lm-var-item">
              {showNum && (
                <span className="lm-var-num">
                  {moveNum}
                  {isWhite ? '.' : '…'}
                </span>
              )}
              <button
                ref={active ? activeRef : null}
                type="button"
                onClick={() => onSelectNode(node.id)}
                className={`lm-var-move ${active ? 'active' : ''}`}
                title={node.comment || undefined}
              >
                <span>
                  {node.san}
                  {nag ? <span className="lm-studio-nag">{nag}</span> : null}
                </span>
                {node.comment && <span className="lm-studio-has-note" aria-hidden="true" />}
              </button>
            </span>

            {subVars.length > 0 && (
              <div className="lm-studio-subvars">
                {subVars.map((sub) => (
                  <VariationBranch
                    key={sub.id}
                    startNode={sub}
                    activeNodeId={activeNodeId}
                    activeRef={activeRef}
                    onSelectNode={onSelectNode}
                    visibleNodeIds={visibleNodeIds}
                  />
                ))}
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

export function StudyMoveTree({
  root,
  activeNodeId,
  onSelectNode,
  visibleNodeIds = null,
}: StudyMoveTreeProps) {
  const { t } = useI18n();
  const listRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const mainline = getMainlinePath(root, visibleNodeIds);

  useEffect(() => {
    const list = listRef.current;
    const active = activeRef.current;
    if (!list || !active) return;

    const itemTop = active.offsetTop;
    const itemBottom = itemTop + active.offsetHeight;

    if (itemTop < list.scrollTop) {
      list.scrollTo({ top: Math.max(0, itemTop - 6), behavior: 'smooth' });
    } else if (itemBottom > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: itemBottom - list.clientHeight + 6, behavior: 'smooth' });
    }
  }, [activeNodeId]);

  if (mainline.length === 0) {
    return (
      <div ref={listRef} className="lm-move-list">
        <div className="lm-empty">
          {visibleNodeIds ? t('Make the first move on the board') : t('No moves in this chapter')}
        </div>
      </div>
    );
  }

  // group mainline into rows, supporting starting from black move
  const rows: Array<{ moveNum: number; white?: StudyNode; black?: StudyNode }> = [];
  let idx = 0;

  while (idx < mainline.length) {
    const node = mainline[idx];
    const moveNum = Math.ceil(node.ply / 2);
    const isWhite = node.ply % 2 === 1;

    if (isWhite) {
      const next = mainline[idx + 1];
      if (next && next.ply === node.ply + 1) {
        rows.push({ moveNum, white: node, black: next });
        idx += 2;
      } else {
        rows.push({ moveNum, white: node });
        idx += 1;
      }
    } else {
      rows.push({ moveNum, black: node });
      idx += 1;
    }
  }

  const rootAltVariations = root.children
    .slice(1)
    .filter((v) => !visibleNodeIds || visibleNodeIds.has(v.id));

  return (
    <div ref={listRef} className="lm-move-list">
      {rows.map((row, rowIdx) => {
        const whiteActive = row.white?.id === activeNodeId;
        const blackActive = row.black?.id === activeNodeId;

        const whiteNag = row.white?.nags.map(formatNagSymbol).find(Boolean) ?? null;
        const blackNag = row.black?.nags.map(formatNagSymbol).find(Boolean) ?? null;

        // variations branching before white
        const whiteAlts =
          rowIdx === 0
            ? rootAltVariations
            : (rows[rowIdx - 1]?.black?.children.slice(1) ?? []).filter(
                (v) => !visibleNodeIds || visibleNodeIds.has(v.id)
              );

        // variations branching after white
        const blackAlts = (row.white?.children.slice(1) ?? []).filter(
          (v) => !visibleNodeIds || visibleNodeIds.has(v.id)
        );

        const splitRow = whiteAlts.length > 0 && Boolean(row.white) && Boolean(row.black);

        return (
          <Fragment key={`${row.moveNum}-${rowIdx}`}>
            <div className="lm-move-row">
              <span className="lm-move-num">{row.moveNum}.</span>

              {row.white ? (
                <button
                  ref={whiteActive ? activeRef : null}
                  type="button"
                  onClick={() => onSelectNode(row.white!.id)}
                  title={row.white.comment || undefined}
                  className={`lm-move ${whiteActive ? 'active' : ''}`}
                >
                  <span className="lm-move-san">
                    {row.white.san}
                    {whiteNag ? <span className="lm-studio-nag">{whiteNag}</span> : null}
                  </span>
                  {row.white.comment && <span className="lm-studio-has-note" aria-hidden="true" />}
                </button>
              ) : (
                <span className="lm-move lm-faint">…</span>
              )}

              {splitRow ? (
                <span className="lm-move lm-faint">…</span>
              ) : row.black ? (
                <button
                  ref={blackActive ? activeRef : null}
                  type="button"
                  onClick={() => onSelectNode(row.black!.id)}
                  title={row.black.comment || undefined}
                  className={`lm-move ${blackActive ? 'active' : ''}`}
                >
                  <span className="lm-move-san">
                    {row.black.san}
                    {blackNag ? <span className="lm-studio-nag">{blackNag}</span> : null}
                  </span>
                  {row.black.comment && <span className="lm-studio-has-note" aria-hidden="true" />}
                </button>
              ) : (
                <span />
              )}
            </div>

            {whiteAlts.map((alt) => (
              <VariationBranch
                key={alt.id}
                startNode={alt}
                activeNodeId={activeNodeId}
                activeRef={activeRef}
                onSelectNode={onSelectNode}
                visibleNodeIds={visibleNodeIds}
              />
            ))}

            {splitRow && row.black && (
              <div className="lm-move-row">
                <span className="lm-move-num">{row.moveNum}.</span>
                <span className="lm-move lm-faint">…</span>
                <button
                  ref={blackActive ? activeRef : null}
                  type="button"
                  onClick={() => onSelectNode(row.black!.id)}
                  title={row.black.comment || undefined}
                  className={`lm-move ${blackActive ? 'active' : ''}`}
                >
                  <span className="lm-move-san">
                    {row.black.san}
                    {blackNag ? <span className="lm-studio-nag">{blackNag}</span> : null}
                  </span>
                  {row.black.comment && <span className="lm-studio-has-note" aria-hidden="true" />}
                </button>
              </div>
            )}

            {blackAlts.map((alt) => (
              <VariationBranch
                key={alt.id}
                startNode={alt}
                activeNodeId={activeNodeId}
                activeRef={activeRef}
                onSelectNode={onSelectNode}
                visibleNodeIds={visibleNodeIds}
              />
            ))}
          </Fragment>
        );
      })}
    </div>
  );
}