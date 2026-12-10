/* GK Technique site settings. Fill these in from your Firebase project (see SETUP.md, step 2). */
window.GK_CONFIG = {
  firebase: {
    apiKey: "PASTE_API_KEY",
    authDomain: "PASTE_PROJECT_ID.firebaseapp.com",
    projectId: "PASTE_PROJECT_ID",
    storageBucket: "PASTE_PROJECT_ID.firebasestorage.app",
    messagingSenderId: "PASTE_SENDER_ID",
    appId: "PASTE_APP_ID"
  },
  // The program owner's sign-in email. This account approves verification, deletes sessions and edits program diagrams.
  // Use the same address in firestore.rules and storage.rules.
  ownerEmail: "you@example.com",
  // Address of the AI drafting function. Leave as is when hosting on Netlify.
  aiEndpoint: "/api/draft"
};
