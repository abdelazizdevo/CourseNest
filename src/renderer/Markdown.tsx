import type { ReactNode } from 'react';

function inline(text: string, seek?: (seconds: number) => void): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d+:\d{2}(?::\d{2})?\])/g).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (/^\[\d+:\d{2}(?::\d{2})?\]$/.test(part) && seek) {
      const time = part.slice(1, -1); const seconds = time.split(':').reduce((total, n) => total * 60 + Number(n), 0);
      return <button key={i} className="timestamp" onClick={() => seek(seconds)} aria-label={`Seek to ${time}`}>{time}</button>;
    }
    return part;
  });
}
function Highlight({ code }: { code: string }) {
  const parts = code.split(/(\/\/[^\n]*|#[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`|\b(?:const|let|var|function|return|import|from|export|default|if|else|await|async|class|def|for|while|true|false|null|None|new)\b|\b\d+(?:\.\d+)?\b)/g);
  return <code>{parts.map((part, i) => {
    const kind = /^(\/\/|#)/.test(part) ? 'comment' : /^["'`]/.test(part) ? 'string' : /^\d/.test(part) ? 'number' : /^(const|let|var|function|return|import|from|export|default|if|else|await|async|class|def|for|while|true|false|null|None|new)$/.test(part) ? 'keyword' : '';
    return kind ? <span key={i} className={`syntax-${kind}`}>{part}</span> : part;
  })}</code>;
}
// User text stays React text and never becomes executable HTML.
export function Markdown({ text, seek }: { text: string; seek?: (seconds: number) => void }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n'); const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const language = line.slice(3).trim(); const code: string[] = [];
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]);
      blocks.push(<pre key={i} className="code-block"><span className="code-language">{language || 'Code'}</span><Highlight code={code.join('\n')} /></pre>);
    } else if (/^#{1,3}\s/.test(line)) {
      const level = line.indexOf(' '); const content = inline(line.slice(level + 1), seek);
      blocks.push(level === 1 ? <h1 key={i}>{content}</h1> : level === 2 ? <h2 key={i}>{content}</h2> : <h3 key={i}>{content}</h3>);
    } else if (/^\s*[-*]\s/.test(line)) {
      const items: ReactNode[] = [];
      do { items.push(<li key={i}>{inline(lines[i].replace(/^\s*[-*]\s/, ''), seek)}</li>); i++; } while (i < lines.length && /^\s*[-*]\s/.test(lines[i]));
      i--; blocks.push(<ul key={i}>{items}</ul>);
    } else if (line.trim()) {
      const paragraph = [line];
      while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#{1,3}\s|```|\s*[-*]\s)/.test(lines[i + 1])) paragraph.push(lines[++i]);
      blocks.push(<p key={i}>{inline(paragraph.join('\n'), seek)}</p>);
    }
  }
  return <div className="markdown">{blocks}</div>;
}
