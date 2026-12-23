export function changedPaths(before: unknown, after: unknown, limit = 100): string[] {
  const paths: string[] = [];
  function visit(a: unknown, b: unknown, path: string, depth: number) {
    if (paths.length >= limit || Object.is(a, b)) return;
    if (depth < 12 && a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
      const left = a as Record<string, unknown>;
      const right = b as Record<string, unknown>;
      for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) {
        visit(left[key], right[key], path ? path + "." + key : key, depth + 1);
        if (paths.length >= limit) break;
      }
    } else paths.push(path || "content");
  }
  visit(before, after, "", 0);
  return paths;
}

export function valueAtPath(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) =>
    current && typeof current === "object" ? (current as Record<string, unknown>)[key] : undefined, value);
}
