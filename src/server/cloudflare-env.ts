import { SCHEMA_STATEMENTS } from "./schema-sql";

interface SqliteStatement {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
  run(...params: unknown[]): { changes: number | bigint };
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
}

interface NodeSqliteModule {
  DatabaseSync: new (path: string) => SqliteDatabase;
}

interface NodeFsModule {
  existsSync(path: string): boolean;
  mkdirSync(path: string, options?: { recursive?: boolean }): void;
  readFileSync(path: string, encoding: "utf8"): string;
  readFileSync(path: string): Uint8Array;
  writeFileSync(path: string, data: string | Uint8Array): void;
}

interface NodePathModule {
  sep: string;
  dirname(p: string): string;
  join(...paths: string[]): string;
  resolve(...paths: string[]): string;
}

function getBuiltin<T>(id: string): T {
  const proc = process as unknown as {
    getBuiltinModule?: (name: string) => T | undefined;
  };
  const mod = proc.getBuiltinModule?.(id);
  if (!mod) {
    throw new Error(`Node builtin module "${id}" is unavailable in this runtime.`);
  }
  return mod;
}

function readSetting(key: string): string {
  return process.env[key] || "";
}

/* -------------------------------------------------------------------------- */
/*  Database Adapters (D1 HTTP API, Turso / libSQL HTTP API, Node SQLite)      */
/* -------------------------------------------------------------------------- */

function createD1HttpDatabase(
  accountId: string,
  databaseId: string,
  apiToken: string,
): D1Database {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;

  async function query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[],
  ): Promise<D1Result<T>> {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sql, params }),
      signal: AbortSignal.timeout(15000),
    });
    const json = (await res.json()) as {
      success: boolean;
      errors?: { message: string }[];
      result?: {
        results?: T[];
        success?: boolean;
        meta?: { changes?: number; [key: string]: unknown };
      }[];
    };
    if (!res.ok || !json.success || !json.result?.[0]) {
      const msg =
        json.errors?.map((e) => e.message).join("; ") ||
        `Cloudflare D1 HTTP error (${res.status})`;
      throw new Error(msg);
    }
    const item = json.result[0];
    return {
      results: (item.results || []) as T[],
      success: item.success !== false,
      meta: { changes: Number(item.meta?.changes ?? 0), ...(item.meta || {}) },
    };
  }

  class HttpStatement implements D1PreparedStatement {
    constructor(
      private readonly sql: string,
      private readonly values: unknown[] = [],
    ) {}

    bind(...values: unknown[]): D1PreparedStatement {
      return new HttpStatement(this.sql, values);
    }

    async first<T = Record<string, unknown>>(
      column?: string,
    ): Promise<T | null> {
      const r = await query<Record<string, unknown>>(this.sql, this.values);
      const row = r.results[0];
      if (!row) return null;
      if (column) return (row[column] as T) ?? null;
      return row as T;
    }

    async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      return query<T>(this.sql, this.values);
    }

    async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      return query<T>(this.sql, this.values);
    }
  }

  let schemaReady: Promise<void> | null = null;
  const ensureSchema = () => {
    if (!schemaReady) {
      schemaReady = (async () => {
        for (const stmt of SCHEMA_STATEMENTS) {
          await query(stmt, []);
        }
      })().catch((err) => {
        schemaReady = null;
        throw err;
      });
    }
    return schemaReady;
  };

  return {
    prepare(sql: string) {
      return new HttpStatement(sql);
    },
    async batch<T = Record<string, unknown>>(
      statements: D1PreparedStatement[],
    ): Promise<D1Result<T>[]> {
      await ensureSchema();
      const results: D1Result<T>[] = [];
      for (const s of statements) {
        results.push(await s.run<T>());
      }
      return results;
    },
    async exec(sql: string) {
      await ensureSchema();
      return query(sql, []);
    },
  };
}

type LibsqlArg =
  | { type: "null" }
  | { type: "integer"; value: string }
  | { type: "float"; value: number }
  | { type: "text"; value: string }
  | { type: "blob"; base64: string };

function toLibsqlArg(v: unknown): LibsqlArg {
  if (v === null || v === undefined) return { type: "null" };
  if (typeof v === "number") {
    if (Number.isInteger(v)) return { type: "integer", value: String(v) };
    return { type: "float", value: v };
  }
  if (typeof v === "boolean") return { type: "integer", value: v ? "1" : "0" };
  if (v instanceof Uint8Array) {
    let bin = "";
    for (const byte of v) bin += String.fromCharCode(byte);
    return { type: "blob", base64: btoa(bin) };
  }
  return { type: "text", value: String(v) };
}

