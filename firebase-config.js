// Shared Firebase Configuration for Paytm Agent Work Portal (ishuoxe)
window.PAYTM_CONFIG = {
  firebaseConfig: {
    apiKey: "AIzaSyCkRZyp9bGTH7KCXk6GlBSV4hgCxKaPRdI",
    authDomain: "ishuoxe.firebaseapp.com",
    databaseURL: "https://ishuoxe-default-rtdb.firebaseio.com",
    projectId: "ishuoxe",
    storageBucket: "ishuoxe.firebasestorage.app",
    messagingSenderId: "897991409959",
    appId: "1:897991409959:web:b0f741101ee1eb944c6902"
  },
  COLLECTION_NAME: "paytm_applications",
  TICKETS_COLLECTION: "paytm_support_tickets",
  OFFER_COLLECTION: "paytm_special_offers",
  AGENTS_COLLECTION: "paytm_agents",
  BANS_COLLECTION: "paytm_banned_devices",
  LOCAL_STORAGE_KEY: "paytm_balasore_applications_v1",
  LOCAL_TICKETS_KEY: "paytm_balasore_tickets_v1",
  LOCAL_OFFER_KEY: "paytm_balasore_special_offer_v1",
  LOCAL_AGENTS_KEY: "paytm_balasore_agents_v1",
  LOCAL_BANS_KEY: "paytm_balasore_bans_v1",
  UNBAN_UPI_ID: "7381374701@ybl",
  ADMIN_DETAILS_PASSWORD: "637135",
  isFirebaseConfigured: function () {
    var cfg = this.firebaseConfig;
    return (
      cfg.apiKey &&
      cfg.apiKey !== "YOUR_API_KEY" &&
      cfg.projectId &&
      cfg.projectId !== "YOUR_PROJECT_ID"
    );
  }
};
