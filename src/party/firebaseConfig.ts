// The Firebase project the Party Table talks to. Paste the web app's config from the Firebase console here
// (Project settings → Your apps → Web app → "SDK setup and configuration" → Config). See docs/party-table.md.
//
// These values are not secret: every Firebase website ships them to the browser. What protects the data is the
// database security rules (database.rules.json), the authorised domains, and the API key's website restriction.
// While `apiKey` is empty the Table button stays hidden, so a fork or a local build works without Firebase.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAhiRKt3IY0th8l_uTW3Zpq1GQS_32uz3s',
  authDomain: 'dnd-5e-character-sheet-d4315.firebaseapp.com',
  databaseURL: 'https://dnd-5e-character-sheet-d4315-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'dnd-5e-character-sheet-d4315',
  appId: '1:472688501926:web:85ddbeee28847f6fd18067',
};
