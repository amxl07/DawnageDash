/** The photos of meals that wait, by their paths. A browser gives them no place that is safe, so they are here only while the page is open. */
const waiting = new Map<string, string>();

export async function keep(uri: string, path: string): Promise<string> {
  waiting.set(path, uri);
  return uri;
}

export async function find(path: string): Promise<string | null> {
  return waiting.get(path) ?? null;
}

export async function drop(path: string): Promise<void> {
  const uri = waiting.get(path);
  if (uri) URL.revokeObjectURL(uri);   // the browser holds the picture until then
  waiting.delete(path);
}

export async function dropAll(): Promise<void> {
  await Promise.all([...waiting.keys()].map(drop));
}
