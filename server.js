const express = require('express');
const admin = require('firebase-admin');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// Securely load Service Account
// On Render, set the FIREBASE_SERVICE_ACCOUNT environment variable to the contents of your JSON key
const serviceAccountVar = process.env.FIREBASE_SERVICE_ACCOUNT;
let credential;

if (serviceAccountVar) {
  try {
    const serviceAccount = JSON.parse(serviceAccountVar);
    credential = admin.credential.cert(serviceAccount);
    console.log("Successfully initialized Firebase Admin using environment variable.");
  } catch (e) {
    console.error("Error parsing FIREBASE_SERVICE_ACCOUNT env var:", e);
  }
}

if (!credential) {
  try {
    const localKey = require("./serviceAccountKey.json");
    credential = admin.credential.cert(localKey);
    console.log("Initialized Firebase Admin using local serviceAccountKey.json");
  } catch (e) {
    console.error("FATAL: No Firebase credentials found. Please set FIREBASE_SERVICE_ACCOUNT.");
    process.exit(1);
  }
}

admin.initializeApp({ credential });

const db = admin.firestore();

// ── Login Endpoint ────────────────────────────────────
app.post('/login', async (req, res) => {
  const { phone, pin } = req.body;

  if (!phone || !pin) {
    return res.status(400).json({ success: false, message: "Phone and PIN are required" });
  }

  try {
    // Search for staff across all stores via collectionGroup
    const staffSnap = await db.collectionGroup('staff')
      .where('phone', '==', phone.trim())
      .where('pin', '==', pin.trim())
      .limit(1)
      .get();

    if (staffSnap.empty) {
      return res.status(401).json({ success: false, message: "Invalid phone or PIN" });
    }

    const staffDoc = staffSnap.docs[0];
    const staffData = staffDoc.data();
    
    // Get storeId from the path: stores/{storeId}/staff/{staffId}
    const storeId = staffDoc.ref.parent.parent.id;

    // Generate Custom Token with storeId claim
    // The UID can be the phone number or the doc ID
    const customToken = await admin.auth().createCustomToken(phone.trim(), { storeId });

    res.json({
      success: true,
      token: customToken,
      staff: {
        id: staffDoc.id,
        name: staffData.name,
        role: staffData.role,
        storeId: storeId,
        phone: staffData.phone
      }
    });

  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`RM AI Backend running on port ${PORT}`));
