import type { User } from 'firebase/auth';

export async function catalogRequest<T>(
  path: string,
  user?: User,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<T> {
  const headers = new Headers();
  if (user) headers.set('Authorization', `Bearer ${await user.getIdToken()}`);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api/catalog/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The catalog request failed.');
  return data;
}

export async function catalogPages<T>(path: string, user?: User): Promise<T[]> {
  const entries: T[] = [];
  let next: string | undefined;
  do {
    const page = await catalogRequest<{ entries: T[]; next?: string }>(
      next ? `${path}?cursor=${encodeURIComponent(next)}` : path,
      user,
    );
    entries.push(...page.entries);
    next = page.next;
  } while (next);
  return entries;
}