function fromLibsqlVal(cell: { type: string; value?: string | number | null }) {
  if (cell.type === "null" || cell.value === undefined) return null;
  if (cell.type === "integer") return Number(cell.value);
  if (cell.type === "float") return Number(cell.value);
  return cell.value;
}

function createLibsqlDatabase(rawUrl: string, authToken: string): D1Database {
  const baseUrl = rawUrl
    .replace(/^libsql:\/\//i, "https://")
    .replace(/\/+$/, "");
  const endpoint = `${baseUrl}/v2/pipeline`;

  interface HranaExecuteResult {
    cols: { name: string }[];
    rows: { type: string; value?: string | number | null }[][];
    affected_row_count: number;
  }

  async function pipeline(
    stmts: { sql: string; args: unknown[] }[],
  ): Promise<D1Result<Record<string, unknown>>[]> {
    const requests = [
      ...stmts.map((s) => ({
        type: "execute",
        stmt: { sql: s.sql, args: s.args.map(toLibsqlArg) },
      })),
      { type: "close" },
    ];
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({ requests }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`libSQL HTTP error (${res.status})`);
    }
    const payload = (await res.json()) as {
      results: {
        type: "ok" | "error";
        error?: { message: string };
        response?: { result: HranaExecuteResult };
      }[];
    };
    const out: D1Result<Record<string, unknown>>[] = [];
    for (let i = 0; i < stmts.length; i++) {
      const item = payload.results[i];
      if (!item || item.type === "error") {
        throw new Error(item?.error?.message || "libSQL statement failed");
      }
      const r = item.response!.result;
      const cols = r.cols.map((c) => c.name);
      const rows = r.rows.map((row) => {
        const obj: Record<string, unknown> = {};
        cols.forEach((col, idx) => {
          obj[col] = fromLibsqlVal(row[idx]);
        });
        return obj;
      });
      out.push({
        results: rows,
        success: true,
        meta: { changes: Number(r.affected_row_count ?? 0) },
      });
    }
    return out;
  }

  let schemaReady: Promise<void> | null = null;
  const ensureSchema = () => {
    if (!schemaReady) {
      schemaReady = pipeline(
        SCHEMA_STATEMENTS.map((sql) => ({ sql, args: [] })),
      )
        .then(() => undefined)
        .catch((err) => {
          schemaReady = null;
          throw err;
        });
    }
    return schemaReady;
  };

  class LibsqlStatement implements D1PreparedStatement {
    constructor(
      public readonly sql: string,
      public readonly values: unknown[] = [],
    ) {}

    bind(...values: unknown[]): D1PreparedStatement {
      return new LibsqlStatement(this.sql, values);
    }

    async first<T = Record<string, unknown>>(
      column?: string,
    ): Promise<T | null> {
      await ensureSchema();
      const [r] = await pipeline([{ sql: this.sql, args: this.values }]);
      const row = r.results[0];
      if (!row) return null;
      if (column) return (row[column] as T) ?? null;
      return row as T;
    }

    async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      await ensureSchema();
      const [r] = await pipeline([{ sql: this.sql, args: this.values }]);
      return r as D1Result<T>;
    }

    async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      return this.all<T>();
    }
  }

  return {
    prepare(sql: string) {
      return new LibsqlStatement(sql);
    },
    async batch<T = Record<string, unknown>>(
      statements: D1PreparedStatement[],
    ): Promise<D1Result<T>[]> {
      await ensureSchema();
      const stmts = statements.map((s) => {
        const ls = s as LibsqlStatement;
        return { sql: ls.sql, args: ls.values };
      });
      return (await pipeline(stmts)) as D1Result<T>[];
    },
    async exec(sql: string) {
      await ensureSchema();
      return pipeline([{ sql, args: [] }]);
    },
  };
}

let cachedSqliteDb: D1Database | null = null;

