const packages: Record<string, string> = {
  "@prisma/client": "Prisma",
  prisma: "Prisma",
  sqlalchemy: "SQLAlchemy",
  "drizzle-orm": "Drizzle",
  redis: "Redis",
  react: "React",
  "react-native": "React Native",
  next: "Next.js",
  vue: "Vue",
  "@angular/core": "Angular",
  svelte: "Svelte",
  express: "Express",
  fastify: "Fastify",
  "@nestjs/core": "NestJS",
  "@nestjs/common": "NestJS",
  vite: "Vite",
  typescript: "TypeScript",
  "@supabase/supabase-js": "Supabase",
  supabase: "Supabase",
  "next-auth": "Auth.js",
  passport: "Passport",
  django: "Django",
  flask: "Flask",
  fastapi: "FastAPI",
  "spring-boot": "Spring Boot",
  "org.springframework.boot": "Spring Boot",
  "laravel/framework": "Laravel",
  "illuminate\\": "Laravel",
  flutter: "Flutter",
  postgres: "PostgreSQL",
  pg: "PostgreSQL",
  psycopg: "PostgreSQL",
  psycopg2: "PostgreSQL",
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  mysql2: "MySQL",
  mongodb: "MongoDB",
  mongoose: "MongoDB",
  pymongo: "MongoDB",
  "sqlite-jdbc": "SQLite",
  sqlite: "SQLite",
  sqlite3: "SQLite",
  "better-sqlite3": "SQLite",
  firebase: "Firebase",
  "firebase-admin": "Firebase",
  firebase_core: "Firebase",
  stripe: "Stripe",
  razorpay: "Razorpay",
  "google-auth-library": "Google Auth",
  "passport-google-oauth20": "Google OAuth",
  node: "Node.js",
};
export type Signal = {
  kind:
    | "stack"
    | "constraint"
    | "configuration"
    | "package"
    | "module"
    | "component"
    | "page"
    | "service"
    | "controller"
    | "model"
    | "schema"
    | "api"
    | "authentication-reference"
    | "authorization"
    | "function"
    | "integration"
    | "call"
    | "placeholder";
  value: string;
  line: number;
  excerpt: string;
  method: "manifest" | "lock" | "configuration" | "source" | "path" | "ast";
};
export function stack(file: string, lines: string[]) {
  const results: Signal[] = [];
  const base = file.split("/").at(-1)!;
  const lock = /lock/.test(base) && !/\.[jt]sx?$/.test(base);
  const manifest =
    /^(?:package\.json|composer\.json|requirements\.txt|pyproject\.toml|pom\.xml|build\.gradle|pubspec\.yaml)$/.test(
      base,
    );
  const seen = new Set<string>();
  function add(
    value: string,
    excerpt: string,
    line: number,
    method: Signal["method"],
    kind: Signal["kind"] = "stack",
  ) {
    if (seen.has(kind + value + method) || !excerpt) return;
    seen.add(kind + value + method);
    results.push({ kind, value, excerpt, line, method });
  }
  const runtime = /\.py$/.test(file)
    ? "Python"
    : /\.java$/.test(file)
      ? "Java"
      : /\.php$/.test(file)
        ? "PHP"
        : "";
  if (runtime) add(runtime, base, 1, "path");
  if (/^(?:Dockerfile|(?:docker-)?compose\.ya?ml)$/.test(base)) {
    const ix = lines.findIndex((l) =>
      base === "Dockerfile"
        ? /^\s*FROM\s+/i.test(l)
        : /^\s*services\s*:/.test(l),
    );
    if (ix >= 0)
      add("Docker", lines[ix].trim().split(/\s+/)[0], ix + 1, "configuration");
  }
  if (
    /^(?:vercel\.json|netlify\.toml|Dockerfile|.*\.config\.[cm]?[jt]s|.*compose\.ya?ml)$/.test(
      base,
    )
  )
    add(base, base, 1, "path", "configuration");
  if (base === "package.json" || base === "composer.json") {
    const pkg = JSON.parse(lines.join("\n"));
    add(base, base, 1, "path", "package");
    for (const group of [
      pkg.dependencies,
      pkg.devDependencies,
      pkg.peerDependencies,
      pkg.require,
      pkg["require-dev"],
    ]) {
      for (const dep of Object.keys(group ?? {})) {
        if (!Object.hasOwn(packages, dep)) continue;
        const index = lines.findIndex((l) => l.includes('"' + dep + '"'));
        if (index >= 0)
          add(packages[dep], '"' + dep + '"', index + 1, "manifest");
      }
    }
    if (
      typeof pkg.engines?.node === "string" &&
      /^[\d .x<>=~^|*-]{1,40}$/.test(pkg.engines.node)
    ) {
      const index = lines.findIndex((l) =>
        l.includes('"' + pkg.engines.node + '"'),
      );
      if (index >= 0)
        add(
          "Node.js " + pkg.engines.node,
          pkg.engines.node,
          index + 1,
          "manifest",
          "constraint",
        );
    }
    return results;
  }
  for (const [i, line] of lines.entries()) {
    if (/^\s*(?:#|\/\/|\*)/.test(line)) continue;
    const method = lock
      ? "lock"
      : manifest
        ? "manifest"
        : /compose\.ya?ml$|Dockerfile$|\.prisma$/.test(file)
          ? "configuration"
          : "source";
    const refs =
      method === "source"
        ? [
            ...line.matchAll(
              /(?:^\s*(?:from|import|use)\s+["']?|(?:\bfrom\s+|\brequire\s*\(\s*)["'])(?:package:)?([@\w./:\\-]+)/g,
            ),
          ].map((m) => m[1])
        : (line.match(/[@\w./:\\-]+/g) ?? []);
    for (let ref of refs) {
      ref = ref.replace(/^node_modules\//, "").replace(/:$/, "");
      const key = ref.toLowerCase();
      if (key === "node:sqlite") add("SQLite", ref, i + 1, method);
      let dep = key.split(/[/:]/)[0];
      if (key.startsWith("@"))
        dep = key
          .split("/")
          .slice(0, 2)
          .join("/")
          .split("@", 3)
          .slice(0, 2)
          .join("@");
      if (key.startsWith("org.springframework.boot"))
        dep = "org.springframework.boot";
      else if (key.startsWith("illuminate\\")) dep = "illuminate\\";
      else if (key.startsWith("spring-boot-")) dep = "spring-boot";
      else if (key === "laravel/framework") dep = key;
      else if (!key.startsWith("@")) dep = dep.split(/[.@]/)[0];
      if (
        (Object.hasOwn(packages, dep) && dep !== "node") ||
        key.startsWith("node:")
      )
        add(packages[dep], ref.slice(0, dep.length), i + 1, method);
    }
    if (/^\s*(?:import|from)\s+.+\s+["']node:/.test(line))
      add("Node.js", "node:", i + 1, "source");
  }
  return results;
}
