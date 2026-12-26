/** Who the owner of a local server does not let in: their name, and any browser or computer address marks known of them. */
export class Bans {
  private readonly all = new Map<string, { name: string; marks: Set<string> }>();

  get size() { return this.all.size; }
  bar(name: string, marks: readonly string[] = []) {
    const shown = name.trim();
    if (!shown) return;
    const key = shown.toLowerCase(), had = this.all.get(key) ?? { name: shown, marks: new Set<string>() };
    had.name = shown;
    for (const m of marks) if (m) had.marks.add(m);
    this.all.set(key, had);
  }
  pardon(name: string): boolean { return this.all.delete(name.trim().toLowerCase()); }
  has(marks: readonly string[], name = ''): boolean {
    const key = name.trim().toLowerCase();
    if (key && this.all.has(key)) return true;
    for (const b of this.all.values()) if (marks.some((m) => m !== '' && b.marks.has(m))) return true;
    return false;
  }
  list(): string[] { return [...this.all.values()].map((b) => b.name).sort((a, b) => a.localeCompare(b)); }
  save(): [string, string[]][] { return [...this.all.values()].map((b) => [b.name, [...b.marks]]); }
  restore(saved: unknown) {
    this.all.clear();
    if (!Array.isArray(saved)) return;
    for (const row of saved) {
      if (!Array.isArray(row) || typeof row[0] !== 'string' || !Array.isArray(row[1])) continue;
      this.bar(row[0], row[1].filter((m): m is string => typeof m === 'string' && m.length > 0 && m.length <= 128));
    }
  }
}
