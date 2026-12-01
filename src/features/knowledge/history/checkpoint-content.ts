import { DOMSerializer } from '@tiptap/pm/model';
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model';

/** Validates checkpoint JSON against the editor schema; null when undecodable. */
export function checkpointBodyToNode(body: unknown, schema: Schema): ProseMirrorNode | null {
  try {
    const node = schema.nodeFromJSON(body);
    return node.type === schema.topNodeType ? node : null;
  } catch {
    return null;
  }
}

/** Read-only preview rendering without mounting an editor instance. */
export function renderCheckpointHtml(body: unknown, schema: Schema): string | null {
  const node = checkpointBodyToNode(body, schema);
  if (!node) return null;
  const serializer = DOMSerializer.fromSchema(schema);
  const host = document.createElement('div');
  // The doc wrapper has no toDOM spec; its content fragment is the body.
  host.appendChild(serializer.serializeFragment(node.content));
  return host.innerHTML;
}
