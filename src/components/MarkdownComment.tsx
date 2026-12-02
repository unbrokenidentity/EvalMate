import { Fragment, type ReactNode } from 'react';

interface MarkdownCommentProps {
  text: string;
  className?: string;
}

function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(line.slice(lastIndex, match.index));
    }
    const raw = match[0];
    const key = `${keyPrefix}-${partIdx++}`;
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(<strong key={key}>{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(<em key={key}>{raw.slice(1, -1)}</em>);
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code key={key} className="lm-studio-code">
          {raw.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push(line.slice(lastIndex));
  }

  return tokens;
}

export function MarkdownComment({ text, className = '' }: MarkdownCommentProps) {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const lines = trimmed.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let paragraphLines: string[] = [];
  let blockIdx = 0;

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    const key = `p-${blockIdx++}`;
    blocks.push(
      <p key={key} className="lm-studio-md-p">
        {paragraphLines.map((line, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            {renderInline(line, `${key}-${i}`)}
          </Fragment>
        ))}
      </p>
    );
    paragraphLines = [];
  };

  const flushList = () => {
    if (listItems.length === 0) return;
    const key = `ul-${blockIdx++}`;
    blocks.push(
      <ul key={key} className="lm-studio-md-ul">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      flushParagraph();
      listItems.push(bulletMatch[1]);
      continue;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const key = `h-${blockIdx++}`;
      blocks.push(
        <div key={key} className="lm-studio-md-h">
          {renderInline(headingMatch[1], key)}
        </div>
      );
      continue;
    }

    flushList();
    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();

  return <div className={`lm-studio-md ${className}`.trim()}>{blocks}</div>;
}