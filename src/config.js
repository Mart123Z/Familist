// Configuration Firebase de Familist.
// Collez ici les valeurs données par la console Firebase
// (Paramètres du projet › Vos applications › Config). Voir docs/INSTALLATION.md, étape 2.
// Ces valeurs ne sont pas secrètes : ce sont les règles Firestore qui protègent les données.
export const firebaseConfig = {
  apiKey: 'AIzaSyDz9-qtE76E8J4wbikhF_z8egzumAey-GQ',
  authDomain: 'familist-739ba.firebaseapp.com',
  projectId: 'familist-739ba',
  storageBucket: 'familist-739ba.firebasestorage.app',
  messagingSenderId: '397776362867',
  appId: '1:397776362867:web:20bf7272cfce04a248f906'
};

// Client OAuth Google qui sert à enregistrer les photos dans Google Drive (docs/INSTALLATION.md, étape 7).
// C'est celui que Firebase a créé pour la connexion Google. Vide = Google Drive désactivé dans l'application.
export const driveClientId = '397776362867-v2m8lvf3cr1rb78vkb3o9vsbde5qvjbb.apps.googleusercontent.com';
