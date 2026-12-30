import type { Bundle, FhirResource, OperationOutcome } from 'fhir/r4';

export type ResourceOf<T extends FhirResource['resourceType']> = Extract<FhirResource, { resourceType: T }>;

export class FhirError extends Error {
  constructor(message: string, readonly status: number, readonly outcome?: OperationOutcome) {
    super(message);
    this.name = 'FhirError';
  }

  /** Someone else changed the record first. HAPI answers 409 where the standard says 412. */
  get isConflict() {
    return this.status === 409 || this.status === 412;
  }
}

/** Ids come from page addresses, so check them before they become part of a request path. */
export function isFhirId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9\-.]{1,64}$/.test(value) && !/^\.+$/.test(value);
}

/** In a search value, commas, pipes and dollar signs have a meaning, so text typed by a person is escaped. */
export function escapeSearch(value: string) {
  return value.replace(/[\\,$|]/g, '\\$&');
}

export type FhirClient = ReturnType<typeof createFhirClient>;

export function createFhirClient(baseUrl: string, fetchImpl: typeof fetch = fetch) {
  const base = baseUrl.replace(/\/+$/, '');

  async function send<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          Accept: 'application/fhir+json',
          // HAPI reuses recent search results unless told not to, which hides new records
          'Cache-Control': 'no-cache',
          ...(body ? { 'Content-Type': 'application/fhir+json' } : {}),
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new FhirError('The records server could not be reached.', 0);
    }

    const text = await response.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      throw new FhirError('The records server sent an unreadable answer.', response.status);
    }
    if (!response.ok) {
      const outcome = json as OperationOutcome | undefined;
      const detail = outcome?.issue?.[0]?.diagnostics ?? outcome?.issue?.[0]?.details?.text;
      throw new FhirError(detail ?? `The records server answered ${response.status}.`, response.status, outcome);
    }
    return json as T;
  }

  function checkId(id: string) {
    if (!isFhirId(id)) throw new FhirError('Not found.', 404);
    return id;
  }

  return {
    async read<T extends FhirResource['resourceType']>(type: T, id: string) {
      return send<ResourceOf<T>>('GET', `/${type}/${checkId(id)}`);
    },

    /** Follows "next" links, so a long list is never silently cut short. */
    async search<T extends FhirResource['resourceType']>(type: T, params: Record<string, string>) {
      const found: ResourceOf<T>[] = [];
      let path: string | undefined = `/${type}?${new URLSearchParams({ _count: '100', ...params })}`;
      for (let page = 0; path; page++) {
        if (page === 50) throw new FhirError('Too many records matched. Narrow the search.', 400);
        const bundle: Bundle = await send<Bundle>('GET', path);
        for (const entry of bundle.entry ?? []) {
          if (entry.resource?.resourceType === type) found.push(entry.resource as ResourceOf<T>);
        }
        const next = bundle.link?.find((link) => link.relation === 'next')?.url;
        // Keep our own address: the server may describe itself by another name
        path = next && next.slice(next.search(/(\/[A-Z][A-Za-z]+)?\?/));
      }
      return found;
    },

    create<T extends FhirResource>(resource: T) {
      return send<T>('POST', `/${resource.resourceType}`, resource, { Prefer: 'return=representation' });
    },

    /** Fails with isConflict if someone else changed the record since it was read. */
    async update<T extends FhirResource>(resource: T) {
      const version = resource.meta?.versionId;
      return send<T>('PUT', `/${resource.resourceType}/${checkId(resource.id ?? '')}`, resource, {
        Prefer: 'return=representation',
        ...(version ? { 'If-Match': `W/"${version}"` } : {}),
      });
    },

    transaction(bundle: Bundle) {
      return send<Bundle>('POST', '', bundle);
    },

    validate(resource: FhirResource) {
      return send<OperationOutcome>('POST', `/${resource.resourceType}/$validate`, resource);
    },
  };
}
