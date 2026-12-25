import { heAdd } from './ui';

// Hebrew for library rows whose English was corrected against the site (tools/rules/apply.mjs). The entry of the
// earlier wording stays in its own file: a card the player kept as it was still shows in Hebrew.
heAdd([
  // ---- spells ----
  [`1 Action or 8 Hours`,`פעולה אחת או 8 שעות`],
  [`Create Spelljamming Helm`,`יצירת הגה ספינת קסם`],
  [`Turn an unoccupied Large or smaller chair you touch into a Spelljamming Helm; uses up a crystal rod worth 5,000 gp.`,`הפיכת כיסא פנוי בגודל גדול או קטן מזה, במגע, להגה ספינת קסם; צורך מוט בדולח בשווי 5,000 מ"ז.`],
  [`Conjure Fey`,`זימון יצור פיות`],
  [`Summon a fey creature, or a fey spirit in beast form, of CR 6 or lower that obeys you (max CR +1 per slot level above 6th). If you lose concentration it turns hostile instead of leaving.`,`זימון יצור פיות, או רוח פיות בצורת חיה, ב-CR 6 או פחות, שמציית לך (CR מרבי +1 לכל רמת משבצת מעל 6). אם הריכוז נשבר הוא הופך עוין במקום להיעלם.`],
  // ---- Phase 1: rows the engine fixes needed ----
  [`Your hit point maximum increases by twice your character level, and by 2 more at every level after.`,`מקס׳ HP גדל בפי שניים מרמת הדמות, ובעוד 2 בכל רמה שאחריה.`],
  [`Your hit point maximum increases by 1, and by 1 more every time you gain a level.`,`מקס׳ HP גדל ב-1, ובעוד 1 בכל עליית רמה.`],
  [`+10 ft. speed while you wear no armor and hold no shield (+15 at 6th level, +20 at 10th, +25 at 14th, +30 at 18th). From 9th level you can move along vertical surfaces and across liquids on your turn without falling during the move.`,`+10 רגל למהירות ללא שריון וללא מגן (+15 ברמה 6, +20 ברמה 10, +25 ברמה 14, +30 ברמה 18). מרמה 9 אפשר לנוע בתורך על משטחים אנכיים ועל פני נוזלים בלי ליפול במהלך התנועה.`],
  [`Your base walking speed is 35 ft. Already counted in your speed.`,`מהירות ההליכה הבסיסית היא 35 רגל. כבר נכלל במהירות.`],
  [`to keep concentration`,`לשמירה על ריכוז`],
  [`Invoke one of the blood curses you know on a creature within 30 ft. You can amplify it for a stronger effect by taking necrotic damage equal to one roll of your hemocraft die, which can't be reduced; creatures without blood are immune unless you do. You know one curse, and learn another at 6th, 10th, 14th and 18th level. 1 use per rest (2 at 6th level, 3 at 13th, 4 at 17th).`,`הטלת אחת מקללות הדם הידועות על יצור בטווח 30 רגל. אפשר להעצים אותה לאפקט חזק יותר על ידי ספיגת נזק נקרוטי בגובה גלגול אחד של קוביית אמנות הדם, שאי אפשר להפחית; יצורים בלי דם חסינים אלא אם העצמת. ידועה קללה אחת, ולומדים עוד אחת ברמות 6, 10, 14 ו-18. שימוש 1 לכל מנוחה (2 ברמה 6, 3 ברמה 13, 4 ברמה 17).`],
  [`Blood Curses`,`קללות דם`],
  [`Hurl acid at one creature, or two within 5 ft. of each other; 1d6 acid damage (Dex save; 2d6 at 5th character level, 3d6 at 11th, 4d6 at 17th).`,`יידוי חומצה על יצור אחד, או שניים בטווח 5 רגל זה מזה; 1d6 נזק חומצה (הצלת זריזות; 2d6 ברמת דמות 5, 3d6 ברמה 11, 4d6 ברמה 17).`],
]);
