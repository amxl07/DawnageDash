// Which published plan a coach's changes started from, so that they never replace a newer one without a word (T12-21). Pure, so it can be tested.

/** When that plan was published. null: the client had none. undefined: nobody knows, because the changes were kept before this was stored. */
export type Base = string | null | undefined;

export const samePublish = (a: Base, b: Base) => a === b || (!!a && !!b && Date.parse(a) === Date.parse(b));

/** True when the plan that is published now isn't the one the changes started from, or may not be. */
export const newerThan = (base: Base, publishedAt: string | null): boolean => publishedAt !== null && !samePublish(base, publishedAt);

/** The last publish from the editor in this tab, for each client: what it replaced and when it was published. */
const own = new Map<string, { from: Base; to: string }>();
export const publishedOver = (clientId: string, from: Base, to: string): void => { own.set(clientId, { from, to }); };

/** The coach's own publish isn't news: changes that started from what it replaced go on from the plan it made. */
export function movedOn(clientId: string, base: Base): Base {
  const last = own.get(clientId);
  return last && samePublish(last.from, base) ? last.to : base;
}
