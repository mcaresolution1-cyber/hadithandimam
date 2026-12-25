/** Renders a search snippet, turning the API's match markers into <mark>. */
export function Highlight({ text, start, end }: { text: string; start: string; end: string }) {
  const parts: React.ReactNode[] = [];
  let rest = text;
  let k = 0;
  while (rest.length) {
    const i = rest.indexOf(start);
    if (i < 0) {
      parts.push(rest);
      break;
    }
    if (i > 0) parts.push(rest.slice(0, i));
    const j = rest.indexOf(end, i + start.length);
    const stop = j < 0 ? rest.length : j;
    parts.push(<mark key={k++}>{rest.slice(i + start.length, stop)}</mark>);
    rest = j < 0 ? '' : rest.slice(j + end.length);
  }
  return <>{parts}</>;
}
