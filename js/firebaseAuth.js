// Firebase Google Sign-In helper for primary Gmail Admin and registered Google accounts.
import { firebaseConfig } from "./firebaseConfig.js";

const AUTH_APP_NAME = "quranic-google-auth";
const FIREBASE_SDK_BASE = "https://www.gstatic.com/firebasejs/13.5.1/";

let authInitPromise = null;

async function getFirebaseAuthInstance() {
  if (!authInitPromise) {
    authInitPromise = Promise.all([
      import(`${FIREBASE_SDK_BASE}firebase-app.js`),
      import(`${FIREBASE_SDK_BASE}firebase-auth.js`),
    ]).then(([appSdk, authSdk]) => {
      const existing = appSdk.getApps().find((a) => a.name === AUTH_APP_NAME);
      const app = existing || appSdk.initializeApp(firebaseConfig, AUTH_APP_NAME);
      const auth = authSdk.getAuth(app);
      return { auth, authSdk };
    });
  }
  return authInitPromise;
}

export async function signInWithGoogleAccount() {
  const { auth, authSdk } = await getFirebaseAuthInstance();
  const provider = new authSdk.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const credential = await authSdk.signInWithPopup(auth, provider);
    const idToken = await credential.user.getIdToken(true);
    return {
      idToken,
      email: credential.user.email || "",
      displayName: credential.user.displayName || "",
    };
  } catch (err) {
    const code = String(err?.code || "");
    if (
      code === "auth/popup-blocked" ||
      code === "auth/operation-not-supported-in-this-environment"
    ) {
      await authSdk.signInWithRedirect(auth, provider);
      return { redirecting: true };
    }
    throw err;
  }
}

export async function consumeGoogleRedirectResult() {
  try {
    const { auth, authSdk } = await getFirebaseAuthInstance();
    const result = await authSdk.getRedirectResult(auth);
    if (!result?.user) return null;
    const idToken = await result.user.getIdToken(true);
    return {
      idToken,
      email: result.user.email || "",
      displayName: result.user.displayName || "",
    };
  } catch (err) {
    console.warn("Google redirect result error:", err);
    return null;
  }
}