function createNodeSqliteDatabase(): D1Database {
  if (cachedSqliteDb) return cachedSqliteDb;

  const sqlite = getBuiltin<NodeSqliteModule>("node:sqlite");
  const fs = getBuiltin<NodeFsModule>("node:fs");
  const path = getBuiltin<NodePathModule>("node:path");

  const dbPath =
    readSetting("DATABASE_PATH") ||
    (process.env.VERCEL
      ? "/tmp/yatra.sqlite"
      : path.join(process.cwd(), ".wrangler", "vercel-local.sqlite"));

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new sqlite.DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA journal_mode = WAL");
  for (const stmt of SCHEMA_STATEMENTS) {
    db.exec(stmt);
  }

  class NodeSqliteStatement implements D1PreparedStatement {
    constructor(
      public readonly sql: string,
      public readonly values: unknown[] = [],
    ) {}

    bind(...values: unknown[]): D1PreparedStatement {
      return new NodeSqliteStatement(this.sql, values);
    }

    async first<T = Record<string, unknown>>(
      column?: string,
    ): Promise<T | null> {
      const row = db.prepare(this.sql).get(...this.values);
      if (!row) return null;
      if (column) return (row[column] as T) ?? null;
      return row as T;
    }

    async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      const results = db.prepare(this.sql).all(...this.values) as T[];
      const changesRow = db.prepare("SELECT changes() AS n").get();
      return {
        success: true,
        results,
        meta: { changes: Number(changesRow?.n ?? 0) },
      };
    }

    async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
      const result = db.prepare(this.sql).run(...this.values);
      return {
        success: true,
        results: [],
        meta: { changes: Number(result.changes) },
      };
    }
  }

  cachedSqliteDb = {
    prepare(sql: string) {
      return new NodeSqliteStatement(sql);
    },
    async batch<T = Record<string, unknown>>(
      statements: D1PreparedStatement[],
    ): Promise<D1Result<T>[]> {
      db.exec("BEGIN IMMEDIATE");
      try {
        const results: D1Result<T>[] = [];
        for (const statement of statements) {
          results.push(await statement.run<T>());
        }
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    async exec(sql: string) {
      db.exec(sql);
    },
  };
  return cachedSqliteDb;
}

let cachedRemoteDb: D1Database | null = null;
let cachedRemoteKey = "";

function getDatabase(): D1Database {
  const cfAccount = readSetting("CLOUDFLARE_ACCOUNT_ID");
  const cfDbId = readSetting("CLOUDFLARE_D1_DATABASE_ID");
  const cfToken = readSetting("CLOUDFLARE_API_TOKEN");
  if (cfAccount && cfDbId && cfToken) {
    const key = `d1:${cfAccount}:${cfDbId}`;
    if (!cachedRemoteDb || cachedRemoteKey !== key) {
      cachedRemoteDb = createD1HttpDatabase(cfAccount, cfDbId, cfToken);
      cachedRemoteKey = key;
    }
    return cachedRemoteDb;
  }

  const libsqlUrl =
    readSetting("TURSO_DATABASE_URL") || readSetting("LIBSQL_URL");
  if (libsqlUrl) {
    const libsqlToken =
      readSetting("TURSO_AUTH_TOKEN") || readSetting("LIBSQL_AUTH_TOKEN");
    const key = `libsql:${libsqlUrl}`;
    if (!cachedRemoteDb || cachedRemoteKey !== key) {
      cachedRemoteDb = createLibsqlDatabase(libsqlUrl, libsqlToken);
      cachedRemoteKey = key;
    }
    return cachedRemoteDb;
  }

  return createNodeSqliteDatabase();
}

/* -------------------------------------------------------------------------- */
/*  Object Storage Adapters (Cloudflare R2 S3-compatible API & Local Files)   */
/* -------------------------------------------------------------------------- */

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes =
    typeof data === "string" ? new TextEncoder().encode(data) : data;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return toHex(await crypto.subtle.digest("SHA-256", copy));
}

async function hmacSha256(
  keyBytes: Uint8Array,
  message: string,
): Promise<Uint8Array> {
  const keyCopy = new Uint8Array(keyBytes.byteLength);
  keyCopy.set(keyBytes);
  const key = await crypto.subtle.importKey(
    "raw",
    keyCopy,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message),
  );
  return new Uint8Array(sig);
}

