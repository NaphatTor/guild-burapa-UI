export function prepareExport(starterMembers, starterFlowers, snapshots = [], now = new Date().toISOString()) {
  const members = [], memberSeeds = [], flowers = [...starterFlowers], warnings = [];
  const present = new Set();
  function add(record, pointer) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error(`INVALID_MEMBER:${pointer}`);
    if (Object.keys(record).some((key) => !['id', 'gameName', 'nickname', 'active', 'seeds'].includes(key))) throw new Error(`UNKNOWN_MEMBER_FIELDS:${pointer}`);
    members.push({ legacyId: record.id, gameName: record.gameName, nickname: record.nickname, active: record.active });
    memberSeeds.push({ gameName: record.gameName, flowerNames: record.seeds });
    if (typeof record.gameName === 'string') present.add(record.gameName.normalize('NFC').trim());
  }
  for (const [index, snapshot] of snapshots.entries()) {
    if (snapshot?.schemaVersion !== 1 || snapshot.kind !== 'legacyStorageSnapshot' || !snapshot.storage
      || Object.keys(snapshot.storage).some((key) => !['guild-seed-v4-members', 'guild-seed-v4-extra-flowers'].includes(key))) throw new Error(`INVALID_SNAPSHOT:file#${index + 1}`);
    for (const [key, target] of [['guild-seed-v4-members', 'members'], ['guild-seed-v4-extra-flowers', 'flowers']]) {
      const raw = snapshot.storage[key];
      if (raw === null) { warnings.push(`MISSING_${target.toUpperCase()}:file#${index + 1}`); continue; }
      if (typeof raw !== 'string') throw new Error(`INVALID_RAW_STORAGE:file#${index + 1}/${target}`);
      let value;
      try {
        value = JSON.parse(raw);
      } catch (error) {
        console.error('Migration snapshot JSON could not be parsed', error instanceof Error ? error.name : typeof error);
        throw new Error(`MALFORMED_JSON:file#${index + 1}/${target}`);
      }
      if (!Array.isArray(value)) throw new Error(`EXPECTED_ARRAY:file#${index + 1}/${target}`);
      if (target === 'members') value.forEach((record, row) => add(record, `file#${index + 1}/members/${row}`));
      else flowers.push(...value);
    }
  }
  // Saved records take precedence for the same exact game name. Never restore deleted starter seeds over a saved set.
  for (const [index, record] of starterMembers.entries()) {
    if (!present.has(record.gameName.normalize('NFC').trim())) {
      add(record, `starter/${index}`);
      if (snapshots.length) warnings.push(`STARTER_FALLBACK:starter/${index}`);
    }
  }
  return { schemaVersion: 1, exportedAt: now, sources: { starter: true, browserSnapshots: snapshots.length },
    members, flowers, memberSeeds, warnings };
}
