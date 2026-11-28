export interface SseFrame {
  readonly event: string;
  readonly data: string;
  readonly id?: string;
}

export function parseSseBlock(block: string): SseFrame | null {
  let event = 'message';
  let id: string | undefined;
  const dataLines: string[] = [];

  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith(':')) {
      continue;
    }
    if (line.startsWith('event:')) {
      event = line.slice(6).trim() || 'message';
    } else if (line.startsWith('data:')) {
      const value = line.slice(5);
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
    } else if (line.startsWith('id:')) {
      id = line.slice(3).trim();
    }
  }

  if (dataLines.length === 0 && event === 'message' && !id) {
    return null;
  }

  return { event, data: dataLines.join('\n'), id };
}

function findBoundary(buffer: string): { index: number; length: number } | null {
  const lf = buffer.indexOf('\n\n');
  const crlf = buffer.indexOf('\r\n\r\n');
  if (lf === -1 && crlf === -1) {
    return null;
  }
  if (lf !== -1 && (crlf === -1 || lf <= crlf)) {
    return { index: lf, length: 2 };
  }
  return { index: crlf, length: 4 };
}

export async function consumeSseResponse(
  response: Response,
  onFrame: (frame: SseFrame) => void,
): Promise<void> {
  if (!response.body) {
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    let sep = findBoundary(buffer);
    while (sep !== null) {
      const block = buffer.slice(0, sep.index);
      buffer = buffer.slice(sep.index + sep.length);
      const frame = parseSseBlock(block);
      if (frame) {
        onFrame(frame);
      }
      sep = findBoundary(buffer);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    const frame = parseSseBlock(buffer);
    if (frame) {
      onFrame(frame);
    }
  }
}
