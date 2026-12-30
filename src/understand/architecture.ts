import { parse } from "@babel/parser";
import type { Node } from "@babel/types";
import { stack, type Signal } from "./technology";

const auth =
  /^(?:auth\.(?:signInWithOAuth|signInWithPassword|getSession|signInWithEmailAndPassword|signInWithPopup|signUp)|passport\.authenticate|getServerSession|signInWithEmailAndPassword|createUserWithEmailAndPassword|requireAuth|checkPermission|authorize)$/;
const route = /^\/[a-z0-9_/:{}.-]{0,120}$/i;
const named = /^(?:[A-Za-z_$][\w$]{0,62})$/;
export function architecture(file: string, text: string) {
  const lines = text.split("\n"),
    base = file.split("/").at(-1)!;
  let partial = false;
  const facts: Signal[] = [];
  function add(
    kind: Signal["kind"],
    value: string,
    line: number,
    method: Signal["method"],
    excerpt = value,
  ) {
    if (facts.length >= 250) {
      partial = true;
      return;
    }
    if (excerpt && excerpt.length <= 140 && value.length <= 150)
      facts.push({ kind, value, line, method, excerpt });
  }
  add("module", base, 1, "path");
  const js = /\.[cm]?[jt]sx?$/.test(file);
  const imports = new Map<number, string>();
  function recordImport(line: number, dep: string) {
    if (/^\.{1,2}\/[\w./-]{1,100}$/.test(dep)) add("module", dep, line, "ast");
    imports.set(line, (imports.get(line) ?? "") + "require('" + dep + "');");
  }
  const pattern: [RegExp, Signal["kind"]][] = [
    [
      /^(?:src|server|client|app|apps|backend|frontend|api|routes|components|packages|auth|features|screens)$/i,
      "module",
    ],
    [/^(?:pages?|page\.[jt]sx?)$/i, "page"],
    [/services?(?:\.|$)/i, "service"],
    [/controllers?(?:\.|$)/i, "controller"],
    [/models?(?:\.|$)/i, "model"],
    [/integrations?(?:\.|$)/i, "integration"],
    [/^(?:permissions|authorization|roles)$/i, "authorization"],
    [/\.(?:sql|prisma)$/i, "schema"],
  ];
  for (const part of file.split("/"))
    for (const [re, kind] of pattern)
      if (re.test(part)) add(kind, part, 1, "path");
  function symbol(name: string, line: number, method: Signal["method"]) {
    if (!named.test(name)) return;
    add(
      /Controller$/.test(name)
        ? "controller"
        : /Service$/.test(name)
          ? "service"
          : /Model$/.test(name)
            ? "model"
            : /^[A-Z]/.test(name) && /\.[jt]sx$/.test(file)
              ? "component"
              : "function",
      name,
      line,
      method,
    );
  }
  function call(name: string, line: number, method: Signal["method"]) {
    if (
      /\.(?:filter|test|exec|map|toLowerCase|includes|find|match|replace)$/.test(
        name,
      )
    )
      return;
    if (auth.test(name))
      add(
        /authorize|Permission/.test(name)
          ? "authorization"
          : "authentication-reference",
        name,
        line,
        method,
      );
    else if (
      /^[\w$.]{1,90}$/.test(name) &&
      /cashOnDelivery|payment|stripe|razorpay|checkout|cart|book|notif|upload|search|filter|report|analytics|profile|register|dashboard|signIn|signUp|oauth|login|sendGrid|twilio|webhook|admin/i.test(
        name,
      )
    )
      add("call", name, line, method);
  }
  if (js) {
    try {
      const root = parse(text, {
        sourceType: "unambiguous",
        attachComment: false,
        plugins: [
          "typescript",
          "decorators-legacy",
          ...(/\.(?:[jt]sx|js)$/.test(file) ? ["jsx" as const] : []),
        ],
      });
      const aliases = new Map<string, string>();
      for (const item of root.program.body)
        if (item.type === "ImportDeclaration" && item.importKind !== "type")
          for (const spec of item.specifiers)
            if (
              spec.type === "ImportSpecifier" &&
              spec.imported.type === "Identifier" &&
              spec.importKind !== "type" &&
              named.test(spec.imported.name)
            )
              aliases.set(spec.local.name, spec.imported.name);
      const pending: Node[] = [root.program];
      while (pending.length && facts.length < 250) {
        const node = pending.pop()!,
          line = node.loc!.start.line;
        if (
          node.type === "ImportDeclaration" ||
          (node.type === "ExportNamedDeclaration" && node.source)
        )
          recordImport(node.source!.loc!.start.line, node.source!.value);
        if (
          node.type === "ClassDeclaration" ||
          node.type === "FunctionDeclaration"
        ) {
          if (node.id) symbol(node.id.name, line, "ast");
        }
        if (node.type === "ClassMethod" && node.key.type === "Identifier")
          symbol(node.key.name, line, "ast");
        if (
          node.type === "VariableDeclarator" &&
          node.id.type === "Identifier" &&
          ["ArrowFunctionExpression", "FunctionExpression"].includes(
            node.init?.type || "",
          )
        )
          symbol(node.id.name, line, "ast");
        if (
          node.type === "ExportNamedDeclaration" &&
          node.declaration?.type === "FunctionDeclaration" &&
          node.declaration.id &&
          /^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)$/.test(
            node.declaration.id.name,
          ) &&
          /^route\.[jt]s$/.test(base)
        ) {
          const verb = node.declaration.id;
          add(
            "api",
            verb.name + " handler · " + base,
            verb.loc!.start.line,
            "ast",
            verb.name,
          );
        }
        if (
          node.type === "ObjectProperty" &&
          /\.config\.[cm]?[jt]s$/i.test(base) &&
          node.key.type === "Identifier" &&
          /^(?:payments?|checkout|dashboard|search|login|notifications?|registration|booking|authentication)$/i.test(
            node.key.name,
          ) &&
          node.value.type === "BooleanLiteral"
        ) {
          add(
            "configuration",
            node.key.name + " = " + node.value.value,
            node.key.loc!.start.line,
            "configuration",
            node.key.name,
          );
        }
        if (node.type === "CallExpression") {
          const name = text.slice(node.callee.start!, node.callee.end!),
            first = node.arguments[0];
          if (name === "require" && first?.type === "StringLiteral")
            recordImport(first.loc!.start.line, first.value);
          const m =
            /^(?:app|router|server|fastify)\.(get|post|put|patch|delete|options|head)$/i.exec(
              name,
            );
          if (
            m &&
            first?.type === "TemplateLiteral" &&
            first.expressions.every((e) => e.type === "Identifier")
          ) {
            const raw = text.slice(first.start! + 1, first.end! - 1);
            if (/^\/[\w/.$:{}-]{1,110}$/.test(raw))
              add(
                "api",
                m[1].toUpperCase() + " " + raw.replace(/\$\{(\w+)\}/g, ":$1"),
                first.loc!.start.line,
                "ast",
                raw,
              );
          } else if (
            m &&
            first?.type === "StringLiteral" &&
            route.test(first.value)
          )
            add(
              "api",
              m[1].toUpperCase() + " " + first.value,
              first.loc!.start.line,
              "ast",
              first.value,
            );
          else if (
            /^(?:mongoose\.)?model$/.test(name) &&
            first?.type === "StringLiteral" &&
            named.test(first.value)
          )
            add("model", first.value, first.loc!.start.line, "ast");
          else if (
            aliases.has(name) &&
            aliases.get(name) !== name &&
            /login|payment|checkout|register|signIn|dashboard|notify|cart|search/i.test(
              aliases.get(name)!,
            )
          )
            add("call", aliases.get(name)! + " via " + name, line, "ast", name);
          else call(name, line, "ast");
        }
        for (const v of Object.values(node)) {
          if (Array.isArray(v)) {
            for (const n of v)
              if (n && typeof n.type === "string" && n.loc) pending.push(n);
          } else if (v && typeof v.type === "string" && v.loc) pending.push(v);
        }
      }
      if (pending.length) partial = true;
    } catch {
      partial = true;
    }
  }
  try {
    const source = js ? lines.map((_, i) => imports.get(i + 1) ?? "") : lines;
    facts.push(
      ...stack(file, source).filter(
        (f) => f.method === "path" || lines[f.line - 1]?.includes(f.excerpt),
      ),
    );
  } catch {
    partial = true;
  }
  for (const [i, line] of lines.entries()) {
    if (facts.length >= 250) {
      partial = true;
      break;
    }
    const todo =
      /\b(?:TODO|FIXME|placeholder|not implemented|coming soon)\b/i.exec(line);
    if (todo) add("placeholder", todo[0], i + 1, "source");
    if (
      js ||
      /^\s*(?:#|\/\/|\*|--)/.test(line) ||
      !/\.(?:py|php|java|dart|vue|svelte|prisma|sql)$/.test(file)
    )
      continue;
    const flask =
      /^\s*@(?:app|bp|blueprint)\.route\(\s*['"](\/[\w/:{}.-]{0,120})['"](.*)\)/.exec(
        line,
      );
    if (flask && file.endsWith(".py")) {
      const methods = /methods\s*=\s*\[([^\]]+)\]/.exec(flask[2]);
      for (const verb of methods
        ? [
            ...methods[1].matchAll(
              /['"](GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)['"]/gi,
            ),
          ].map((m) => m[1].toUpperCase())
        : /methods\s*=/.test(flask[2])
          ? []
          : ["GET"]) {
        add("api", verb + " " + flask[1], i + 1, "source", flask[1]);
      }
    }
    const api =
      /^\s*(?:@(?:app|router)\.|Route::|@)(get|post|put|delete|patch)(?:Mapping)?\(\s*['"](\/[\w/:{}.-]{0,120})['"]/i.exec(
        line,
      );
    if (api)
      add("api", api[1].toUpperCase() + " " + api[2], i + 1, "source", api[2]);
    const model =
      /^\s*(?:model\s+|create\s+table\s+(?:if not exists\s+)?|class\s+(?=\w+\((?:models\.Model|Base)))[\x60"]?(\w+)/i.exec(
        line,
      );
    if (model) add("model", model[1], i + 1, "source");
    else {
      const fn = /^\s*(?:async\s+)?(?:def|function|class)\s+(\w+)/.exec(line);
      if (fn) symbol(fn[1], i + 1, "source");
    }
    for (const m of line.matchAll(/\b([\w.]{1,90})\(/g))
      call(m[1], i + 1, "source");
  }
  return { facts, partial };
}
