/* GK Technique site settings. Fill these in from your Firebase project (see SETUP.md, step 2). */
window.GK_CONFIG = {
  firebase: {
  apiKey: "AIzaSyCW-oWXQPtNECN67HmC7ItDRAfCYew_Mmg",
  authDomain: "gk-technique-c1884.firebaseapp.com",
  projectId: "gk-technique-c1884",
  storageBucket: "gk-technique-c1884.firebasestorage.app",
  messagingSenderId: "921422950533",
  appId: "1:921422950533:web:77211851937c32e633f9ec",
  measurementId: "G-R956749D6E"
  },
  // The program owner's sign-in email. This account approves verification, deletes sessions and edits program diagrams.
  // Use the same address in firestore.rules and storage.rules.
  ownerEmail: "robaum6@gmail.com",
  // Address of the AI drafting function. Leave as is when hosting on Netlify.
  aiEndpoint: "/api/draft"
};
