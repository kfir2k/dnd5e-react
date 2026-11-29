import { CLASSES } from '../data/classes-races';
import { FEATURE_LIB } from '../data/libraries';
// Subclass features live in the same FEATURE_LIB, grouped as "Class — Subclass". Pulling the
// suggestion list for the Build tab's datalist straight from those group names keeps everything
// in one place — add a new subclass group up there and it shows up here automatically.
export function subclassNamesForClass(classId: string) {
  const cname = CLASSES[classId] && CLASSES[classId].name;
  if (!cname) return [];
  const prefix = cname + ' — ';
  return [...new Set(FEATURE_LIB.filter(e => e.g.startsWith(prefix)).map(e => e.g.slice(prefix.length)))];
}