function createR2S3Bucket(
  endpoint: string,
  bucketName: string,
  accessKeyId: string,
  secretAccessKey: string,
): R2BucketLike {
  const base = endpoint.replace(/\/+$/, "");

  async function signedFetch(
    method: "GET" | "PUT",
    objectKey: string,
    body?: Uint8Array,
    contentType?: string,
  ): Promise<Response> {
    const encodedKey = objectKey
      .split("/")
      .map((s) => encodeURIComponent(s))
      .join("/");
    const url = new URL(`${base}/${encodeURIComponent(bucketName)}/${encodedKey}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";

    const payloadHash = await sha256Hex(body ?? new Uint8Array(0));
    const headers: Record<string, string> = {
      host: url.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    };
    if (contentType) headers["content-type"] = contentType;

    const sortedKeys = Object.keys(headers).sort();
    const canonicalHeaders = sortedKeys
      .map((k) => `${k}:${headers[k].trim()}\n`)
      .join("");
    const signedHeaders = sortedKeys.join(";");
    const canonicalRequest = [
      method,
      url.pathname,
      url.search ? url.search.slice(1) : "",
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join("\n");

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join("\n");

    const kDate = await hmacSha256(
      new TextEncoder().encode("AWS4" + secretAccessKey),
      dateStamp,
    );
    const kRegion = await hmacSha256(kDate, region);
    const kService = await hmacSha256(kRegion, service);
    const kSigning = await hmacSha256(kService, "aws4_request");
    const signature = toHex(await hmacSha256(kSigning, stringToSign));

    const fetchHeaders: Record<string, string> = {
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
    if (contentType) fetchHeaders["Content-Type"] = contentType;

    let fetchBody: BodyInit | undefined;
    if (body) {
      const copy = new Uint8Array(body.byteLength);
      copy.set(body);
      fetchBody = copy;
    }

    return fetch(url.toString(), {
      method,
      headers: fetchHeaders,
      body: fetchBody,
      signal: AbortSignal.timeout(20000),
    });
  }

  return {
    async get(key: string) {
      const res = await signedFetch("GET", key);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`R2 GET failed (${res.status})`);
      return {
        body: res.body as ReadableStream,
        httpMetadata: {
          contentType:
            res.headers.get("content-type") || "application/octet-stream",
        },
      };
    },
    async put(key: string, value: ArrayBuffer | Uint8Array, options) {
      const bytes =
        value instanceof Uint8Array ? value : new Uint8Array(value);
      const res = await signedFetch(
        "PUT",
        key,
        bytes,
        options?.httpMetadata?.contentType,
      );
      if (!res.ok) throw new Error(`R2 PUT failed (${res.status})`);
    },
  };
}

function createLocalFsBucket(): R2BucketLike {
  const fs = getBuiltin<NodeFsModule>("node:fs");
  const path = getBuiltin<NodePathModule>("node:path");
  const rootDir = path.resolve(
    readSetting("UPLOADS_DIR") ||
      (process.env.VERCEL ? "/tmp/yatra-uploads" : ".wrangler/uploads"),
  );

  function safePath(key: string): string {
    const clean = key.replace(/:/g, "_").replace(/\.\./g, "");
    const target = path.resolve(rootDir, clean);
    if (!target.startsWith(rootDir + path.sep) && target !== rootDir) {
      throw new Error("Invalid storage key.");
    }
    return target;
  }

  return {
    async get(key: string) {
      const filePath = safePath(key);
      if (!fs.existsSync(filePath)) return null;
      const bytes = fs.readFileSync(filePath);
      const metaPath = filePath + ".meta.json";
      let contentType = "application/octet-stream";
      if (fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
            contentType?: string;
          };
          if (meta.contentType) contentType = meta.contentType;
        } catch {}
      }
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        },
      });
      return { body: stream, httpMetadata: { contentType } };
    },
    async put(key: string, value: ArrayBuffer | Uint8Array, options) {
      const filePath = safePath(key);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const bytes =
        value instanceof Uint8Array ? value : new Uint8Array(value);
      fs.writeFileSync(filePath, bytes);
      fs.writeFileSync(
        filePath + ".meta.json",
        JSON.stringify({
          contentType:
            options?.httpMetadata?.contentType || "application/octet-stream",
        }),
      );
    },
  };
}

function getBucket(): R2BucketLike {
  const accessKeyId = readSetting("R2_ACCESS_KEY_ID");
  const secretAccessKey = readSetting("R2_SECRET_ACCESS_KEY");
  const bucketName = readSetting("R2_BUCKET_NAME");
  const accountId = readSetting("CLOUDFLARE_ACCOUNT_ID");
  const endpoint =
    readSetting("R2_ENDPOINT") ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");

  if (endpoint && bucketName && accessKeyId && secretAccessKey) {
    return createR2S3Bucket(endpoint, bucketName, accessKeyId, secretAccessKey);
  }
  return createLocalFsBucket();
}

export function getRuntimeBackendDetails() {
  if (readSetting("CLOUDFLARE_ACCOUNT_ID") && readSetting("CLOUDFLARE_D1_DATABASE_ID") && readSetting("CLOUDFLARE_API_TOKEN")) {
    return {
      database: "Cloudflare D1 HTTP API",
      persistent: true,
    };
  }
  if (readSetting("TURSO_DATABASE_URL") || readSetting("LIBSQL_URL")) {
    return {
      database: "Turso / libSQL HTTP",
      persistent: true,
    };
  }
  return {
    database: process.env.VERCEL
      ? "Node SQLite (/tmp - ephemeral on serverless)"
      : "Local Node SQLite",
    persistent: !process.env.VERCEL,
  };
}

export const env: {
  DB: D1Database;
  BUCKET: R2BucketLike;
  [key: string]: unknown;
} = new Proxy(
  {} as { DB: D1Database; BUCKET: R2BucketLike; [key: string]: unknown },
  {
    get(_target, prop) {
      if (prop === "DB") return getDatabase();
      if (prop === "BUCKET") return getBucket();
      if (typeof prop === "string") return process.env[prop];
      return undefined;
    },
  },
);
