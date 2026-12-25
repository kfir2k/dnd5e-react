/** What the rules library used to say, so cards copied from it before a correction are still recognised (rules/library.ts).
 *  Written by tools/rules/apply.mjs: never edit it by hand. */
export interface Past {
  /** The library version (LIB_V) that replaced this. */
  v: number;
  /** Earlier descriptions, as textHash(). */
  d?: string[];
  /** Earlier values of the row's mechanics (null = it had none), by field; 'uses' is all the use fields together. */
  m?: Record<string, unknown[]>;
  /** The row was taken out of the library. */
  gone?: boolean;
  /** The row was renamed to this. */
  to?: string;
}
/** Goes up by one with every batch of corrections. A sheet remembers the last one it was brought up to (S.libV). */
export const LIB_V = 1;
export const SUPERSEDED: Record<string, Past[]> = {
'Barbarian|Fast Movement':[{v:1,m:{fx:[[{t:'stat',stat:'speed',n:10}]]}}],
'Barbarian|Unarmored Defense (Barbarian)':[{v:1,d:['10k25gb']}],
'Bard|Expertise (Bard)':[{v:1,d:['1bld8d8']}],
'Blood Hunter|Blood Maledict':[{v:1,d:['ul80rb'],m:{uses:[{usesMax:1,usesPer:'short'}]}}],
'Druid — Circle of Spores|Symbiotic Entity':[{v:1,d:['1nvgoay']}],
'Druid — Circle of Stars|Starry Form':[{v:1,d:['1ew62ya']}],
'Druid — Circle of Wildfire|Summon Wildfire Spirit':[{v:1,d:['sctn95']}],
'Dwarf|Dwarven Toughness (Hill Dwarf)':[{v:1,d:['1ekaaph'],m:{fx:[null]}}],
'Elf|Fleet of Foot (Wood Elf)':[{v:1,d:['1xs6c5c'],m:{fx:[[{t:'stat',stat:'speed',n:5}]]}}],
'Feats|Observant':[{v:1,m:{fx:[[{t:'stat',stat:'passive',n:5}]]}}],
'Feats|Tough':[{v:1,d:['1kc1frv'],m:{fx:[null]}}],
'Monk|Unarmored Defense (Monk)':[{v:1,d:['18n9ga'],m:{fx:[[{t:'acbase',n:'10+DEX+WIS'}]]}}],
'Monk|Unarmored Movement':[{v:1,d:['w975lu'],m:{fx:[[{t:'stat',stat:'speed',lv:[[2,10],[6,15],[10,20],[14,25],[18,30]]}]]}}],
'Warlock|Eldritch Mind':[{v:1,m:{fx:[[{t:'save',ab:'con'}]]}}],
};
